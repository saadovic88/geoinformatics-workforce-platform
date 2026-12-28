import { requireSupabase } from './supabase';
import { isStaffCandidate } from '../utils/employeeEligibility';

export type PMStatus = 'planned' | 'active' | 'on_hold' | 'completed';
export type PMPriority = 'low' | 'medium' | 'high' | 'urgent';
export interface PMProject {
  id: string; title: string; description: string; status: PMStatus;
  start_date: string | null; end_date: string | null; created_by: string;
  owner_id: string | null; priority: PMPriority | null; progress_percent: number | null;
  client_name: string | null; project_reference: string | null;
  next_steps: string | null; risks: string | null;
  created_at: string; updated_at: string;
  archived_at: string | null; archived_by: string | null;
}
export interface PMUpdate { id: string; project_id: string; author_id: string; body: string; created_at: string }
export interface PMAttachment { id: string; project_id: string; uploaded_by: string; file_name: string; storage_path: string; size_bytes: number; created_at: string }
export interface PMMember { id: string; name_en: string; name_ar: string }
export type PMProjectInput = Pick<PMProject, 'title' | 'description' | 'status' | 'start_date' | 'end_date'> &
  Partial<Pick<PMProject, 'owner_id' | 'priority' | 'progress_percent' | 'client_name' | 'project_reference' | 'next_steps' | 'risks'>>;

export async function listPMMembers(): Promise<PMMember[]> {
  const { data, error } = await requireSupabase().rpc('list_pm_room_members');
  if (error) throw error;
  return ((data ?? []) as PMMember[]).filter(isStaffCandidate);
}

export async function listPMProjects(): Promise<PMProject[]> {
  const { data, error } = await requireSupabase().from('pm_projects').select('*').order('updated_at', { ascending: false });
  if (error) throw error;
  return data as PMProject[];
}
export async function createPMProject(input: PMProjectInput): Promise<PMProject> {
  const { data, error } = await requireSupabase().from('pm_projects').insert(input).select().single();
  if (error) throw error;
  return data as PMProject;
}
export async function updatePMProject(id: string, input: Partial<PMProjectInput>, expectedUpdatedAt?: string): Promise<PMProject> {
  let query = requireSupabase().from('pm_projects').update(input).eq('id', id);
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt);
  const { data, error } = await query.select().maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('تغيّر المشروع بواسطة عضو آخر. حدّث الصفحة وراجع التغييرات قبل المحاولة مرة أخرى.');
  return data as PMProject;
}
export async function setPMProjectArchived(project: PMProject, archived: boolean): Promise<PMProject> {
  const { data, error } = await requireSupabase().rpc('set_pm_project_archived', {
    project_id: project.id, archive_project: archived, expected_updated_at: project.updated_at,
  }).single();
  if (error) throw error;
  if (!data) throw new Error('Project not found. Refresh and try again.');
  return data as PMProject;
}
export async function listPMUpdates(projectId: string): Promise<PMUpdate[]> {
  const { data, error } = await requireSupabase().from('pm_project_updates').select('*').eq('project_id', projectId).order('created_at', { ascending: false });
  if (error) throw error;
  return data as PMUpdate[];
}
export async function createPMUpdate(projectId: string, body: string): Promise<PMUpdate> {
  const { data, error } = await requireSupabase().from('pm_project_updates').insert({ project_id: projectId, body: body.trim() }).select().single();
  if (error) throw error;
  return data as PMUpdate;
}
export async function listPMAttachments(projectId: string): Promise<PMAttachment[]> {
  const { data, error } = await requireSupabase().from('pm_project_attachments').select('*').eq('project_id', projectId).order('created_at', { ascending: false });
  if (error) throw error;
  return data as PMAttachment[];
}
export async function uploadPMAttachment(projectId: string, file: File): Promise<PMAttachment> {
  if (!file.size || file.size > 25 * 1024 * 1024) throw new Error('File must be between 1 byte and 25 MB.');
  if (file.name.length > 255) throw new Error('File name must be 255 characters or fewer.');
  const client = requireSupabase();
  const filePath = `${projectId}/${crypto.randomUUID()}`;
  const uploaded = await client.storage.from('pm-project-files').upload(filePath, file, { upsert: false });
  if (uploaded.error) throw uploaded.error;
  const { data, error } = await client.from('pm_project_attachments').insert({
    project_id: projectId, file_name: file.name, storage_path: filePath, size_bytes: file.size,
  }).select().single();
  if (error) throw new Error(`The file was uploaded but could not be linked to this project: ${error.message}`);
  return data as PMAttachment;
}
export async function getPMAttachmentUrl(path: string, filename?: string): Promise<string> {
  const { data, error } = await requireSupabase().storage.from('pm-project-files').createSignedUrl(path, 60, { download: filename || true });
  if (error) throw error;
  return data.signedUrl;
}
