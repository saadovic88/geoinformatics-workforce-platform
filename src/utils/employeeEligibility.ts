import systemAccounts from '../data/systemAccountIds.json';
/** Technical access accounts stay available for login, never as staff targets. */
export function isSystemAccount(user?: { id?: string; email?: string; roleId?: string; employeeCode?: string }) {
  return !!user && ((!!user.id && systemAccounts.ids.includes(user.id)) || user.email?.toLowerCase() === 'platform.admin@geoinformatics.invalid'
    || user.roleId === 'sys_admin' || user.employeeCode === 'SYS-ADMIN');
}
