import { isLeadershipTaskPeer } from '../utils/leadershipTaskAssignment';
import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import {
  AttendanceRecord,
  AttendanceStatus,
  LeaveRequest,
  LeaveBalance,
  Task,
  TaskStatus,
  MonthlyKPIRecord,
  GeofenceZone,
  WorkSchedule,
  Holiday,
  NotificationItem,
  AuditLogItem,
  User,
} from '../types';
import { dispatchPushNotification } from '../lib/pushNotifications';
import {
  INITIAL_GEOFENCE_ZONES,
  INITIAL_HOLIDAYS,
  INITIAL_WORK_SCHEDULES,
  INITIAL_USERS,
} from '../data/seedData';
import { evaluateGeofence, calculateHaversineDistanceMeters, getCurrentCoordinates } from '../utils/geoUtils';
import { notificationActionUrl } from '../utils/notificationTarget';
import { canSubmitOwnLeave, getLeaveApprovers, leaveRequestAction } from '../utils/leavePolicy';
import { buildTaskStageNotification, canTransitionTask, TASK_STAGE_META } from '../utils/taskWorkflow';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';
import { formatTaskAttachmentSize, safeTaskAttachmentName, taskAttachmentKind, validateTaskAttachment } from '../utils/taskAttachments';
import { companyDate, companyDateTimeToEpoch, isCompanyDateRange } from '../utils/companyDate';
import { applyApprovedPermissions, calculateAttendanceHours } from '../utils/attendanceHours';
import { readCompanyDocuments, writeCompanyDocumentSafely } from '../lib/companyDocuments';
import { cacheCompanyValue } from '../utils/browserCache';
import { checkoutNoteFields } from '../utils/checkoutNote';

interface DataContextType {
  // Attendance
  attendanceRecords: AttendanceRecord[];
  todayAttendance: AttendanceRecord | undefined;
  saveDailyNote: (note: string) => Promise<{ ok: boolean; message?: string }>;
  checkIn: (coords?: { latitude: number; longitude: number }, forceStatus?: AttendanceStatus, notes?: string) => Promise<AttendanceRecord>;
  checkOut: (coords?: { latitude: number; longitude: number }, employeeNote?: string) => Promise<AttendanceRecord | undefined>;
  resolveAttendanceException: (recordId: string, decision: 'approved' | 'rejected', notes?: string) => void;
  // Geofence & Schedules
  geofenceZones: GeofenceZone[];
  updateGeofenceZone: (zone: GeofenceZone) => void;
  addGeofenceZone: (zone: Omit<GeofenceZone, 'id'>) => void;
  deleteGeofenceZone: (zoneId: string) => boolean;
  workSchedules: WorkSchedule[];
  updateWorkSchedule: (schedule: WorkSchedule) => void;
  addWorkSchedule: (schedule: Omit<WorkSchedule, 'id'>) => void;
  deleteWorkSchedule: (scheduleId: string) => boolean;
  holidays: Holiday[];
  addHoliday: (holiday: Omit<Holiday, 'id'>) => void;
  updateHoliday: (holiday: Holiday) => void;
  deleteHoliday: (holidayId: string) => void;
  // Leaves & Dual Approval
  leaveRequests: LeaveRequest[];
  leaveBalances: LeaveBalance[];
  createLeaveRequest: (req: Omit<LeaveRequest, 'id' | 'createdAt' | 'status' | 'approvalSteps'>) => Promise<{ ok: boolean; message?: string }>;
  handleLeaveApproval: (requestId: string, approverId: string, decision: 'approved' | 'rejected', notes?: string) => Promise<{ ok: boolean; message?: string }>;
  cancelLeaveRequest: (requestId: string) => Promise<{ ok: boolean; message?: string }>;
  // Tasks
  tasks: Task[];
  createTask: (task: Omit<Task, 'id' | 'activityLogs' | 'comments'>) => Promise<{ ok: boolean; message?: string; taskId?: string }>;
  updateTask: (task: Task) => void;
  deleteTask: (taskId: string) => void;
  updateTaskStatus: (taskId: string, status: TaskStatus, note?: string) => Promise<{ ok: boolean; message?: string }>;
  toggleSubtask: (taskId: string, subtaskId: string) => Promise<{ ok: boolean; message?: string }>;
  addTaskSubtask: (taskId: string, title: string) => void;
  addTaskAttachment: (taskId: string, name: string, url: string) => Promise<{ ok: boolean; message?: string }>;
  uploadTaskAttachment: (taskId: string, file: File) => Promise<{ ok: boolean; message?: string }>;
  getTaskAttachmentUrl: (attachment: Task['attachments'][number]) => Promise<{ ok: boolean; url?: string; message?: string }>;
  logTaskTime: (taskId: string, hours: number) => void;
  addTaskComment: (taskId: string, content: string) => Promise<{ ok: boolean; message?: string }>;
  reviewTask: (taskId: string, decision: 'approve' | 'revise', score?: number, notes?: string) => Promise<{ ok: boolean; message?: string }>;
  // KPI
  kpiRecords: MonthlyKPIRecord[];
  updateKPIRecord: (record: MonthlyKPIRecord) => Promise<{ ok: boolean; message?: string }>;
  // Notifications & Audit
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  auditLogs: AuditLogItem[];
  logAction: (action: string, module: string, details: string) => void;
  /** Pull the latest authorized company data immediately, without a full page reload. */
  refreshCompanyData: () => Promise<{ ok: boolean; message?: string }>;
  isSyncing: boolean;
  lastSyncedAt?: string;
  saveError?: string;
  exportUnsavedAndReload: () => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

// Historical duplicate documents remain in storage. Prefer a record with a
// checkout, then the earliest check-in, when displaying a single workday.
const uniqueAttendanceDays = (records: AttendanceRecord[]): AttendanceRecord[] => {
  const days = new Map<string, AttendanceRecord>();
  for (const record of records) {
    const key = `${record.employeeId}|${record.date}`;
    const existing = days.get(key);
    if (!existing || (!existing.checkOutTime && !!record.checkOutTime) ||
      (!!existing.checkOutTime === !!record.checkOutTime && record.checkInTime < existing.checkInTime)) days.set(key, record);
  }
  return [...days.values()];
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, users, isFullAccessUser } = useAuth();
  const didRemapEmployeeIds = useRef(false);
  const pendingNotificationDeliveries = useRef<NotificationItem[]>([]);
  const checkInInFlight = useRef<Promise<AttendanceRecord> | null>(null);
  const locationVerificationAttempt = useRef<string | null>(null);
  const [cloudReady, setCloudReady] = useState(() => !supabase);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const backgroundSaveChain = useRef<Promise<void>>(Promise.resolve());
  const pendingSaveCount = useRef(0);
  const checkOutInFlight = useRef<Promise<AttendanceRecord | undefined> | null>(null);
  const localWriteVersion = useRef(0);
  const failedBackgroundSaves = useRef(new Map<string, () => void>());
  const failedSaveDrafts = useRef(new Map<string, unknown>());
  useEffect(() => {
    const warnBeforeClosing = (event: BeforeUnloadEvent) => {
      if (!pendingSaveCount.current && !failedBackgroundSaves.current.size) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeClosing);
    return () => window.removeEventListener('beforeunload', warnBeforeClosing);
  }, []);

  // Helper to migrate employee IDs from legacy seed data
  const mapLegacyId = (id: string): string => {
    const normalizedId = id === 'emp_ragab' ? 'emp_ghada'
      : id === 'emp_barfan' ? 'emp_salama'
      : id === 'emp_nassar' ? 'emp_nassar_senior'
      : id === 'emp_mostafa_nassar' ? 'emp_mostafa_nasser'
      : id === 'emp_youssef' ? 'emp_youssef_osama'
      : id;
    const seedUser = INITIAL_USERS.find((user) => user.id === normalizedId);
    return seedUser ? users.find((user) => user.employeeCode === seedUser.employeeCode)?.id || normalizedId : normalizedId;
  };

