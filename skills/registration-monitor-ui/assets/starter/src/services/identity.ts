import type { Identity, Permission } from '../domain/services';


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

