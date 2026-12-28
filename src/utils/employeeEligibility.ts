import systemAccounts from '../data/systemAccountIds.json';

type AccountIdentity = {
  id?: string | null;
  email?: string | null;
  roleId?: string | null;
  role_id?: string | null;
  employeeCode?: string | null;
  employee_code?: string | null;
};

const normalize = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const systemIds = new Set(systemAccounts.ids.map(normalize));
const systemEmail = 'platform.admin@geoinformatics.invalid';

/** Technical access accounts stay available for login, never as staff targets. */
export function isSystemAccount(user?: AccountIdentity | null): boolean {
  return !!user && (systemIds.has(normalize(user.id)) || normalize(user.email) === systemEmail
    || normalize(user.roleId) === 'sys_admin' || normalize(user.role_id) === 'sys_admin'
    || normalize(user.employeeCode) === 'sys-admin' || normalize(user.employee_code) === 'sys-admin');
}

// Older activity records and minimal directory RPCs sometimes contain only a display name.
// Keep these exact aliases separate from checks for permissions and account identity.
const legacyAdminNames = new Set([
  'admin', 'الأدمن', 'الادمن', 'system administrator', 'system admin', 'platform administrator', 'مدير النظام',
  'sys-admin', 'sys_admin', systemEmail, ...systemIds,
]);

export function isStaffCandidate(row: AccountIdentity & { name_ar?: string; name_en?: string }): boolean {
  return !isSystemAccount(row) && !legacyAdminNames.has(normalize(row.name_ar)) && !legacyAdminNames.has(normalize(row.name_en));
}

export function staffActorName(id: string | undefined, label: string, isRtl: boolean): string {
  if (legacyAdminNames.has(normalize(id)) || legacyAdminNames.has(normalize(label))) {
    return isRtl ? 'إدارة المنصة' : 'Platform management';
  }
  return label;
}