  // Operational records always start empty until the live Supabase source is
  // loaded. This prevents pre-go-live demo data from briefly appearing.
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);

  const [geofenceZones, setGeofenceZones] = useState<GeofenceZone[]>(() => {
    const saved = localStorage.getItem('geo_zones_data');
    return saved ? JSON.parse(saved) : INITIAL_GEOFENCE_ZONES;
  });

  const [workSchedules, setWorkSchedules] = useState<WorkSchedule[]>(() => {
    const saved = localStorage.getItem('geo_schedules_data');
    return saved ? JSON.parse(saved) : INITIAL_WORK_SCHEDULES;
  });

  const [holidays, setHolidays] = useState<Holiday[]>(() => {
    const saved = localStorage.getItem('geo_holidays_data');
    return saved ? JSON.parse(saved) : INITIAL_HOLIDAYS;
  });

  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);

  const [leaveBalances, setLeaveBalances] = useState<LeaveBalance[]>([]);

  const [tasks, setTasks] = useState<Task[]>([]);

  const [kpiRecords, setKpiRecords] = useState<MonthlyKPIRecord[]>([]);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  type CloudKind = 'attendance' | 'zone' | 'schedule' | 'holiday' | 'leave_request' | 'leave_balance' | 'task' | 'kpi' | 'notification' | 'audit';
  type CloudDocument = { kind: CloudKind; document_id: string; owner_id: string | null; payload: unknown };
  const allCloudKinds: CloudKind[] = ['attendance', 'zone', 'schedule', 'holiday', 'leave_request', 'leave_balance', 'task', 'kpi', 'notification', 'audit'];
  const cloudSnapshots = useRef(new Map<CloudKind, Map<string, string>>());
  const backgroundConfirmed = useRef(new Map<string, string>());

  const createCloudSnapshots = (documents: CloudDocument[]) => {
    const snapshots = new Map<CloudKind, Map<string, string>>();
    allCloudKinds.forEach((kind) => snapshots.set(kind, new Map()));
    documents.forEach((document) => snapshots.get(document.kind)?.set(document.document_id, JSON.stringify(document.payload)));
    return snapshots;
  };

  const changedCloudKinds = (nextSnapshots: Map<CloudKind, Map<string, string>>) => allCloudKinds.filter((kind) => {
    const previous = cloudSnapshots.current.get(kind) || new Map<string, string>();
    const next = nextSnapshots.get(kind) || new Map<string, string>();
    if (previous.size !== next.size) return true;
    return [...next].some(([id, payload]) => previous.get(id) !== payload);
  });

  const rememberCloudDocuments = (documents: CloudDocument[], replaceKinds = true) => {
    localWriteVersion.current += 1;
    const kinds = new Set(documents.map((document) => document.kind));
    if (replaceKinds) kinds.forEach((kind) => cloudSnapshots.current.set(kind, new Map()));
    documents.forEach((document) => {
      backgroundConfirmed.current.delete(`${document.kind}:${document.document_id}`);
      const byId = cloudSnapshots.current.get(document.kind) || new Map<string, string>();
      byId.set(document.document_id, JSON.stringify(document.payload));
      cloudSnapshots.current.set(document.kind, byId);
    });
  };

  const writeDocumentSafely = async (kind: CloudKind, document: { id: string; ownerId: string | null; payload: unknown }, expected?: string) => {
    if (!supabase) return { ok: true };
    return writeCompanyDocumentSafely(supabase, kind, document, expected);
  };

  const persistDocuments = (kind: CloudKind, documents: Array<{ id: string; ownerId: string | null; payload: unknown }>, retrySnapshots?: Map<string, string>) => {
    if (!supabase || !cloudReady || !documents.length) return;
    const snapshot = cloudSnapshots.current.get(kind);
    const changed = documents.filter((document) => snapshot?.get(document.id) !== JSON.stringify(document.payload));
    if (!changed.length) {
      if (retrySnapshots) {
        failedBackgroundSaves.current.delete(kind);
        failedSaveDrafts.current.delete(kind);
        if (!failedBackgroundSaves.current.size) setSaveError(undefined);
      }
      return;
    }
    const expectedSnapshots = new Map(retrySnapshots || snapshot);
    pendingSaveCount.current += 1;
    localWriteVersion.current += 1;
    // Serial writes preserve the order of local edits. Refresh never replaces
    // local state while a save is pending or has failed.
    backgroundSaveChain.current = backgroundSaveChain.current.then(async () => {
      try {
        for (const document of changed) {
          const currentSnapshot = cloudSnapshots.current.get(kind)?.get(document.id);
          if (currentSnapshot === JSON.stringify(document.payload)) continue;
          const key = `${kind}:${document.id}`;
          const previousBackgroundSave = backgroundConfirmed.current.get(key);
          if (currentSnapshot !== expectedSnapshots.get(document.id) && currentSnapshot !== previousBackgroundSave) throw new Error('A newer version exists; review unsaved changes before retrying.');
          const result = await writeDocumentSafely(kind, document, currentSnapshot);
          if (!result.ok) throw new Error(result.message);
          rememberCloudDocuments([{ kind, document_id: document.id, owner_id: document.ownerId, payload: document.payload }], false);
          backgroundConfirmed.current.set(key, JSON.stringify(document.payload));
        }
        failedBackgroundSaves.current.delete(kind);
        failedSaveDrafts.current.delete(kind);
        if (!failedBackgroundSaves.current.size) setSaveError(undefined);
      } catch (error) {
        console.warn('Company background save failed', { kind, message: error instanceof Error ? error.message : 'Unknown save error' });
        failedBackgroundSaves.current.set(kind, () => persistDocuments(kind, documents, expectedSnapshots));
        failedSaveDrafts.current.set(kind, documents);
        setSaveError('Some changes have not been saved. Keep this page open and retry syncing.');
      } finally { pendingSaveCount.current -= 1; localWriteVersion.current += 1; }
    });
  };

  const persistDocumentNow = async (kind: CloudKind, document: { id: string; ownerId: string | null; payload: unknown }) => {
    if (!supabase) return { ok: true };
    if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again in a moment.' };
    localWriteVersion.current += 1;
    const result = await writeDocumentSafely(kind, document, cloudSnapshots.current.get(kind)?.get(document.id));
    localWriteVersion.current += 1;
    if (!result.ok) return result;
    rememberCloudDocuments([{ kind, document_id: document.id, owner_id: document.ownerId, payload: document.payload }], false);
    return { ok: true };
  };

  const retryPendingNotificationDeliveries = async () => {
    const pending = [...pendingNotificationDeliveries.current];
    if (!pending.length) return;
    const results = await Promise.all(pending.map(async (notification) => ({
      notification,
      result: await persistDocumentNow('notification', {
        id: notification.id,
        ownerId: notification.userId === 'all' ? null : notification.userId,
        payload: notification,
      }),
    })));
    pendingNotificationDeliveries.current = results
      .filter(({ result }) => !result.ok)
      .map(({ notification }) => notification);
    results.filter(({ result }) => result.ok).forEach(({ notification }) => dispatchPushNotification(notification));
  };

  const refreshCompanyData = async (): Promise<{ ok: boolean; message?: string }> => {
    if (!supabase || !currentUser?.id) return { ok: true };
    await backgroundSaveChain.current;
    if (failedBackgroundSaves.current.size) {
      [...failedBackgroundSaves.current.values()].forEach((retry) => retry());
      await backgroundSaveChain.current;
      if (failedBackgroundSaves.current.size) return { ok: false, message: 'Unsaved changes remain. Keep this page open and retry syncing.' };
    }
    setIsSyncing(true);
    const readVersion = localWriteVersion.current;
    const { data, error } = await readCompanyDocuments(supabase);
    const calculated = !error ? await supabase.rpc('get_calculated_leave_balances') : null;
    setIsSyncing(false);
    if (error) {
      console.error('Could not refresh central company data from Supabase', error.message);
      return { ok: false, message: error.message };
    }
    if (readVersion !== localWriteVersion.current || pendingSaveCount.current || failedBackgroundSaves.current.size) return { ok: false, message: 'Changes are being saved. Try syncing again shortly.' };
    const docs = (data || []) as CloudDocument[];
    allCloudKinds.forEach((kind) => cloudSnapshots.current.set(kind, new Map()));
    rememberCloudDocuments(docs);
    const byKind = (kind: CloudKind) => docs.filter((document) => document.kind === kind).map((document) => document.payload);
    const shouldHydrate = docs.length > 0 || !isFullAccessUser;
    if (shouldHydrate) {
      setAttendanceRecords(uniqueAttendanceDays(byKind('attendance') as AttendanceRecord[]));
      setGeofenceZones(byKind('zone') as GeofenceZone[]);
      setWorkSchedules(byKind('schedule') as WorkSchedule[]);
      setHolidays(byKind('holiday') as Holiday[]);
      setLeaveRequests(byKind('leave_request') as LeaveRequest[]);
      if (calculated && !calculated.error && Array.isArray(calculated.data)) setLeaveBalances(calculated.data as LeaveBalance[]);
      setTasks(byKind('task') as Task[]);
      setKpiRecords(byKind('kpi') as MonthlyKPIRecord[]);
      setNotifications((byKind('notification') as NotificationItem[]).sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt)));
      setAuditLogs(byKind('audit') as AuditLogItem[]);
    }
    setCloudReady(true);
    setLastSyncedAt(new Date().toISOString());
    await retryPendingNotificationDeliveries();
    return { ok: true };
  };

  // Supabase is the source of truth whenever configured. Browser storage is
  const exportUnsavedAndReload = async () => {
    if (pendingSaveCount.current || !failedSaveDrafts.current.size) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), drafts: Object.fromEntries(failedSaveDrafts.current) }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'unsaved-company-changes.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    const retainedRetries = new Map(failedBackgroundSaves.current);
    const retainedDrafts = new Map(failedSaveDrafts.current);
    failedBackgroundSaves.current.clear();
    failedSaveDrafts.current.clear();
    setSaveError(undefined);
    const result = await refreshCompanyData();
    if (!result.ok) {
      failedBackgroundSaves.current = retainedRetries;
      failedSaveDrafts.current = retainedDrafts;
      setSaveError(result.message || 'Could not reload saved records. Your unsaved drafts are still available.');
    }
  };

  // retained strictly as an offline cache, never as the only company record.
  useEffect(() => {
    if (!supabase || !currentUser?.id) return;
    setCloudReady(false);
    void refreshCompanyData();
  }, [currentUser?.id, isFullAccessUser]);

  // Every authorised company update is reflected across open devices. Realtime
  // is the fast path; a recovery poll covers projects where the publication has
  // not yet been enabled or a laptop has briefly lost its socket.
  useEffect(() => {
    if (!supabase || !currentUser?.id || !cloudReady) return;
    const client = supabase;
    let cancelled = false;
    let refreshTimer: number | undefined;
    const refreshOperationalInbox = async () => {
      if (pendingSaveCount.current || failedBackgroundSaves.current.size) return;
      const readVersion = localWriteVersion.current;
      const { data, error } = await readCompanyDocuments(client);
      if (cancelled || error || !data || readVersion !== localWriteVersion.current || pendingSaveCount.current || failedBackgroundSaves.current.size) return;
      const documents = data as CloudDocument[];
      const nextSnapshots = createCloudSnapshots(documents);
      const changed = changedCloudKinds(nextSnapshots);
      const calculated = changed.includes('leave_balance') || changed.includes('leave_request')
        ? await client.rpc('get_calculated_leave_balances') : null;
      if (cancelled || readVersion !== localWriteVersion.current || pendingSaveCount.current || failedBackgroundSaves.current.size) return;
      // The recovery poll normally finds no changes. Avoid filtering every
      // collection, JSON-stringifying state, and scheduling ten React updates
      // in that common case.
      if (!changed.length) {
        setLastSyncedAt(new Date().toISOString());
        return;
      }
      cloudSnapshots.current = nextSnapshots;
      const byKind = new Map<CloudKind, unknown[]>();
      allCloudKinds.forEach((kind) => byKind.set(kind, []));
      documents.forEach((document) => byKind.get(document.kind)?.push(document.payload));
      const payloads = (kind: CloudKind) => byKind.get(kind) || [];
      if (changed.includes('leave_request')) setLeaveRequests(payloads('leave_request') as LeaveRequest[]);
      if (changed.includes('task')) setTasks(payloads('task') as Task[]);
      if (changed.includes('notification')) setNotifications((payloads('notification') as NotificationItem[]).sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt)));
      if (changed.includes('attendance')) setAttendanceRecords(uniqueAttendanceDays(payloads('attendance') as AttendanceRecord[]));
      if (changed.includes('zone')) setGeofenceZones(payloads('zone') as GeofenceZone[]);
      if (changed.includes('schedule')) setWorkSchedules(payloads('schedule') as WorkSchedule[]);
      if (changed.includes('holiday')) setHolidays(payloads('holiday') as Holiday[]);
      if (changed.includes('leave_balance') || changed.includes('leave_request')) {
        if (calculated && !calculated.error && Array.isArray(calculated.data)) setLeaveBalances(calculated.data as LeaveBalance[]);
      }
      if (changed.includes('kpi')) setKpiRecords(payloads('kpi') as MonthlyKPIRecord[]);
      if (changed.includes('audit')) setAuditLogs(payloads('audit') as AuditLogItem[]);
      setLastSyncedAt(new Date().toISOString());
    };
    const channel = client
      .channel(`company-data-${currentUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_data_documents' }, () => {
        // Several documents can change in one workflow; coalesce their events
        // into one RLS-scoped refresh instead of causing a request storm.
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => { void refreshOperationalInbox(); }, 180);
      })
      .subscribe();
    // Realtime delivers normal updates immediately. The poll is only a safety
    // net for a missed socket event, so keep it light and do no work in a
    // background tab.
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshOperationalInbox();
    }, 90000);
    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible') void refreshOperationalInbox();
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      cancelled = true;
      window.clearTimeout(refreshTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshOnReturn);
      void client.removeChannel(channel);
    };
  }, [currentUser?.id, cloudReady]);

  // Seed data predates Supabase and references legacy employee IDs. Once the
  // real directory arrives, align every relation with the Auth/Profile UUID so
  // dashboards, tasks, leaves and KPI views remain populated after login.
  useEffect(() => {
    if (!users.length || didRemapEmployeeIds.current) return;
    didRemapEmployeeIds.current = true;
    setAttendanceRecords((prev) => prev.map((record) => ({ ...record, employeeId: mapLegacyId(record.employeeId), reviewedBy: record.reviewedBy ? mapLegacyId(record.reviewedBy) : undefined })));
    setLeaveBalances((prev) => prev.map((balance) => ({ ...balance, employeeId: mapLegacyId(balance.employeeId) })));
    setLeaveRequests((prev) => prev.flatMap((request) => {
      const employeeId = mapLegacyId(request.employeeId);
      const requester = users.find((user) => user.id === employeeId);
      // Remove legacy requests for leave-exempt leaders and observers. They
      // were seeded under the old dual-signature workflow and are not valid
      // under the department-owned policy.
      if (!canSubmitOwnLeave(requester)) return [];
      const approvers = getLeaveApprovers(requester, users);
      if (!approvers.length) return [];
      const normalizedStepStatus = request.status === 'approved'
        ? 'approved' as const
        : request.status === 'rejected'
        ? 'rejected' as const
        : 'pending' as const;
      return [{
        ...request,
        employeeId,
        approvalSteps: approvers.map((approver) => ({
          approverId: approver.id,
          approverName: approver.nameEn,
          status: normalizedStepStatus,
        })),
      }];
    }));
    setTasks((prev) => prev.map((task) => ({
      ...task,
      creatorId: mapLegacyId(task.creatorId),
      assigneeIds: task.assigneeIds.map(mapLegacyId),
      comments: task.comments.map((comment) => ({ ...comment, userId: mapLegacyId(comment.userId) })),
      activityLogs: task.activityLogs.map((log) => ({ ...log, userId: mapLegacyId(log.userId) })),
    })));
    setKpiRecords((prev) => prev.map((record) => ({
      ...record,
      employeeId: mapLegacyId(record.employeeId),
      evaluatorId: record.evaluatorId ? mapLegacyId(record.evaluatorId) : record.evaluatorId,
      reviewedBy: record.reviewedBy ? mapLegacyId(record.reviewedBy) : undefined,
    })));
    setNotifications((prev) => prev.map((notification) => ({ ...notification, userId: notification.userId === 'all' ? 'all' : mapLegacyId(notification.userId) })));
    setAuditLogs((prev) => prev.map((log) => ({ ...log, userId: mapLegacyId(log.userId) })));
  }, [users]);

  // Persistence effects
  useEffect(() => {
    cacheCompanyValue('geo_attendance_data', attendanceRecords);
    persistDocuments('attendance', attendanceRecords.map((record) => ({ id: record.id, ownerId: record.employeeId, payload: record })));
  }, [attendanceRecords, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_zones_data', geofenceZones);
    persistDocuments('zone', geofenceZones.map((zone) => ({ id: zone.id, ownerId: null, payload: zone })));
  }, [geofenceZones, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_schedules_data', workSchedules);
    persistDocuments('schedule', workSchedules.map((schedule) => ({ id: schedule.id, ownerId: null, payload: schedule })));
  }, [workSchedules, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_holidays_data', holidays);
    persistDocuments('holiday', holidays.map((holiday) => ({ id: holiday.id, ownerId: null, payload: holiday })));
  }, [holidays, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_leave_requests_data', leaveRequests);
    persistDocuments('leave_request', leaveRequests.map((request) => ({ id: request.id, ownerId: request.employeeId, payload: request })));
  }, [leaveRequests, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_leave_balances_data', leaveBalances);
    if (!supabase) persistDocuments('leave_balance', leaveBalances.map((balance) => ({ id: `${balance.employeeId}_${balance.leaveType}`, ownerId: balance.employeeId, payload: balance })));
  }, [leaveBalances, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_tasks_data', tasks);
    persistDocuments('task', tasks.map((task) => ({ id: task.id, ownerId: task.creatorId, payload: task })));
  }, [tasks, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_kpi_data', kpiRecords);
    persistDocuments('kpi', kpiRecords.map((record) => ({ id: record.id, ownerId: record.employeeId, payload: record })));
  }, [kpiRecords, cloudReady]);

  useEffect(() => {
    cacheCompanyValue('geo_notifs_data', notifications);
    // Reading a notification is private. New cross-user notifications are
    // written immediately by addNotification instead of being re-upserted by
    // the sender during this background sync.
    persistDocuments('notification', notifications
      .filter((notification) => notification.userId === currentUser?.id || notification.userId === 'all')
      .map((notification) => ({ id: notification.id, ownerId: notification.userId === 'all' ? null : notification.userId, payload: notification })));
  }, [notifications, cloudReady, currentUser?.id]);

  useEffect(() => {
    cacheCompanyValue('geo_audit_logs', auditLogs);
    persistDocuments('audit', auditLogs.map((log) => ({ id: log.id, ownerId: log.userId === 'system' ? null : log.userId, payload: log })));
  }, [auditLogs, cloudReady]);

  const logAction = (action: string, module: string, details: string) => {
    const newLog: AuditLogItem = {
      id: `aud_${crypto.randomUUID()}`,
      userId: currentUser?.id || 'system',
      userName: currentUser?.nameEn || 'System Automated Job',
      action,
      module,
      details,
      ipAddress: 'Not captured by client',
      timestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const addNotification = async (notif: Omit<NotificationItem, 'id' | 'createdAt' | 'isRead'>) => {
    const newItem: NotificationItem = {
      ...notif,
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      isRead: false,
      createdBy: currentUser?.id,
    };
    newItem.actionUrl = notificationActionUrl(newItem);
    setNotifications((prev) => [newItem, ...prev]);
    // This immediate write is what delivers the alert to another signed-in
    // employee; browser storage alone cannot cross devices or accounts.
    const rpcResult = supabase && newItem.userId !== 'all'
      ? await supabase.rpc('create_company_notification', { notification_payload: newItem })
      : { error: null };
    const result = rpcResult.error
      ? { ok: false, message: rpcResult.error.message }
      : supabase && newItem.userId !== 'all'
      ? { ok: true }
      : await persistDocumentNow('notification', {
          id: newItem.id,
          ownerId: newItem.userId === 'all' ? null : newItem.userId,
          payload: newItem,
        });
    if (result.ok && supabase && newItem.userId !== 'all') {
      rememberCloudDocuments([{ kind: 'notification', document_id: newItem.id, owner_id: newItem.userId, payload: newItem }]);
    }
    if (!result.ok) {
      console.error('Could not deliver notification', result.message);
      pendingNotificationDeliveries.current = [...pendingNotificationDeliveries.current.filter((item) => item.id !== newItem.id), newItem];
      return result;
    }
    dispatchPushNotification(newItem);
    return result;
  };

  // Use the company's local calendar day. UTC dates can otherwise create a
  // second attendance session around midnight in Cairo.
  const todayStr = companyDate();
  const todayAttendance = attendanceRecords.find(
    (r) => r.employeeId === currentUser?.id && r.date === todayStr
  );
  const calculatedAttendanceRecords = useMemo(() => attendanceRecords.map((record) => applyApprovedPermissions(record, leaveRequests, geofenceZones)), [attendanceRecords, leaveRequests, geofenceZones]);
  const calculatedTodayAttendance = calculatedAttendanceRecords.find((record) => record.employeeId === currentUser?.id && record.date === todayStr);

  // If check-in was saved without a fix, retain it unchanged and record a
  // separately timestamped position when the employee next opens the app.
  useEffect(() => {
    const record = todayAttendance;
    if (!cloudReady || !currentUser || !record || record.checkOutTime || record.locationVerification ||
      (Number.isFinite(record.checkInLatitude) && Number.isFinite(record.checkInLongitude)) ||
      locationVerificationAttempt.current === record.id) return;
    locationVerificationAttempt.current = record.id;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const retry = () => { if (!cancelled) retryTimer = setTimeout(() => { void verify(); }, 30000); };
    const verify = async () => {
      try {
        const coords = await getCurrentCoordinates();
        if (cancelled) return;
        let latest = record;
        if (supabase) {
          const { data, error } = await supabase.from('company_data_documents').select('payload')
            .eq('kind', 'attendance').eq('document_id', record.id).eq('owner_id', currentUser.id).single();
          if (cancelled) return;
          if (error || !data) { retry(); return; }
          latest = data.payload as AttendanceRecord;
        }
        if (latest.checkOutTime || latest.locationVerification ||
          (Number.isFinite(latest.checkInLatitude) && Number.isFinite(latest.checkInLongitude))) return;
        const updated: AttendanceRecord = { ...latest, locationVerification: { ...coords, capturedAt: new Date().toISOString() } };
        const result = await persistDocumentNow('attendance', { id: updated.id, ownerId: updated.employeeId, payload: updated });
        if (result.ok && !cancelled) setAttendanceRecords((previous) => previous.map((item) => item.id === updated.id ? updated : item));
        else if (!result.ok) retry();
      } catch {
        // GPS and network providers can need more time after permission is granted.
        retry();
      }
    };
    void verify();
    return () => { cancelled = true; if (retryTimer) clearTimeout(retryTimer); locationVerificationAttempt.current = null; };
  }, [cloudReady, currentUser?.id, todayAttendance?.id, todayAttendance?.checkOutTime, todayAttendance?.locationVerification]);

  const saveDailyNote = async (note: string) => {
    if (!todayAttendance || todayAttendance.employeeId !== currentUser?.id) return { ok: false, message: 'Attendance record not found.' };
    if (note.length > 2000) return { ok: false, message: 'Note is too long.' };
    const updated = { ...todayAttendance, employeeNote: note.trim() };
    const result = await persistDocumentNow('attendance', { id: updated.id, ownerId: updated.employeeId, payload: updated });
    if (!result.ok) return result;
    setAttendanceRecords((previous) => previous.map((record) => record.id === updated.id ? updated : record));
    return { ok: true };
  };

  // Check In Implementation
  const checkIn = (
    coords?: { latitude: number; longitude: number },
    forceStatus?: AttendanceStatus,
    notes?: string
  ): Promise<AttendanceRecord> => {
    if (checkInInFlight.current) return checkInInFlight.current;
    const pending = performCheckIn(coords, forceStatus, notes);
    checkInInFlight.current = pending;
    void pending.finally(() => { if (checkInInFlight.current === pending) checkInInFlight.current = null; }).catch(() => {});
    return pending;
  };

  const performCheckIn = async (
    coords?: { latitude: number; longitude: number }, forceStatus?: AttendanceStatus, notes?: string
  ): Promise<AttendanceRecord> => {
    if (!currentUser || currentUser.roleId === 'co_founder' || ['m.badawy@geoinformatics.com', 'platform.admin@geoinformatics.invalid'].includes(currentUser.email.toLowerCase())) throw new Error('Attendance is not required for this account.');
    if (!cloudReady) throw new Error('Company data is still loading. Please try again.');
    const now = new Date();
    const checkInDate = companyDate(now);
    // One attendance clock is allowed per employee per workday. Re-clicking a
    // check-in control must never reset a running clock or reopen a completed
    // workday.
    const existing = attendanceRecords.find(
      (record) => record.employeeId === currentUser.id && record.date === checkInDate
    );
    if (existing) return existing;
    if (supabase) {
      const { data, error } = await supabase.from('company_data_documents').select('payload')
        .eq('kind', 'attendance').eq('owner_id', currentUser.id).eq('is_archived', false)
        .eq('payload->>date', checkInDate).limit(1);
      if (error) throw new Error('Could not verify today’s attendance. Please try again.');
      if (data?.length) {
        const saved = data[0].payload as AttendanceRecord;
        setAttendanceRecords((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
        return saved;
      }
    }
    const timeStr = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now);
    const [hours, minutes] = timeStr.split(':').map(Number);

    // A confirmed device position is required for check-in; never invent one.
    let verifiedCoordinates = coords;
    if (!verifiedCoordinates) {
      try {
        verifiedCoordinates = await getCurrentCoordinates();
      } catch {
        throw new Error('Location unavailable. Enable location and try again.');
      }
    }
    if (!Number.isFinite(verifiedCoordinates.latitude) || !Number.isFinite(verifiedCoordinates.longitude)) throw new Error('Location unavailable. Enable location and try again.');
    // The initial company-data load can race an automatic check-in. Re-read
    // the shared zones before evaluating instead of using an empty snapshot.
    let checkInZones = geofenceZones;
    if (!checkInZones.some((zone) => zone.isActive) && supabase && cloudReady) {
      const { data } = await supabase.from('company_data_documents')
        .select('payload').eq('kind', 'zone').eq('is_archived', false);
      if (data?.length) checkInZones = data.map((item) => item.payload as GeofenceZone);
    }
    const hasActiveZone = checkInZones.some((zone) => zone.isActive);
    const geofenceResult = verifiedCoordinates && hasActiveZone
      ? evaluateGeofence(verifiedCoordinates.latitude, verifiedCoordinates.longitude, checkInZones)
      : {
          isInside: false,
          distanceMeters: undefined,
          nearestZone: checkInZones.find((zone) => zone.isPrimary) || checkInZones[0],
        };

    // Check if there is an approved WFH or external site leave for current user today
    const activeApprovedLeave = leaveRequests.find(
      (lr) =>
        lr.employeeId === currentUser?.id &&
        lr.status === 'approved' &&
        (lr.leaveType === 'wfh' || lr.leaveType === 'external_site') &&
        lr.startDate <= checkInDate &&
        lr.endDate >= checkInDate
    );

    let status: AttendanceStatus = 'present_inside';
    let statusNotes = notes || '';

    if (forceStatus) {
      status = forceStatus;
    } else if (activeApprovedLeave) {
      if (activeApprovedLeave.leaveType === 'wfh') {
        status = 'remote_approved';
        statusNotes = 'Approved Work From Home - Outside geofence permitted';
      } else if (activeApprovedLeave.leaveType === 'external_site') {
        status = 'external_approved';
        statusNotes = `Approved External Site (${activeApprovedLeave.externalSiteDetails?.projectName || 'Field Task'})`;
      } else {
        status = 'on_leave';
        statusNotes = 'Approved Leave';
      }
    } else if (!hasActiveZone) {
      status = 'outside_review';
      statusNotes = 'Office geofence unavailable. Attendance requires manager review.';
    } else if (!geofenceResult.isInside) {
      status = 'outside_review';
      statusNotes = `Outside company geofence zone (${geofenceResult.distanceMeters}m from ${geofenceResult.nearestZone.nameEn}). Requires review.`;
    } else {
      // The company permits arrival through 09:30 inclusive.
      const totalMins = hours * 60 + minutes;
      const officialStartMins = 9 * 60 + 30;
      if (totalMins > officialStartMins) {
        status = 'late';
        statusNotes = `Arrived after grace period (${totalMins - 9 * 60}m past 09:00).`;
      } else {
        status = 'present_inside';
        statusNotes = 'Present within company geofence zone.';
      }
    }

    const lateMinutes = Math.max(0, hours * 60 + minutes - (9 * 60 + 30));

    const newRecord: AttendanceRecord = {
      id: `att_manual_${currentUser.id}_${checkInDate}`,
      employeeId: currentUser?.id || 'unknown',
      date: checkInDate,
      checkInTime: timeStr,
      checkInAt: now.toISOString(),
      checkInLatitude: verifiedCoordinates?.latitude,
      checkInLongitude: verifiedCoordinates?.longitude,
      distanceMeters: geofenceResult.distanceMeters,
      status,
      statusNotes,
      totalDurationMinutes: 0,
      breakDurationMinutes: 0,
      netWorkedHours: 0,
      requiredDailyHours: 8,
      regularHours: 0,
      overtimeHours: 0,
      lateMinutes,
      earlyLeaveMinutes: 0,
      source: 'manual',
      reviewStatus: status === 'outside_review' ? 'pending' : undefined,
    };

    // Insert without overwriting another device's check-in. The stable key
    // makes concurrent new clients converge even before state has refreshed.
    if (supabase) {
      const { data, error } = await supabase.from('company_data_documents').upsert(
        { kind: 'attendance', document_id: newRecord.id, owner_id: newRecord.employeeId, payload: newRecord },
        { onConflict: 'kind,document_id', ignoreDuplicates: true }
      ).select('payload').maybeSingle();
      if (error) {
        // A concurrent legacy client may have won the database guard.
        const existingResult = await supabase.from('company_data_documents').select('payload')
          .eq('kind', 'attendance').eq('owner_id', currentUser.id).eq('is_archived', false)
          .eq('payload->>date', checkInDate).limit(1);
        if (existingResult.data?.length) {
          const saved = existingResult.data[0].payload as AttendanceRecord;
          setAttendanceRecords((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
          return saved;
        }
        throw new Error(error.message || 'Could not save attendance. Please try again.');
      }
      if (!data) {
        const existingResult = await supabase.from('company_data_documents').select('payload')
          .eq('kind', 'attendance').eq('document_id', newRecord.id).single();
        if (existingResult.error || !existingResult.data) throw new Error('Could not verify saved attendance. Please refresh.');
        const saved = existingResult.data.payload as AttendanceRecord;
        setAttendanceRecords((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
        return saved;
      }
      rememberCloudDocuments([{ kind: 'attendance', document_id: newRecord.id, owner_id: newRecord.employeeId, payload: newRecord }], false);
    }
    setAttendanceRecords((previous) => [newRecord, ...previous.filter((r) => !(r.employeeId === currentUser.id && r.date === checkInDate))]);

    if (status === 'outside_review' && hasActiveZone && !geofenceResult.isInside) {
      const manager = users.find((user) => user.email.toLowerCase() === 'amr.soghayar@geoinformatics.com');
      if (manager) void addNotification({ userId: manager.id, titleEn: 'Outside Zone Attendance Notice', titleAr: 'تنبيه حضور خارج النطاق الجغرافي',
        messageEn: `${currentUser.nameEn} checked in outside the company geofence (${geofenceResult.distanceMeters}m away).`,
        messageAr: `سجل ${currentUser.nameAr} حضوراً خارج النطاق المعتمد للشركة (${geofenceResult.distanceMeters} متر).`,
        type: 'geofence', priority: 'high', actionUrl: `attendance:${newRecord.id}` });
    }

    logAction('CHECK_IN', 'Attendance', `${currentUser?.nameEn} checked in. Status: ${status}, Distance: ${geofenceResult.distanceMeters ?? 'unavailable'}m`);
    return newRecord;
  };

  // Check Out Implementation
  const checkOut = (coords?: { latitude: number; longitude: number }, employeeNote?: string): Promise<AttendanceRecord | undefined> => {
    if (checkOutInFlight.current) return checkOutInFlight.current;
    const pending = performCheckOut(coords, employeeNote);
    checkOutInFlight.current = pending;
    void pending.finally(() => { if (checkOutInFlight.current === pending) checkOutInFlight.current = null; }).catch(() => {});
    return pending;
  };
  const performCheckOut = async (coords?: { latitude: number; longitude: number }, employeeNote?: string): Promise<AttendanceRecord | undefined> => {
    if (!currentUser) return undefined;
    const noteFields = checkoutNoteFields(employeeNote);
    const existing = attendanceRecords.find(
      (r) => r.employeeId === currentUser.id && r.date === todayStr
    );
    if (!existing || existing.checkOutTime) {
      return existing;
    }

    const now = new Date();
    const timeStr = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now);
    const [inHours, inMins] = existing.checkInTime.split(':').map(Number);
    const [outHours, outMins] = timeStr.split(':').map(Number);

    const inTotalMins = inHours * 60 + inMins;
    const outTotalMins = outHours * 60 + outMins;
    const startEpoch = existing.checkInAt ? Date.parse(existing.checkInAt) : companyDateTimeToEpoch(existing.date, existing.checkInTime);
    if (!Number.isFinite(startEpoch)) throw new Error('The check-in time is invalid. Contact an administrator.');
    const sessionDurationMins = Math.max(0, Math.floor((now.getTime() - startEpoch) / 60000));

    const requiredDailyHours = existing.requiredDailyHours || 8;
    const { breakDurationMinutes, netWorkedHours, regularHours, overtimeHours } = calculateAttendanceHours(sessionDurationMins, inTotalMins, outTotalMins, requiredDailyHours);

    // Early departure calculation: official end 17:00 (17*60 = 1020)
    const officialEndMins = 17 * 60;
    const earlyLeaveMinutes = Math.max(0, officialEndMins - outTotalMins);

    const updated: AttendanceRecord = {
      ...existing,
      ...noteFields,
      checkOutTime: timeStr,
      checkOutAt: now.toISOString(),
      checkOutLatitude: coords?.latitude,
      checkOutLongitude: coords?.longitude,
      totalDurationMinutes: sessionDurationMins,
      breakDurationMinutes,
      netWorkedHours,
      regularHours,
      overtimeHours,
      earlyLeaveMinutes,
    };

    const persisted = await persistDocumentNow('attendance', { id: updated.id, ownerId: updated.employeeId, payload: updated });
    if (!persisted.ok) throw new Error(persisted.message || 'Could not save check-out. Please try again.');
    setAttendanceRecords((previous) => previous.map((r) => (r.id === updated.id ? updated : r)));

    logAction(
      'CHECK_OUT',
      'Attendance',
      `${currentUser.nameEn} checked out. Worked: ${netWorkedHours}h, Regular: ${regularHours}h, Overtime: ${overtimeHours}h`
    );

    return applyApprovedPermissions(updated, leaveRequests, geofenceZones);
  };

  const resolveAttendanceException = (recordId: string, decision: 'approved' | 'rejected', notes?: string) => {
    setAttendanceRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        return {
          ...r,
          reviewStatus: decision,
          status: decision === 'approved' ? 'outside_exception' : 'absent',
          reviewedBy: currentUser?.nameEn,
          reviewNotes: notes || (decision === 'approved' ? 'Exception authorized by HR' : 'Outside zone rejected; marked absent'),
        };
      })
    );
    logAction('ATTENDANCE_EXCEPTION_RESOLVED', 'Attendance', `Record ${recordId} was ${decision} by ${currentUser?.nameEn}`);
  };

  // The approver route is resolved by Supabase. This gives a regular employee
  // the correct signatories without granting access to private staff profiles.
  const createLeaveRequest = async (req: Omit<LeaveRequest, 'id' | 'createdAt' | 'status' | 'approvalSteps'>) => {
    if (!currentUser || req.employeeId !== currentUser.id || !canSubmitOwnLeave(currentUser)) {
      return { ok: false, message: 'You are not allowed to submit this request.' };
    }
    if (!isCompanyDateRange(req.startDate, req.endDate)) {
      return { ok: false, message: 'Enter a valid Cairo calendar range: the end date cannot be before the start date.' };
    }
    if (!Number.isFinite(req.durationUnits) || req.durationUnits <= 0) {
      return { ok: false, message: 'Enter a valid requested duration.' };
    }
    if (['late_arrival', 'early_leave', 'short_hourly'].includes(req.leaveType) && req.startDate !== req.endDate) {
      return { ok: false, message: 'Hourly permissions must start and end on the same Cairo calendar day.' };
    }
    const requester = users.find((user) => user.id === req.employeeId) || currentUser;
    let approvers = getLeaveApprovers(requester, users).map((user) => ({ id: user.id, nameEn: user.nameEn }));
    if (supabase) {
      const { data, error } = await supabase.rpc('get_leave_approvers_for_current_user');
      if (!error && Array.isArray(data)) {
        approvers = data.map((approver) => ({ id: approver.id as string, nameEn: approver.name_en as string }));
      } else if (!approvers.length) {
        return { ok: false, message: error?.message || 'Could not load the approval route.' };
      }
    }
    if (!approvers.length || (req.proxyEmployeeId && req.proxyEmployeeId === requester.id)) {
      return { ok: false, message: 'Wait for the approval route to load and select a different colleague if assigning cover.' };
    }

    const newRequest: LeaveRequest = {
      ...req,
      id: `lr_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      status: 'pending_approval',
      approvalSteps: approvers.map((approver) => ({ approverId: approver.id, approverName: approver.nameEn, status: 'pending' })),
    };
    const persisted = await persistDocumentNow('leave_request', { id: newRequest.id, ownerId: requester.id, payload: newRequest });
    if (!persisted.ok) return persisted;

    setLeaveRequests((prev) => [newRequest, ...prev]);
    if (!supabase && !['wfh', 'external_site', 'late_arrival', 'early_leave', 'short_hourly'].includes(req.leaveType)) setLeaveBalances((prev) => prev.map((balance) =>
      balance.employeeId === req.employeeId && balance.leaveType === req.leaveType
        ? { ...balance, pending: balance.pending + req.durationUnits }
        : balance
    ));
    if (supabase) {
      const calculated = await supabase.rpc('get_calculated_leave_balances');
      if (!calculated.error && Array.isArray(calculated.data)) setLeaveBalances(calculated.data as LeaveBalance[]);
    }

    approvers.forEach((approver) => addNotification({
      userId: approver.id,
      titleEn: 'Leave Request Awaiting Your Approval',
      titleAr: 'طلب إجازة جديد بانتظار اعتمادكم',
      messageEn: `${requester.nameEn} submitted a ${req.leaveType} request (${req.durationUnits} ${req.unit}).`,
      messageAr: `تم تقديم طلب ${req.leaveType} لمدة ${req.durationUnits} ${req.unit} وبانتظار اعتمادكم.`,
      type: 'leave', priority: 'high', actionUrl: leaveRequestAction(newRequest),
    }));
    if (req.leaveType !== 'wfh' && req.proxyEmployeeId) addNotification({
      userId: req.proxyEmployeeId,
      titleEn: 'Leave Cover Assignment',
      titleAr: 'تكليف بتغطية مهام زميل',
      messageEn: `${requester.nameEn} nominated you to cover assigned work during ${req.startDate} to ${req.endDate}. This is an assignment notice; no response is required.`,
      messageAr: `تم تكليفك بتغطية مهام ${requester.nameAr} خلال الفترة من ${req.startDate} إلى ${req.endDate}. هذا إشعار تكليف ولا يتطلب منك قبولاً أو رفضاً.`,
      type: 'leave', priority: 'high', actionUrl: 'notification',
    });
    logAction('LEAVE_REQUESTED', 'Leaves', `Request for ${req.durationUnits} ${req.unit} of ${req.leaveType} created`);
    return { ok: true };
  };

  const handleLeaveApproval = async (
    requestId: string,
    approverId: string,
    decision: 'approved' | 'rejected',
    notes?: string
  ) => {
    const target = leaveRequests.find((r) => r.id === requestId);
    if (!target) return { ok: false, message: 'Leave request not found.' };
    if (decision === 'rejected' && !notes?.trim()) return { ok: false, message: 'A rejection reason is required.' };
    if ((notes || '').length > 2000) return { ok: false, message: 'Decision note is too long.' };
    // An approver may act only as themselves, and only on the one step routed
    // to them. Full platform access does not bypass leave ownership.
    if (!currentUser || currentUser.id !== approverId) return { ok: false, message: 'You may act only as yourself.' };
    if (!target.approvalSteps.some((step) => step.approverId === approverId)) return { ok: false, message: 'You are not assigned to this leave request.' };

    if (supabase) {
      if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again in a moment.' };
      const { data, error } = await supabase.rpc('transition_company_leave', {
        request_document_id: requestId,
        next_decision: decision,
        decision_note: notes?.trim() || null,
      });
      if (error) {
        const missing = error.code === 'PGRST202' || error.message.includes('transition_company_leave');
        return { ok: false, message: missing ? 'Database migration 0029 is required to approve leave requests safely.' : error.message };
      }
      const result = data as { request?: LeaveRequest; balance?: LeaveBalance | null; notification?: NotificationItem } | null;
      if (!result?.request || result.request.id !== requestId) {
        return { ok: false, message: 'The server did not return the authoritative leave request. Refresh and try again.' };
      }
      setLeaveRequests((prev) => prev.map((request) => request.id === requestId ? result.request! : request));
      const calculated = await supabase.rpc('get_calculated_leave_balances');
      if (!calculated.error && Array.isArray(calculated.data)) setLeaveBalances(calculated.data as LeaveBalance[]);
      if (result.notification?.userId === currentUser.id) setNotifications((prev) => [result.notification!, ...prev]);
      rememberCloudDocuments([
        { kind: 'leave_request', document_id: result.request.id, owner_id: result.request.employeeId, payload: result.request },
        ...(result.balance ? [{ kind: 'leave_balance' as const, document_id: `${result.balance.employeeId}_${result.balance.leaveType}`, owner_id: result.balance.employeeId, payload: result.balance }] : []),
        ...(result.notification ? [{ kind: 'notification' as const, document_id: result.notification.id, owner_id: result.notification.userId, payload: result.notification }] : []),
      ], false);
      if (result.notification) dispatchPushNotification(result.notification);
      logAction('LEAVE_APPROVAL_UPDATED', 'Leaves', `Request ${requestId}: ${approverId} changed decision to ${decision}; status ${result.request.status}`);
      return { ok: true };
    }

    // A signatory may reverse a prior rejection (or an approval). The request
    // status is recomputed from every individual decision, not treated as an
    // irreversible one-way state.
    const updatedSteps = target.approvalSteps.map((step) =>
      step.approverId === approverId
        ? { ...step, status: decision, actionDate: new Date().toISOString(), notes }
        : step
    );
    const nextStatus = updatedSteps.every((step) => step.status === 'approved')
      ? 'approved'
      : updatedSteps.some((step) => step.status === 'rejected')
      ? 'rejected'
      : updatedSteps.some((step) => step.status === 'approved')
      ? 'partially_approved'
      : 'pending_approval';
    const wasApproved = target.status === 'approved';
    const isApproved = nextStatus === 'approved';

    setLeaveRequests((prev) => prev.map((request) =>
      request.id === requestId ? { ...request, status: nextStatus, approvalSteps: updatedSteps } : request
    ));

    if (!['wfh', 'external_site', 'late_arrival', 'early_leave', 'short_hourly'].includes(target.leaveType) && (wasApproved !== isApproved || (target.status !== 'rejected' && nextStatus === 'rejected') || (target.status === 'rejected' && nextStatus !== 'rejected'))) {
      setLeaveBalances((prev) => prev.map((balance) => {
        if (balance.employeeId !== target.employeeId || balance.leaveType !== target.leaveType) return balance;
        if (!wasApproved && isApproved) return { ...balance, pending: Math.max(0, balance.pending - target.durationUnits), used: balance.used + target.durationUnits, remaining: Math.max(0, balance.remaining - target.durationUnits) };
        if (wasApproved && !isApproved) return { ...balance, used: Math.max(0, balance.used - target.durationUnits), remaining: balance.remaining + target.durationUnits, pending: nextStatus === 'rejected' ? balance.pending : balance.pending + target.durationUnits };
        if (target.status !== 'rejected' && nextStatus === 'rejected') return { ...balance, pending: Math.max(0, balance.pending - target.durationUnits) };
        if (target.status === 'rejected' && nextStatus !== 'rejected') return { ...balance, pending: balance.pending + target.durationUnits };
        return balance;
      }));
    }

    addNotification({
      userId: target.employeeId,
      titleEn: isApproved ? 'Leave Request Fully Approved' : nextStatus === 'rejected' ? 'Leave Request Rejected' : 'Leave Approval Updated',
      titleAr: isApproved ? 'تم اعتماد طلب الإجازة نهائياً' : nextStatus === 'rejected' ? 'تم رفض طلب الإجازة' : 'تم تحديث قرار اعتماد الإجازة',
      messageEn: `${currentUser.nameEn} changed their decision to ${decision}. Current request status: ${nextStatus}.${notes?.trim() ? ` Comment: ${notes.trim()}` : ''}`,
      messageAr: `قام ${currentUser.nameAr} بتحديث قراره إلى ${decision === 'approved' ? 'الموافقة' : 'الرفض'}. الحالة الحالية للطلب: ${nextStatus}.${notes?.trim() ? ` التعليق: ${notes.trim()}` : ''}`,
      type: 'leave', priority: 'high', actionUrl: leaveRequestAction(target),
    });
    logAction('LEAVE_APPROVAL_UPDATED', 'Leaves', `Request ${requestId}: ${approverId} changed decision to ${decision}; status ${nextStatus}`);
    return { ok: true };

    /* Legacy single-step implementation retained in history:
    if (decision === 'rejected') {
      // Immediate rejection of the entire request
      const updatedSteps = target.approvalSteps.map((step) =>
        step.approverId === approverId
          ? { ...step, status: 'rejected' as const, actionDate: new Date().toISOString(), notes }
          : step
      );

      setLeaveRequests((prev) =>
        prev.map((r) =>
          r.id === requestId ? { ...r, status: 'rejected', approvalSteps: updatedSteps } : r
        )
      );

      // Restore pending balance
      setLeaveBalances((prev) =>
        prev.map((bal) => {
          if (bal.employeeId === target.employeeId && bal.leaveType === target.leaveType) {
            return {
              ...bal,
              pending: Math.max(0, bal.pending - target.durationUnits),
            };
          }
          return bal;
        })
      );

      // Notify requester
      addNotification({
        userId: target.employeeId,
        titleEn: 'Leave Request Rejected',
        titleAr: 'تم رفض طلب الإجازة',
        messageEn: `Your request was rejected by an authorised reviewer. Notes: ${notes || 'No notes provided.'}`,
        messageAr: `تم رفض طلبكم من قِبل إدارة الشركة. الملاحظات: ${notes || 'لا توجد ملاحظات.'}`,
        type: 'leave',
        priority: 'high',
        actionUrl: `leave:${requestId}`,
      });

      logAction('LEAVE_REJECTED', 'Leaves', `Request ${requestId} rejected by ${approverId}`);
      return;
    }

    // Approver Approved this step
    const updatedSteps = target.approvalSteps.map((step) =>
      step.approverId === approverId
        ? { ...step, status: 'approved' as const, actionDate: new Date().toISOString(), notes }
        : step
    );

    const allApproved = updatedSteps.every((s) => s.status === 'approved');

    if (allApproved) {
      // Fully approved!
      setLeaveRequests((prev) =>
        prev.map((r) =>
          r.id === requestId ? { ...r, status: 'approved', approvalSteps: updatedSteps } : r
        )
      );

      // Deduct balance: pending -= duration, used += duration, remaining -= duration
      setLeaveBalances((prev) =>
        prev.map((bal) => {
          if (bal.employeeId === target.employeeId && bal.leaveType === target.leaveType) {
            return {
              ...bal,
              pending: Math.max(0, bal.pending - target.durationUnits),
              used: bal.used + target.durationUnits,
              remaining: Math.max(0, bal.remaining - target.durationUnits),
            };
          }
          return bal;
        })
      );

      // Update attendance status if date covers today
      if (target.startDate <= todayStr && target.endDate >= todayStr) {
        const attStatus: AttendanceStatus =
          target.leaveType === 'wfh'
            ? 'remote_approved'
            : target.leaveType === 'external_site'
            ? 'external_approved'
            : 'on_leave';

        setAttendanceRecords((prev) =>
          prev.map((r) => {
            if (r.employeeId === target.employeeId && r.date === todayStr) {
              return { ...r, status: attStatus, statusNotes: `Approved ${target.leaveType}` };
            }
            return r;
          })
        );
      }

      // Notify employee
      addNotification({
        userId: target.employeeId,
        titleEn: 'Leave Request Fully Approved',
        titleAr: 'تم اعتماد طلب الإجازة نهائياً',
        messageEn: `Your ${target.leaveType} request has received all required approvals. Balances and attendance are synchronized.`,
        messageAr: `تم اعتماد طلبكم بعد اكتمال جميع الموافقات المطلوبة، وتم تحديث الأرصدة والحضور بنجاح.`,
        type: 'leave',
        priority: 'high',
        actionUrl: `leave:${requestId}`,
      });

      logAction('LEAVE_FULLY_APPROVED', 'Leaves', `Request ${requestId} fully approved by dual signatories`);
    } else {
      // 1 of 2 approved -> Partially Approved
      setLeaveRequests((prev) =>
        prev.map((r) =>
          r.id === requestId ? { ...r, status: 'partially_approved', approvalSteps: updatedSteps } : r
        )
      );

      // Notify the other approver
      const pendingStep = updatedSteps.find((s) => s.status === 'pending');
      if (pendingStep) {
        addNotification({
          userId: pendingStep.approverId,
          titleEn: 'Second Sign-off Required for Leave',
          titleAr: 'مطلوب التوقيع الثاني لاعتماد الإجازة',
          messageEn: `Request ${requestId} has received initial sign-off. Your final approval is pending.`,
          messageAr: `حصل الطلب ${requestId} على التوقيع الأول، وبانتظار اعتمادكم النهائي لإتمامه.`,
          type: 'leave',
          priority: 'high',
          actionUrl: `leave:${requestId}`,
        });
      }

      logAction('LEAVE_PARTIALLY_APPROVED', 'Leaves', `Request ${requestId} signed by ${approverId}`);
    }
    */
  };

  const cancelLeaveRequest = async (requestId: string) => {
    const target = leaveRequests.find((r) => r.id === requestId);
    if (!target || !currentUser || target.employeeId !== currentUser.id) return { ok: false, message: 'Request not found or not authorised.' };
    if (target.status === 'approved') return { ok: false, message: 'Fully approved requests cannot be cancelled.' };
    if (supabase) {
      const { data, error } = await supabase.rpc('cancel_company_leave', { request_document_id: requestId });
      if (error || !data) return { ok: false, message: error?.message || 'Could not cancel request.' };
      const saved = data as LeaveRequest;
      setLeaveRequests((prev) => prev.map((item) => item.id === requestId ? saved : item));
      rememberCloudDocuments([{ kind: 'leave_request', document_id: saved.id, owner_id: saved.employeeId, payload: saved }], false);
      const calculated = await supabase.rpc('get_calculated_leave_balances');
      if (!calculated.error && Array.isArray(calculated.data)) setLeaveBalances(calculated.data as LeaveBalance[]);
      return { ok: true };
    }

    const affectsLeaveBalance = !['wfh', 'external_site', 'late_arrival', 'early_leave', 'short_hourly'].includes(target.leaveType);
    if (affectsLeaveBalance && (target.status === 'pending_approval' || target.status === 'partially_approved')) {
      setLeaveBalances((prev) =>
        prev.map((bal) => {
          if (bal.employeeId === target.employeeId && bal.leaveType === target.leaveType) {
            return {
              ...bal,
              pending: Math.max(0, bal.pending - target.durationUnits),
            };
          }
          return bal;
        })
      );
    }

    setLeaveRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'cancelled' } : r))
    );

    logAction('LEAVE_CANCELLED', 'Leaves', `Request ${requestId} cancelled and balance restored`);
    return { ok: true };
  };

  // Tasks Management
  const createTask = async (taskData: Omit<Task, 'id' | 'activityLogs' | 'comments'>) => {
    if (!isCompanyDateRange(taskData.startDate, taskData.dueDate)) {
      return { ok: false, message: 'Task dates are invalid: the due date cannot be before the start date.' };
    }
    if (taskData.assigneeIds.some((id) => users.find((user) => user.id === id)?.roleId === 'co_founder')) {
      return { ok: false, message: 'Monitoring-only co-founders cannot be assigned operational tasks.' };
    }
    const actorEmail = currentUser?.email?.toLowerCase();
    const activeAssignees = taskData.assigneeIds
      .map((id) => users.find((user) => user.id === id))
      .filter((user): user is User => !!user && user.status === 'active');
    const isGisOrRsMember = (user: User) =>
      user.departmentId === 'gis' || user.departmentId === 'remote_sensing';
    const businessMemberEmails = new Set([
      'sherif.younes@geoinformatics.com',
      'abdelrahman.nassar@geoinformatics.com',
      'ahmed.salah@geoinformatics.com',
    ]);
    const hasOnlyApprovedAssignees = activeAssignees.length === taskData.assigneeIds.length;
    const canCreateForAssignees = hasOnlyApprovedAssignees && (
      currentUser?.roleId === 'sys_admin' ||
      (actorEmail === 'm.badawy@geoinformatics.com' && activeAssignees.every((user) =>
        ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'].includes(user.email.toLowerCase())
      )) ||
      (actorEmail === 'badr.ibrahim@geoinformatics.com' && activeAssignees.every(user => isGisOrRsMember(user) || isLeadershipTaskPeer(actorEmail, user.email))) ||
      (actorEmail === 'sherif.younes@geoinformatics.com' && activeAssignees.every((user) => user.departmentId === 'remote_sensing' && user.id !== currentUser.id)) ||
      (actorEmail === 'amr.soghayar@geoinformatics.com' && activeAssignees.every((user) =>
        user.email.toLowerCase() === 'adel.ahmed@geoinformatics.com' || businessMemberEmails.has(user.email.toLowerCase()) || isLeadershipTaskPeer(actorEmail, user.email)
      )));
    if (!canCreateForAssignees) {
      return { ok: false, message: 'Your approved task route does not include one or more selected employees.' };
    }
    const newTask: Task = {
      ...taskData,
      creatorId: currentUser.id,
      id: `tsk_${Date.now()}`,
      comments: [],
      lastStatusChangedAt: new Date().toISOString(),
      stageHistory: [],
      activityLogs: [
        {
          id: `act_${Date.now()}`,
          userId: currentUser?.id || 'system',
          action: 'Created task and assigned team',
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const taskNotifications: NotificationItem[] = taskData.assigneeIds.map((uid, index) => ({
      id: `notif_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      isRead: false,
      createdBy: currentUser.id,
        userId: uid,
        titleEn: 'New task assigned · Awaiting start',
        titleAr: 'مهمة جديدة · بانتظار البدء',
        messageEn: `${currentUser.nameEn} assigned you “${taskData.title}” in ${taskData.projectName || 'General work'}. Priority: ${taskData.priority}. Due: ${taskData.dueDate}. Next: open the task and start work.`,
        messageAr: `تم تكليفك بمهمة «${taskData.title}» ضمن ${taskData.projectName || 'الأعمال العامة'}. الأولوية: ${taskData.priority}. تاريخ الاستحقاق: ${taskData.dueDate}. الخطوة التالية: افتح المهمة وابدأ العمل.`,
        type: 'task',
        priority: taskData.priority === 'critical' || taskData.priority === 'high' ? 'high' : 'medium',
        actionUrl: `task:${newTask.id}`,
    }));

    if (supabase) {
      if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again in a moment.' };
      const { error } = await supabase.rpc('create_company_task_delivery', {
        task_payload: newTask,
        notification_payloads: taskNotifications,
      });
      if (error) {
        const missingMigration = error.code === 'PGRST202' || error.message.includes('create_company_task_delivery');
        return {
          ok: false,
          message: missingMigration
            ? 'Database migration 0016 is required before tasks can be delivered safely.'
            : error.message,
        };
      }
      rememberCloudDocuments([
        { kind: 'task', document_id: newTask.id, owner_id: newTask.creatorId, payload: newTask },
        ...taskNotifications.map((notification) => ({
          kind: 'notification' as const,
          document_id: notification.id,
          owner_id: notification.userId,
          payload: notification,
        })),
      ]);
      setTasks((prev) => [newTask, ...prev]);
      const ownNotifications = taskNotifications.filter((notification) => notification.userId === currentUser.id);
      if (ownNotifications.length) setNotifications((prev) => [...ownNotifications, ...prev]);
      taskNotifications.forEach(dispatchPushNotification);
      logAction('TASK_CREATED', 'Tasks', `Created and delivered task "${taskData.title}"`);
      return { ok: true, taskId: newTask.id, message: 'Task and assignee notifications were saved together.' };
    }

    // Local development fallback only. Production uses the atomic RPC above.
    setTasks((prev) => [newTask, ...prev]);
    const deliveries = await Promise.all(taskNotifications.map((notification) => addNotification(notification)));

    logAction('TASK_CREATED', 'Tasks', `Created task "${taskData.title}"`);
    const failedDeliveries = deliveries.filter((delivery) => !delivery.ok);
    return failedDeliveries.length
      ? { ok: true, taskId: newTask.id, message: 'The task was saved. One or more alerts are queued for retry; use Sync if they do not arrive.' }
      : { ok: true, taskId: newTask.id, message: 'Task saved and delivered to the assigned employee.' };
  };

  const updateTask = (updatedTask: Task) => {
    if (updatedTask.creatorId !== currentUser.id) return;
    setTasks((prev) => prev.map((t) => (t.id === updatedTask.id ? updatedTask : t)));
    logAction('TASK_UPDATED', 'Tasks', `Updated task "${updatedTask.title}"`);
  };

  const deleteTask = (taskId: string) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.creatorId !== currentUser.id) return;
    void updateTaskStatus(taskId, 'cancelled', 'Archived by an authorised manager; record retained.');
  };

  const transitionTask = async (taskId: string, newStatus: TaskStatus, note?: string, reviewScore?: number, taskSnapshot?: Task) => {
    const target = taskSnapshot || tasks.find((task) => task.id === taskId);
    if (!target) return { ok: false, message: 'Task not found.' };
    const isParticipant = target.assigneeIds.includes(currentUser.id) || target.creatorId === currentUser.id;
    if (!isParticipant) return { ok: false, message: 'You are not authorised to update this task.' };
    if (!canTransitionTask(target.status, newStatus)) return { ok: false, message: `Invalid workflow transition: ${target.status} → ${newStatus}.` };
    if (['blocked', 'needs_revision', 'cancelled'].includes(newStatus) && !note?.trim()) return { ok: false, message: 'A reason is required for this stage.' };

    const timestamp = new Date().toISOString();
    const historyEntry = {
      id: `stage_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      from: target.status,
      to: newStatus,
      actorId: currentUser.id,
      actorName: currentUser.nameEn,
      timestamp,
      note: note?.trim() || undefined,
    };
    // The person responsible for the task must receive every operational
    // update from the assignee, including a return to an earlier stage. A
    // manager decision travels back to every assignee. The database RPC
    // repeats this recipient validation before anything is saved.
    const recipientIds = new Set<string>();
    const actorIsManager = target.creatorId === currentUser.id;
    if (actorIsManager) target.assigneeIds.forEach((id) => recipientIds.add(id));
    else recipientIds.add(target.creatorId);
    recipientIds.delete(currentUser.id);
    const deliveries = [...recipientIds].map((recipientId) => buildTaskStageNotification({
      task: target, from: target.status, to: newStatus, actor: currentUser, recipientId, note,
    }));
    let nextTask: Task = {
      ...target,
      status: newStatus,
      progressPercent: newStatus === 'completed' ? 100 : newStatus === 'in_progress' ? Math.max(10, target.progressPercent) : target.progressPercent,
      lastStatusChangedAt: timestamp,
      completedAt: newStatus === 'completed' ? timestamp : target.completedAt,
      archivedAt: newStatus === 'cancelled' ? timestamp : target.archivedAt,
      reviewScore: reviewScore ?? target.reviewScore,
      managerReviewNotes: note ?? target.managerReviewNotes,
      stageHistory: [...(target.stageHistory || []), historyEntry],
      activityLogs: [...target.activityLogs, {
        id: `act_${Date.now()}`,
        userId: currentUser.id,
        action: `${TASK_STAGE_META[target.status].en} → ${TASK_STAGE_META[newStatus].en}${note ? ` · ${note}` : ''}`,
        timestamp,
      }],
    };
    if (supabase) {
      if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again.' };
      const { data, error } = await supabase.rpc('transition_company_task', {
        task_document_id: taskId,
        expected_status: target.status,
        next_status: newStatus,
        transition_note: note || null,
        transition_notifications: deliveries,
        task_review_score: reviewScore ?? null,
      });
      if (error) {
        const missing = error.code === 'PGRST202' || error.message.includes('transition_company_task');
        return { ok: false, message: missing ? 'Database migration 0020 is required to update task stages safely.' : error.message };
      }
      const authoritativeTask = (data as { task?: Task } | null)?.task;
      if (!authoritativeTask || authoritativeTask.id !== taskId || authoritativeTask.status !== newStatus) {
        return { ok: false, message: 'The server did not return the authoritative task state. Refresh and try again.' };
      }
      nextTask = authoritativeTask;
      rememberCloudDocuments([
        { kind: 'task', document_id: nextTask.id, owner_id: nextTask.creatorId, payload: nextTask },
        ...deliveries.map((notification) => ({ kind: 'notification' as const, document_id: notification.id, owner_id: notification.userId, payload: notification })),
      ], false);
    } else if (deliveries.length) {
      setNotifications((previous) => [...deliveries, ...previous]);
    }
    setTasks((prev) => prev.map((task) => task.id === taskId ? nextTask : task));
    deliveries.forEach(dispatchPushNotification);
    logAction('TASK_STATUS_CHANGED', 'Tasks', `Task ${taskId} moved to ${newStatus}`);
    return { ok: true };
  };

  const updateTaskStatus = (taskId: string, newStatus: TaskStatus, note?: string) => transitionTask(taskId, newStatus, note);

  const toggleSubtask = async (taskId: string, subtaskId: string) => {
    const target = tasks.find((task) => task.id === taskId);
    if (!target || !target.assigneeIds.includes(currentUser.id)) return { ok: false, message: 'You are not authorised to update this task.' };
    if (!target.subtasks.some((subtask) => subtask.id === subtaskId)) return { ok: false, message: 'Task step not found. Refresh and try again.' };
    const updatedSubs = target.subtasks.map((subtask) => subtask.id === subtaskId ? { ...subtask, isCompleted: !subtask.isCompleted } : subtask);
    const progress = updatedSubs.length ? Math.round((updatedSubs.filter((subtask) => subtask.isCompleted).length / updatedSubs.length) * 100) : 0;
    const updatedTask = { ...target, subtasks: updatedSubs, progressPercent: progress };
    if (supabase) {
      const persisted = await persistDocumentNow('task', { id: updatedTask.id, ownerId: updatedTask.creatorId, payload: updatedTask });
      if (!persisted.ok) return persisted;
    }
    setTasks((previous) => previous.map((task) => task.id === taskId ? updatedTask : task));
    if (progress === 100 && canTransitionTask(target.status, 'submitted')) {
      const result = await transitionTask(taskId, 'submitted', undefined, undefined, updatedTask);
      if (!result.ok) return { ok: false, message: `Step saved, but submission for review failed: ${result.message || 'Please try again.'}` };
    }
    return { ok: true };
  };

  const addTaskSubtask = (taskId: string, title: string) => {
    const target = tasks.find((task) => task.id === taskId);
    if (!target || !title.trim() || (target.creatorId !== currentUser.id && !target.assigneeIds.includes(currentUser.id))) return;
    setTasks((previous) => previous.map((task) => task.id === taskId ? {
      ...task,
      subtasks: [...task.subtasks, { id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title: title.trim(), isCompleted: false }],
    } : task));
  };

  const addTaskAttachment = async (taskId: string, name: string, url: string) => {
    const target = tasks.find((task) => task.id === taskId);
    if (!target || !name.trim() || !/^https:\/\//i.test(url.trim()) || (target.creatorId !== currentUser.id && !target.assigneeIds.includes(currentUser.id))) return { ok: false, message: 'A valid HTTPS link and task access are required.' };
    const attachment = { id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, name: name.trim(), fileType: 'link' as const, url: url.trim(), uploadedAt: new Date().toISOString() };
    if (!supabase) {
      setTasks((previous) => previous.map((task) => task.id === taskId ? { ...task, attachments: [...task.attachments, attachment] } : task));
      return { ok: true };
    }
    if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again.' };
    const { data, error } = await supabase.rpc('add_company_task_attachment', { task_document_id: taskId, attachment_payload: attachment });
    if (error) return { ok: false, message: error.message };
    const authoritativeTask = (data as { task?: Task } | null)?.task;
    if (!authoritativeTask) return { ok: false, message: 'The server did not return the updated task.' };
    setTasks((previous) => previous.map((task) => task.id === taskId ? authoritativeTask : task));
    rememberCloudDocuments([{ kind: 'task', document_id: authoritativeTask.id, owner_id: authoritativeTask.creatorId, payload: authoritativeTask }], false);
    return { ok: true };
  };

  /** Upload a small approved file, then append its private path through an
   * atomic database function so an old browser tab cannot overwrite the task. */
  const uploadTaskAttachment = async (taskId: string, file: File) => {
    const target = tasks.find((task) => task.id === taskId);
    if (!target || (target.creatorId !== currentUser.id && !target.assigneeIds.includes(currentUser.id))) {
      return { ok: false, message: 'You are not authorised to attach a file to this task.' };
    }
    const validationMessage = validateTaskAttachment(file);
    if (validationMessage) return { ok: false, message: validationMessage };
    if (!supabase) return { ok: false, message: 'File uploads require the company database connection.' };
    if (!cloudReady) return { ok: false, message: 'Company data is still loading. Please try again in a moment.' };

    const attachmentId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = `${currentUser.id}/${taskId}/${attachmentId}_${safeTaskAttachmentName(file.name)}`;
    const { error: uploadError } = await supabase.storage.from('task-attachments').upload(storagePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });
    if (uploadError) return { ok: false, message: uploadError.message };

    const attachment = {
      id: attachmentId,
      name: file.name,
      fileType: taskAttachmentKind(file.name),
      size: formatTaskAttachmentSize(file.size),
      url: '',
      storagePath,
      uploadedAt: new Date().toISOString(),
    };
    const { data, error } = await supabase.rpc('add_company_task_attachment', {
      task_document_id: taskId,
      attachment_payload: attachment,
    });
    if (error) {
      // Retention policy is deliberately append-only. An unlinked private
      // upload remains recoverable for authorised review instead of being
      // silently erased after a transient database failure.
      const missing = error.code === 'PGRST202' || error.message.includes('add_company_task_attachment');
      return { ok: false, message: missing ? 'Database migration 0023 is required before uploading task files.' : error.message };
    }
    const authoritativeTask = (data as { task?: Task } | null)?.task;
    if (!authoritativeTask) return { ok: false, message: 'The file was uploaded but the task did not return an updated record. Refresh and verify it.' };
    setTasks((previous) => previous.map((task) => task.id === taskId ? authoritativeTask : task));
    rememberCloudDocuments([{ kind: 'task', document_id: authoritativeTask.id, owner_id: authoritativeTask.creatorId, payload: authoritativeTask }], false);
    return { ok: true };
  };

  const getTaskAttachmentUrl = async (attachment: Task['attachments'][number]) => {
    if (!attachment.storagePath) return attachment.url ? { ok: true, url: attachment.url } : { ok: false, message: 'Attachment link is unavailable.' };
    if (!supabase) return { ok: false, message: 'The company database connection is required to open this file.' };
    const { data, error } = await supabase.storage.from('task-attachments').createSignedUrl(attachment.storagePath, 60);
    return error || !data?.signedUrl ? { ok: false, message: error?.message || 'Could not create a secure file link.' } : { ok: true, url: data.signedUrl };
  };

  const logTaskTime = (taskId: string, hours: number) => {
    const target = tasks.find((task) => task.id === taskId);
    if (!target || !Number.isFinite(hours) || hours <= 0 || hours > 24 || !target.assigneeIds.includes(currentUser.id)) return;
    const timestamp = new Date().toISOString();
    setTasks((previous) => previous.map((task) => task.id === taskId ? {
      ...task,
      actualHours: Number((task.actualHours + hours).toFixed(2)),
      activityLogs: [...task.activityLogs, { id: `act_time_${Date.now()}`, userId: currentUser.id, action: `Logged ${hours} working hours`, timestamp }],
    } : task));
  };

  const addTaskComment = async (taskId: string, content: string) => {
    const target = tasks.find((task) => task.id === taskId);
    const text = content.trim();
    if (!target || (target.creatorId !== currentUser.id && !target.assigneeIds.includes(currentUser.id))) return { ok: false, message: 'Not authorised.' };
    if (!text || text.length > 4000) return { ok: false, message: 'Comment must be between 1 and 4000 characters.' };
    const commentId = `comm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    if (supabase) {
      if (!cloudReady) return { ok: false, message: 'Company data is still loading.' };
      const { data, error } = await supabase.rpc('add_task_comment', { task_document_id: taskId, comment_id: commentId, comment_content: text });
      if (error) return { ok: false, message: error.code === 'PGRST202' ? 'Database migration 0021 is required to send comments.' : error.message };
      const saved = data?.task as Task | undefined;
      if (!saved || saved.id !== taskId) return { ok: false, message: 'The server returned an invalid task.' };
      const deliveries = (data.notifications || []) as NotificationItem[];
      rememberCloudDocuments([{ kind: 'task', document_id: saved.id, owner_id: saved.creatorId, payload: saved }, ...deliveries.map((notification) => ({ kind: 'notification' as const, document_id: notification.id, owner_id: notification.userId, payload: notification }))], false);
      setTasks((prev) => prev.map((task) => task.id === taskId ? saved : task));
      deliveries.forEach(dispatchPushNotification);
    } else {
      setTasks((prev) => prev.map((task) => task.id === taskId ? { ...task, comments: [...task.comments, { id: commentId, userId: currentUser.id, content: text, createdAt: new Date().toISOString() }] } : task));
    }
    return { ok: true };
  };

  const reviewTask = async (taskId: string, decision: 'approve' | 'revise', score?: number, notes?: string) => {
    const taskToReview = tasks.find((task) => task.id === taskId);
    if (!taskToReview) return { ok: false, message: 'Task not found.' };
    if (taskToReview.creatorId !== currentUser.id) return { ok: false, message: 'Only the assigned manager can review this task.' };
    const normalizedScore = Math.max(0, Math.min(100, score ?? 100));
    const result = await transitionTask(
      taskId,
      decision === 'approve' ? 'completed' : 'needs_revision',
      notes || (decision === 'revise' ? 'Revision required' : undefined),
      normalizedScore,
    );
    if (!result.ok) return result;
    if (decision === 'approve') {
      setKpiRecords((previous) => previous.map((record) => {
        if (!taskToReview.assigneeIds.includes(record.employeeId) || record.evaluatorId !== currentUser.id) return record;
        const nextWorkScore = Number(((normalizedScore / 100) * 40).toFixed(1));
        const totalScore = Number((record.totalScore - record.workScore.scoreOutOfWeight + nextWorkScore).toFixed(1));
        return { ...record, workScore: { ...record.workScore, scoreOutOfWeight: nextWorkScore, scorePercentage: normalizedScore, managerNotes: notes || `Task review: ${taskToReview.title}` }, totalScore, status: 'published', reviewedBy: currentUser.nameEn, publishedAt: new Date().toISOString() };
      }));
    }
    logAction('TASK_REVIEWED', 'Tasks', `Task ${taskId} review result: ${decision}`);
    return { ok: true };
  };

  // KPI Management
  const updateKPIRecord = async (record: MonthlyKPIRecord) => {
    const target = users.find((user) => user.id === record.employeeId);
    const actorEmail = currentUser?.email?.toLowerCase();
    const ceoMayReviewTarget = actorEmail === 'm.badawy@geoinformatics.com' &&
      ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'].includes(target?.email.toLowerCase() || '');
    const targetEmail = target?.email.toLowerCase() || '';
    const eligibleTarget = target?.status === 'active' && !['m.badawy@geoinformatics.com', 'm.omar@geoinformatics.com', 'dr.ghada@geoinformatics.com', 'platform.admin@geoinformatics.invalid'].includes(targetEmail);
    const canReview = eligibleTarget && (currentUser?.roleId === 'sys_admin' ||
      ['badr.ibrahim@geoinformatics.com', 'amr.soghayar@geoinformatics.com'].includes(actorEmail || '') || ceoMayReviewTarget);
    if (!canReview || record.evaluatorId !== currentUser?.id) return { ok: false, message: 'Not authorised to evaluate this employee.' };
    const result = await persistDocumentNow('kpi', { id: record.id, ownerId: record.employeeId, payload: record });
    if (!result.ok) return result;
    setKpiRecords((prev) => {
      const existingIndex = prev.findIndex((k) => k.id === record.id);
      if (existingIndex === -1) return [...prev, record];
      return prev.map((k) => (k.id === record.id ? record : k));
    });
    logAction('KPI_UPDATED', 'KPI', `KPI updated for employee ${record.employeeId} (Month ${record.month}/${record.year})`);
    return { ok: true };
  };

  // Geofence & Schedules
  const updateGeofenceZone = (zone: GeofenceZone) => {
    if (!isFullAccessUser) return;
    setGeofenceZones((prev) => prev.map((z) => (z.id === zone.id ? zone : z)));
    logAction('GEOFENCE_ZONE_UPDATED', 'Settings', `Updated geofence zone ${zone.nameEn}`);
  };

  const addGeofenceZone = (zoneData: Omit<GeofenceZone, 'id'>) => {
    if (!isFullAccessUser) return;
    const newZone: GeofenceZone = {
      ...zoneData,
      id: `zone_${Date.now()}`,
    };
    setGeofenceZones((prev) => [...prev, newZone]);
    logAction('GEOFENCE_ZONE_ADDED', 'Settings', `Added geofence zone ${zoneData.nameEn}`);
  };

  const deleteGeofenceZone = (zoneId: string) => {
    if (!isFullAccessUser || geofenceZones.filter((item) => item.isActive).length <= 1) return false;
    const zone = geofenceZones.find((item) => item.id === zoneId);
    if (!zone || zone.isPrimary) return false;
    setGeofenceZones((prev) => prev.map((item) => item.id === zoneId ? {
      ...item,
      isActive: false,
    } : item));
    logAction('GEOFENCE_ZONE_ARCHIVED', 'Settings', `Deactivated geofence zone ${zone.nameEn}; the record was retained.`);
    return true;
  };

  const updateWorkSchedule = (schedule: WorkSchedule) => {
    if (!isFullAccessUser) return;
    setWorkSchedules((prev) => prev.map((s) => (s.id === schedule.id ? schedule : s)));
    logAction('SCHEDULE_UPDATED', 'Settings', `Updated work schedule ${schedule.nameEn}`);
  };

  const addWorkSchedule = (scheduleData: Omit<WorkSchedule, 'id'>) => {
    if (!isFullAccessUser) return;
    const schedule: WorkSchedule = { ...scheduleData, id: `sched_${Date.now()}` };
    setWorkSchedules((prev) => [...prev, schedule]);
    logAction('SCHEDULE_ADDED', 'Settings', `Added work schedule ${schedule.nameEn}`);
  };

  const deleteWorkSchedule = (scheduleId: string) => {
    if (!isFullAccessUser || workSchedules.filter((item) => !item.archivedAt).length <= 1) return false;
    const schedule = workSchedules.find((item) => item.id === scheduleId);
    if (!schedule || users.some((user) => user.workScheduleId === scheduleId)) return false;
    setWorkSchedules((prev) => prev.map((item) => item.id === scheduleId ? {
      ...item,
      archivedAt: new Date().toISOString(),
    } : item));
    logAction('SCHEDULE_ARCHIVED', 'Settings', `Archived work schedule ${schedule.nameEn}; the record was retained.`);
    return true;
  };

  const addHoliday = (holidayData: Omit<Holiday, 'id'>) => {
    if (!isFullAccessUser) return;
    const newHol: Holiday = {
      ...holidayData,
      id: `hol_${Date.now()}`,
    };
    setHolidays((prev) => [...prev, newHol]);
    logAction('HOLIDAY_ADDED', 'Settings', `Added company holiday ${holidayData.nameEn}`);
  };

  const updateHoliday = (holiday: Holiday) => {
    if (!isFullAccessUser) return;
    setHolidays((prev) => prev.map((item) => (item.id === holiday.id ? holiday : item)));
    logAction('HOLIDAY_UPDATED', 'Settings', `Updated company holiday ${holiday.nameEn}`);
  };

  const deleteHoliday = (holidayId: string) => {
    if (!isFullAccessUser) return;
    const holiday = holidays.find((item) => item.id === holidayId);
    if (!holiday) return;
    setHolidays((prev) => prev.map((item) => item.id === holidayId ? {
      ...item,
      archivedAt: new Date().toISOString(),
    } : item));
    logAction('HOLIDAY_ARCHIVED', 'Settings', `Archived company holiday ${holiday.nameEn}; the record was retained.`);
  };

  // Notifications
  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id && (n.userId === currentUser.id || n.userId === 'all') ? { ...n, isRead: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => n.userId === currentUser.id || n.userId === 'all' ? { ...n, isRead: true } : n));
  };

  return (
    <DataContext.Provider
      value={{
        attendanceRecords: calculatedAttendanceRecords,
        todayAttendance: calculatedTodayAttendance,
        saveDailyNote,
        checkIn,
        checkOut,
        resolveAttendanceException,
        geofenceZones,
        updateGeofenceZone,
        addGeofenceZone,
        deleteGeofenceZone,
        workSchedules,
        updateWorkSchedule,
        addWorkSchedule,
        deleteWorkSchedule,
        holidays,
        addHoliday,
        updateHoliday,
        deleteHoliday,
        leaveRequests,
        leaveBalances,
        createLeaveRequest,
        handleLeaveApproval,
        cancelLeaveRequest,
        tasks,
        createTask,
        updateTask,
        deleteTask,
        updateTaskStatus,
        toggleSubtask,
        addTaskSubtask,
        addTaskAttachment,
        uploadTaskAttachment,
        getTaskAttachmentUrl,
        logTaskTime,
        addTaskComment,
        reviewTask,
        kpiRecords,
        updateKPIRecord,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        auditLogs,
        logAction,
        refreshCompanyData,
        isSyncing,
        lastSyncedAt,
        saveError,
        exportUnsavedAndReload,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used within DataProvider');
  return context;
};
