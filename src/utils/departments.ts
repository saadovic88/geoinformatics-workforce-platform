import type { DepartmentId, Task, User } from '../types';
import { translations } from '../i18n/translations';
import { isSystemAccount } from './employeeEligibility';

export const DEPARTMENT_IDS: readonly DepartmentId[] = [
  'gis', 'remote_sensing', 'business', 'administrative', 'executive',
  'technical', 'management', 'training', 'hr',
];

function departmentId(key: string): DepartmentId | undefined {
  if (key === 'administration') return 'administrative';
  return DEPARTMENT_IDS.find(id => id === key);
}

export function departmentName(key: string, isRtl: boolean) {
  const id = departmentId(key);
  return id ? translations[isRtl ? 'ar' : 'en'][`dept_${id}`] : (isRtl ? 'غير محدد' : 'Unassigned');
}

type Membership = { employee_id: string; department_key: string; is_primary: boolean };

/** Keep the operational plan separate from profiles and the access-control matrix. */
export function reportingDirectory(rows: Membership[]) {
  const result = new Map<string, DepartmentId[]>();
  for (const row of rows) {
    const id = departmentId(row.department_key);
    if (!id) continue;
    const member = result.get(row.employee_id) ?? [];
    if (!member.includes(id)) row.is_primary ? member.unshift(id) : member.push(id);
    result.set(row.employee_id, member);
  }
  return result;
}

export function isBusinessManager(user: User) {
  return user.employeeCode === 'GEO-004' || user.email?.toLowerCase() === 'amr.soghayar@geoinformatics.com';
}

export function employeeDepartments(user: User): DepartmentId[] {
  if (isSystemAccount(user)) return [];
  // Leadership profiles predate the operational teams. Keep their original
  // department_id intact for permission checks and historic references.
  if (isBusinessManager(user)) return ['business', 'administrative', 'executive'];
  if (user.employeeCode === 'GEO-005') return ['executive'];
  if (user.reportingDepartments?.length) return user.reportingDepartments;
  // Same plan when using the local directory or an older installation.
  if (['GEO-008', 'GEO-009', 'GEO-010'].includes(user.employeeCode)) return ['remote_sensing', 'business'];
  if (user.employeeCode === 'GEO-007') return ['gis'];
  const primary = departmentId(user.departmentId);
  return primary ? [primary] : [];
}

export function departmentNames(user: User, isRtl: boolean) {
  return employeeDepartments(user).map(id => departmentName(id, isRtl)).join(' · ') || '—';
}

export function memberOf(user: User, key: string) {
  if (key === 'all') return !isSystemAccount(user);
  const id = departmentId(key);
  return !!id && employeeDepartments(user).includes(id);
}

/** Attribute each task once. A shared assignee can deliver for different teams
 * depending on the assignment. Never distribute the full hours to each member. */
export function deliveryDepartment(creator: User, assignees: User[]): DepartmentId {
  const home = employeeDepartments(creator)[0] ?? creator.departmentId;
  if (!assignees.length) return home;
  const shared = employeeDepartments(assignees[0]).filter(id => assignees.every(user => memberOf(user, id)));
  return shared.includes(home) ? home : shared[0] ?? home;
}

export function taskDepartment(task: Task, users: User[]): DepartmentId {
  const stored = departmentId(task.departmentId) ?? task.departmentId;
  if (task.departmentSource === 'delivery' || stored === 'business') return stored;
  const creator = users.find(user => user.id === task.creatorId);
  // Historical explicit classifications and partially visible teams are never guessed.
  if (!creator || creator.departmentId !== stored || !task.assigneeIds?.length) return stored;
  const assigned = new Set(task.assigneeIds);
  const recipients = users.filter(user => assigned.has(user.id));
  return recipients.length === assigned.size ? deliveryDepartment(creator, recipients) : stored;
}
