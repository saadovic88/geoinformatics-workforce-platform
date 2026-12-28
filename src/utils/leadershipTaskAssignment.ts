import type { User } from '../types';
import { isSystemAccount } from './employeeEligibility';

/** The peer exception is limited to the two named leaders, never self-assignment. */
export function isLeadershipTaskPeer(actorEmail: string, assigneeEmail: string) {
  const actor = actorEmail.trim().toLowerCase(), target = assigneeEmail.trim().toLowerCase();
  return (actor === 'badr.ibrahim@geoinformatics.com' && target === 'amr.soghayar@geoinformatics.com')
    || (actor === 'amr.soghayar@geoinformatics.com' && target === 'badr.ibrahim@geoinformatics.com');
}

const ceoTargets = new Set([
  'badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'kyrillos.talaat@geoinformatics.com',
]);
const businessMembers = new Set([
  'sherif.younes@geoinformatics.com', 'abdelrahman.nassar@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
]);

/** Shared by the picker and submit validation. Supabase checks every assignee again. */
export function canAssignTeamTask(actor: User | undefined, target: User | undefined): boolean {
  if (actor?.status !== 'active' || target?.status !== 'active' || target.roleId === 'co_founder' || isSystemAccount(target)) return false;
  if (actor.roleId === 'sys_admin') return true;
  const email = actor.email.toLowerCase(), recipient = target.email.toLowerCase();
  if (isLeadershipTaskPeer(email, recipient)) return true;
  switch (email) {
    case 'm.badawy@geoinformatics.com': return ceoTargets.has(recipient);
    case 'badr.ibrahim@geoinformatics.com': return ['gis', 'remote_sensing'].includes(target.departmentId);
    case 'amr.soghayar@geoinformatics.com': return recipient === 'adel.ahmed@geoinformatics.com' || businessMembers.has(recipient);
    case 'sherif.younes@geoinformatics.com': return target.departmentId === 'remote_sensing' && actor.id !== target.id;
    default: return false;
  }
}
