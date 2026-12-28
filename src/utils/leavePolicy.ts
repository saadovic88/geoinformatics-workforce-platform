import { User, LeaveRequest } from '../types';

export function awaitsMyDecision(request: LeaveRequest, reviewerId: string) {
  return request.employeeId !== reviewerId &&
    (request.status === 'pending_approval' || request.status === 'partially_approved') &&
    request.approvalSteps.some(step => step.approverId === reviewerId && step.status === 'pending');
}

export function requiredLeaveApprovals(request: Pick<LeaveRequest, 'leaveType' | 'approvalSteps'>, _requester?: Pick<User, 'email'>) {
  const oneApproval = ['annual', 'casual', 'sick', 'emergency', 'unpaid', 'late_arrival', 'early_leave', 'short_hourly', 'wfh', 'external_site'].includes(request.leaveType);
  return oneApproval ? 1 : Math.max(1, request.approvalSteps.length);
}

export function leaveDecisionStatus(request: Pick<LeaveRequest, 'leaveType' | 'approvalSteps'>, requester?: Pick<User, 'email'>): LeaveRequest['status'] {
  const count = request.approvalSteps.filter(step => step.status === 'approved').length;
  if (count >= requiredLeaveApprovals(request, requester)) return 'approved';
  if (request.approvalSteps.some(step => step.status === 'rejected')) return 'rejected';
  return count > 0 ? 'partially_approved' : 'pending_approval';
}

export function isApprovedVacationOnDate(request: LeaveRequest, date: string, fullDay = false) {
  return request.status === 'approved' && ['annual', 'casual', 'sick', 'emergency', 'unpaid'].includes(request.leaveType)
    && request.unit === 'days' && Number.isFinite(request.durationUnits) && (fullDay ? request.durationUnits >= 1 : request.durationUnits > 0)
    && request.startDate <= date && request.endDate >= date;
}

/** One employee is one vacation day in dashboard counts, regardless of overlapping requests. */
export function approvedVacationEmployeeIds(requests: LeaveRequest[], date: string) {
  return new Set(requests.filter(request => isApprovedVacationOnDate(request, date, true)).map(request => request.employeeId));
}

export type ApprovalFilter = 'all' | 'permission' | 'leave' | 'remote';

function requestCategory(type: LeaveRequest['leaveType']) {
  if (type === 'late_arrival' || type === 'early_leave' || type === 'short_hourly') return 'permission';
  if (type === 'wfh' || type === 'external_site') return 'remote';
  return 'leave';
}

export const leaveRequestAction = (request: Pick<LeaveRequest, 'id' | 'leaveType'>) =>
  `${requestCategory(request.leaveType)}:${request.id}`;

/** Only pass requests already authorized for this account. A notification may
 * target one read-only record outside the reviewer's normal decision queue. */
export function filterApprovalRequests(authorized: LeaveRequest[], filter: ApprovalFilter, reviewerId: string, focusedRequestId?: string) {
  const counts: Record<ApprovalFilter, number> = { all: 0, permission: 0, leave: 0, remote: 0 };
  const rows: LeaveRequest[] = [];
  let pending = 0;
  for (const request of authorized) {
    if (focusedRequestId) {
      if (request.id !== focusedRequestId) continue;
    } else if (request.status === 'cancelled' || !request.approvalSteps.some(step => step.approverId === reviewerId)) {
      continue;
    }
    const category = requestCategory(request.leaveType);
    counts.all++;
    counts[category]++;
    if (focusedRequestId || filter === 'all' || filter === category) {
      rows.push(request);
      if (awaitsMyDecision(request, reviewerId)) pending++;
    }
  }
  return { rows, counts, pending };
}

/** Leaders whose work pattern is not governed by the employee leave clock. */
const LEAVE_EXEMPT_EMAILS = new Set([
  'm.badawy@geoinformatics.com',
  'platform.admin@geoinformatics.invalid',
]);

/** Observers may monitor their own information only; they never administer it. */
const READ_ONLY_OBSERVER_EMAILS = new Set([
  'm.omar@geoinformatics.com',
]);

const CEO_EMAIL = 'm.badawy@geoinformatics.com';
const BADR_EMAIL = 'badr.ibrahim@geoinformatics.com';
const AMR_EMAIL = 'amr.soghayar@geoinformatics.com';

export const isLeaveExempt = (user: User | undefined) =>
  !!user && LEAVE_EXEMPT_EMAILS.has(user.email.toLowerCase());

export const isLeaveObserver = (user: User | undefined) =>
  !!user && READ_ONLY_OBSERVER_EMAILS.has(user.email.toLowerCase());

export const canSubmitOwnLeave = (user: User | undefined) =>
  !!user && !isLeaveExempt(user) && !isLeaveObserver(user) && (
    [BADR_EMAIL, AMR_EMAIL].includes(user.email.toLowerCase()) ||
    ['gis', 'remote_sensing'].includes(user.departmentId)
  );

/** The local/offline route mirrors the Supabase authority matrix. */
export const getLeaveApprovers = (requester: User | undefined, users: User[]): User[] => {
  if (!requester || !canSubmitOwnLeave(requester)) return [];
  const byEmail = (email: string) => users.find((user) => user.email.toLowerCase() === email);
  const emails = requester.email.toLowerCase() === BADR_EMAIL
    ? [AMR_EMAIL, CEO_EMAIL]
    : requester.email.toLowerCase() === AMR_EMAIL
    ? [BADR_EMAIL, CEO_EMAIL]
    : requester.departmentId === 'gis'
      ? [BADR_EMAIL, AMR_EMAIL]
      : requester.departmentId === 'remote_sensing'
        ? [BADR_EMAIL, AMR_EMAIL, 'sherif.younes@geoinformatics.com']
        : [];
  return emails.map(byEmail).filter((user): user is User => !!user && user.id !== requester.id);
};

