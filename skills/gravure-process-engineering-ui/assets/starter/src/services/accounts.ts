import type { Identity, Role } from '../domain/services';
import { recordId } from '../domain/recordId';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export interface Account {
  id: string;
  login: string;
  name: string;
  role: Role;
  enabled: boolean;
  deleted?: boolean;
  salt: string;
  hash: string;
}
export type PublicAccount = Omit<Account, 'salt' | 'hash'>;
export interface AccountEvent {
  id: string;
  at: number;
  actor: Pick<Identity, 'id' | 'name' | 'role'>;
  action: string;
  target: string;
  result: string;
  changes?: import('../domain/audit').AuditRecord['changes'];
}
interface AccountData {
  version: 1;
  revision: number;
  accounts: Account[];
  events: AccountEvent[];
}
const roles: Role[] = ['admin', 'operator', 'technician'];
const seeds: Record<Role, string> = {
  admin: '演示管理员',
  operator: '演示操作员',
  technician: '演示机长／工艺人员',
};
// Public Mock credential only. Never used as real host authentication.
const seedHash = '23970cfabbbc9656e53713d97bd80f3f08fc3fc80280ff038ba716f10079238c';
const seedSalt = 'hmi-mock-demo-v1';
async function digest(password: string, salt: string) {
  if (!globalThis.crypto?.subtle)
    throw new Error('密码演示需要安全上下文 / Password demo requires a secure context');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (n) => n.toString(16).padStart(2, '0')).join('');
}
export class MockAccounts {
  private data: AccountData = {
    version: 1,
    revision: 0,
    accounts: roles.map((role) => ({
      id: `mock-${role}`,
      login: role,
      name: seeds[role],
      role,
      enabled: true,
      salt: seedSalt,
      hash: seedHash,
    })),
    events: [],
  };
  private failure = '';
  private loginRevision = 0;
  private loginPending = false;
  cancelLogin() {
    this.loginRevision++;
    this.loginPending = false;
  }
  loginName(id: string) {
    return this.data.accounts.find((a) => a.id === id && !a.deleted)?.login ?? '';
  }
  private guard = () => '';
  setGuard(guard: () => string) {
    this.guard = guard;
  }
  constructor(
    private storage: StoragePort,
    private key: string,
    private identity: () => Identity,
    private activate: (a: PublicAccount) => void,
    private revoke: () => void
  ) {
    this.reload();
  }
  error() {
    return this.failure;
  }
  reload() {
    try {
      const raw = this.storage.getItem(this.key);
      if (raw) {
        const d = JSON.parse(raw) as AccountData;
        if (
          d.version !== 1 ||
          !Number.isInteger(d.revision) ||
          !Array.isArray(d.events) ||
          !Array.isArray(d.accounts) ||
          !d.accounts.every(
            (a) =>
              typeof a.id === 'string' &&
              roles.includes(a.role) &&
              typeof a.hash === 'string' &&
              /^[a-f0-9]{64}$/.test(a.hash) &&
              typeof a.salt === 'string' &&
              typeof a.name === 'string' &&
              typeof a.login === 'string' &&
              typeof a.enabled === 'boolean'
          )
        )
          throw Error('格式无效');
        if (d.revision !== this.data.revision) this.data = d;
      }
      this.failure = '';
    } catch {
      this.failure = '账号记录不可用 / Account storage unavailable';
    }
  }
  private transaction(action: () => void) {
    if (this.failure) throw Error(this.failure);
    const before = JSON.stringify(this.data);
    try {
      const raw = this.storage.getItem(this.key);
      if (raw && JSON.parse(raw).revision !== this.data.revision)
        throw Error('账号已更新，请重新读取 / Accounts changed; reload');
      action();
      this.data.revision++;
      this.storage.setItem(this.key, JSON.stringify(this.data));
    } catch (e) {
      this.data = JSON.parse(before);
      throw e;
    }
  }
  private event(action: string, target: string, result: string, actor = this.identity()) {
    this.data.events.push({
      id: recordId(),
      at: Date.now(),
      actor: { id: actor.id, name: actor.name, role: actor.role },
      action,
      target,
      result,
    });
  }
  private admin() {
    const i = this.identity();
    if (this.guard()) throw Error(this.guard());
    if (!i.active || !i.privilegedActive || i.role !== 'admin')
      throw Error('需要有效管理员授权 / Active administrator required');
    return i;
  }
  list(): PublicAccount[] {
    this.admin();
    if (this.failure) throw Error(this.failure);
    return this.data.accounts.filter((a) => !a.deleted).map(({ salt, hash, ...a }) => ({ ...a }));
  }
  valid(id: string) {
    this.reload();
    if (this.failure) return undefined;
    return this.data.accounts.find((a) => a.id === id && !a.deleted && a.enabled);
  }
  events() {
    this.admin();
    return structuredClone(this.data.events);
  }
  recordExport() {
    const actor = this.admin();
    this.transaction(() =>
      this.event('records-export', 'settings-and-accounts', 'completed', actor)
    );
  }
  async login(login: string, password: string,
    options: { signal?: AbortSignal; expectedId?: string } = {}
  ) {
    if (this.loginPending) throw Error('登录处理中，请稍候');
    this.reload();
    if (this.failure) throw Error(this.failure);
    this.loginPending = true;
    const request = ++this.loginRevision;
    const revision = this.data.revision;
    const generation = this.identity().generation;
    try {
      const a = this.data.accounts.find((a) => a.login === login && !a.deleted && a.enabled);
    const hash = await digest(password, a?.salt ?? seedSalt);
    if (request !== this.loginRevision ||
        options.signal?.aborted ||
        generation !== this.identity().generation
      )
        throw Error('登录请求已失效，请重试');
      this.reload();
      if (this.failure) throw Error(this.failure);
      if (this.data.revision !== revision) throw Error('账号已变更，请重试 / Account changed; retry');
    if (!a || a.hash !== hash|| (options.expectedId && a.id !== options.expectedId)) {
      this.transaction(() => this.event('login', login, 'rejected'));
      throw Error('账号或密码错误 / Incorrect account or password');
    }
    this.transaction(() =>
      this.event('login', a.id, 'completed', {
        id: a.id,
        name: a.name,
        role: a.role,
        active: true,
        source: 'mock',
      })
    );
    this.activate(a);
  }
  finally {
      if (request === this.loginRevision) this.loginPending = false;
    }
  }
  logout() {
    this.cancelLogin();
    const actor = this.identity();
    // Ending authorization must not depend on audit storage availability.
    this.revoke();
    try {
      this.transaction(() => this.event('logout', actor.id, 'completed', actor));
    } catch (e) {
      throw new Error(`已退出账号，但退出记录保存失败 / Signed out; audit save failed: ${String(e)}`);
    }
  }
  async save(input: {
    id?: string;
    login: string;
    name: string;
    role: Role;
    enabled: boolean;
    password?: string;
  }) {
    input = { ...input };
    const actor = this.admin(),
      revision = this.data.revision;
    if (
      !/^[a-zA-Z0-9_.-]{3,40}$/.test(input.login) ||
      !input.name.trim() ||
      input.name.length > 60 ||
      !roles.includes(input.role)
    )
      throw Error('账号资料无效 / Invalid account details');
    const old = input.id
      ? this.data.accounts.find((a) => a.id === input.id && !a.deleted)
      : undefined;
    if (input.id && !old) throw Error('账号不存在 / Account not found');
    if (this.data.accounts.some((a) => a.login === input.login && a.id !== input.id))
      throw Error('账号名称已使用 / Login already used');
    if (old?.id === actor.id && (!input.enabled || input.role !== old.role))
      throw Error('不能停用或降级当前账号 / Cannot revoke current account');
    if (
      old?.role === 'admin' &&
      old.enabled &&
      (!input.enabled || input.role !== 'admin') &&
      !this.data.accounts.some(
        (a) => a.id !== old.id && a.enabled && !a.deleted && a.role === 'admin'
      )
    )
      throw Error('必须保留有效管理员 / Keep an active administrator');
    if (
      (!old || input.password) &&
      (!input.password || input.password.length < 8 || input.password.length > 128)
    )
      throw Error('演示密码需8–128字符 / Demo password requires 8–128 characters');
    const salt = input.password ? recordId() : old!.salt,
      hash = input.password ? await digest(input.password, salt) : old!.hash;
    if (
      this.admin().id !== actor.id ||
      this.identity().generation !== actor.generation ||
      revision !== this.data.revision
    )
      throw Error('会话或账号已变更 / Session or accounts changed');
    this.transaction(() => {
      const account: Account = {
        id: old?.id ?? recordId(),
        login: input.login,
        name: input.name.trim(),
        role: input.role,
        enabled: input.enabled,
        salt,
        hash,
      };
      if (old) this.data.accounts[this.data.accounts.findIndex((a) => a.id === old.id)] = account;
      else this.data.accounts.push(account);
      this.event(old ? 'account-update' : 'account-create', account.id, 'completed', actor);
      this.data.events.at(-1)!.changes = (['name', 'role', 'enabled'] as const).filter((key ) => old?.[key] !== account[key]).map((field ) => ({ field, before: old?.[field], after: account[field] }));
    });
  }
  remove(id: string) {
    const actor = this.admin();
    if (id === actor.id) throw Error('不能删除当前账号 / Cannot delete current account');
    const a = this.data.accounts.find((a) => a.id === id && !a.deleted);
    if (!a) throw Error('账号不存在 / Account not found');
    if (
      a.role === 'admin' &&
      a.enabled &&
      !this.data.accounts.some((b) => b.id !== id && !b.deleted && b.enabled && b.role === 'admin')
    )
      throw Error('必须保留有效管理员 / Keep an active administrator');
    this.transaction(() => {
      a.deleted = true;
      a.enabled = false;
      this.event('account-delete', id, 'completed', actor);
    });
  }
}
