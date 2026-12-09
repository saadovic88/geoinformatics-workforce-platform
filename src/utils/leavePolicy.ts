import { User } from '../types';

/** Leaders whose work pattern is not governed by the employee leave clock. */
const LEAVE_EXEMPT_EMAILS = new Set([
  'm.badawy@geoinformatics.com',
]);

/** Observers may monitor their own information only; they never administer it. */
const READ_ONLY_OBSERVER_EMAILS = new Set([
  'm.omar@geoinformatics.com',
  'dr.ghada@geoinformatics.com',
]);

export const isLeaveExempt = (user: User | undefined) =>
  !!user && LEAVE_EXEMPT_EMAILS.has(user.email.toLowerCase());

export const isLeaveObserver = (user: User | undefined) =>
  !!user && READ_ONLY_OBSERVER_EMAILS.has(user.email.toLowerCase());

export const canSubmitOwnLeave = (user: User | undefined) =>
  !!user && !isLeaveExempt(user) && !isLeaveObserver(user);

/** The local/offline route mirrors the Supabase authority matrix. */
export const getLeaveApprovers = (requester: User | undefined, users: User[]): User[] => {
  if (!requester || !canSubmitOwnLeave(requester)) return [];
  const byEmail = (email: string) => users.find((user) => user.email.toLowerCase() === email);
  const emails = requester.email.toLowerCase() === 'badr.ibrahim@geoinformatics.com' || requester.email.toLowerCase() === 'amr.soghayar@geoinformatics.com'
    ? ['m.badawy@geoinformatics.com']
    : requester.departmentId === 'gis'
      ? ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com']
      : requester.departmentId === 'remote_sensing'
        ? ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com', 'sherif.younes@geoinformatics.com']
        : [];
  return emails.map(byEmail).filter((user): user is User => !!user && user.id !== requester.id);
};

