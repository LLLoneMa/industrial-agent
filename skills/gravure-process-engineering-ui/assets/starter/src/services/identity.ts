import type { Identity, IdentityService, Permission, Role } from '../domain/services';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;

export function permissionReason(identity: Identity, permission: Permission): string {
  if (!identity.active) return '会话已失效，请登录或解锁后操作';
  if (permission === 'configure' || permission === 'publish') {
    if (identity.role !== 'admin') return '需要管理员权限，请由管理员处理本机配置';
  } else if (permission === 'engineering' && !['admin', 'technician'].includes(identity.role)) {
    return '需要机长／工艺权限，请由机长／工艺人员完成配方或调机';
  }
  if (!['configure', 'publish', 'engineering', 'operate', 'acknowledge'].includes(permission))
    return '不支持的权限';
  return '';
}

/** Local Mock only. Browser sessions are scoped to this tab; policy is shared per device. */
export class MockIdentityService implements IdentityService {
  private validator?: (id: string) => { name: string; role: Role } | undefined;
  private policyAudit?: (before: number, after: number, actor: Identity) => void;
  setPolicyAudit(record: (before: number, after: number, actor: Identity) => void) {
    this.policyAudit = record;
  }
  private lastOperation = Date.now();
  private idleMinutes = 60;
  private browser = false;
  private session?: StoragePort;
  private identity: Identity = {
    id: 'mock-admin',
    name: '演示管理员',
    role: 'admin',
    active: true,
    privilegedActive: true,
    generation: 0,
    source: 'mock',
  };
  private listeners = new Set<(identity: Identity) => void>();
  constructor(
    private storage?: StoragePort,
    private key = 'mock-identity'
  ) {
    // Isolated service fixtures may restore their own Mock state. The browser explicitly
    // replaces this with a tab session before mounting any protected interface.
    this.restore(storage);
    this.readPolicy();
  }
  setValidator(validate: (id: string) => { name: string; role: Role } | undefined) {
    this.validator = validate;
  }
  private restore(storage?: StoragePort) {
    try {
      const raw = storage?.getItem(this.key);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (
        !['admin', 'operator', 'technician'].includes(saved.identity?.role) ||
        typeof saved.identity.id !== 'string' ||
        typeof saved.identity.active !== 'boolean' ||
        !Number.isFinite(saved.lastOperation)
      )
        throw Error('Invalid session');
      const i = saved.identity;
      this.identity = {
        id: i.id,
        name: typeof i.name === 'string' ? i.name : '',
        role: i.role,
        active: i.active,
        privilegedActive: i.active,
        locked: i.locked === true,
        generation: Number.isFinite(i.generation) ? i.generation : 0,
        source: 'mock',
      };
      this.lastOperation = saved.lastOperation;
      this.identity.privilegedActive = this.identity.active;
    } catch {
      this.identity.active = false;
      this.identity.privilegedActive = false;
    }
  }
  beginBrowserSession(session: StoragePort, resume: boolean) {
    this.browser = true;
    this.session = session;
    this.identity = {
      id: '',
      name: '',
      role: 'operator',
      active: false,
      privilegedActive: false,
      generation: 0,
      source: 'mock',
      locked: false,
    };
    if (resume) this.restore(session);
    this.checkTimeouts();
    this.notify();
  }
  private persist() {
    try {
      (this.browser ? this.session : this.storage)?.setItem(
        this.key,
        JSON.stringify({ identity: this.identity, lastOperation: this.lastOperation })
      );
    } catch {
      /* Persistence failure never grants authorization. */
    }
  }
  private readPolicy() {
    try {
      const raw = this.storage?.getItem(this.key + ':idle-minutes');
      const n = raw === null || raw === undefined ? 60 : Number(raw);
      if (Number.isFinite(n) && n >= 15 && n <= 120) this.idleMinutes = n;
    } catch {
      /* Retain last valid policy. */
    }
  }
  idleTimeoutMinutes() {
    this.readPolicy();
    return this.idleMinutes;
  }
  setIdleTimeoutMinutes(minutes: number) {
    if (!this.can('configure')) throw Error('需要有效管理员权限');
    if (!Number.isFinite(minutes) || minutes < 15 || minutes > 120)
      throw Error('空闲锁定时长须为15～120分钟');
    const before = this.idleMinutes,
      actor = { ...this.identity };
    this.storage?.setItem(this.key + ':idle-minutes', String(minutes));
    this.idleMinutes = minutes;
    this.checkTimeouts();
    this.policyAudit?.(before, minutes, actor);
  }
  current() {
    this.checkTimeouts();
    return { ...this.identity };
  }
  can(permission: Permission) {
    return !permissionReason(this.current(), permission);
  }
  checkTimeouts() {
    this.readPolicy();
    const before = JSON.stringify(this.identity);
    if (this.validator && (this.identity.active || this.identity.locked)) {
      const account = this.validator(this.identity.id);
      if (!account || account.role !== this.identity.role) {
        this.identity.active = false;
        this.identity.privilegedActive = false;
        this.identity.locked = false;
      } else this.identity.name = account.name;
    }
    if (this.identity.active && Date.now() - this.lastOperation >= this.idleMinutes * 60_000) {
      this.identity.active = false;
      this.identity.privilegedActive = false;
      this.identity.locked = true;
    }
    if (before !== JSON.stringify(this.identity)) {
      this.identity.generation = (this.identity.generation ?? 0) + 1;
      this.notify();
    }
  }
  recordActivity(_privileged = false) {
    this.checkTimeouts();
    if (!this.identity.active) return;
    this.lastOperation = Date.now();
    this.persist();
  }
  authenticate(account: { id: string; name: string; role: Role }) {
    this.lastOperation = Date.now();
    this.identity = {
      id: account.id,
      name: account.name,
      role: account.role,
      active: true,
      privilegedActive: true,
      locked: false,
      generation: (this.identity.generation ?? 0) + 1,
      source: 'mock',
    };
    this.notify();
  }
  reauthenticate() {
    if (this.browser) throw Error('请通过登录页输入密码认证');
    this.authenticate(this.identity);
  }
  select(role: Role) {
    if (this.browser) throw Error('切换人员请先退出，再使用个人账号登录');
    if (!['admin', 'operator', 'technician'].includes(role)) throw Error('不支持的模拟角色');
    this.authenticate({
      id: 'mock-' + role,
      name:
        role === 'admin'
          ? '演示管理员'
          : role === 'technician'
            ? '演示机长／工艺人员'
            : '演示操作员',
      role,
    });
  }
  expirePrivileges() {
    this.expire();
  }
  expire() {
    this.identity.active = false;
    this.identity.privilegedActive = false;
    this.identity.locked = !!this.identity.id;
    this.identity.generation = (this.identity.generation ?? 0) + 1;
    this.notify();
  }
  logout() {
    this.identity.active = false;
    this.identity.privilegedActive = false;
    this.identity.locked = false;
    this.identity.generation = (this.identity.generation ?? 0) + 1;
    this.notify();
  }
  subscribe(listener: (identity: Identity) => void) {
    this.listeners.add(listener);
    listener(this.current());
    return () => {
      this.listeners.delete(listener);
    };
  }
  private notify() {
    this.persist();
    for (const listener of this.listeners) listener({ ...this.identity });
  }
  dispose() {
    this.listeners.clear();
  }
}
