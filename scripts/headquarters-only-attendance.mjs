import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ path: '.env', quiet: true });
const client = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const readZones = async () => {
  const { data, error } = await client.from('company_data_documents').select('*').eq('kind', 'zone');
  if (error) throw new Error(error.message);
  return data;
};
const before = await readZones();
const active = before.filter(row => !row.is_archived && row.payload.isActive);
const headquarters = active.filter(row => row.payload.isPrimary);
if (headquarters.length !== 1) throw new Error('Expected exactly one active headquarters; no updates made.');
const directory = path.join(process.env.LOCALAPPDATA || os.homedir(), 'Geoinformatics', 'headquarters-only', new Date().toISOString().replaceAll(':', '-'));
await fs.mkdir(directory, { recursive: true });
await fs.writeFile(path.join(directory, 'zones-before.json'), JSON.stringify(before, null, 2), { flag: 'wx' });
const targets = active.filter(row => !row.payload.isPrimary);
for (const row of targets) {
  // Compare the original JSON to avoid overwriting a concurrent administrator edit.
  const { data, error } = await client.from('company_data_documents')
    .update({ payload: { ...row.payload, isActive: false } })
    .eq('id', row.id).eq('kind', 'zone').eq('is_archived', false)
    .eq('payload', JSON.stringify(row.payload)).select('id');
  if (error || data?.length !== 1) throw new Error(error?.message || `Concurrent edit at ${row.document_id}; review the saved snapshot.`);
}
const after = await readZones();
await fs.writeFile(path.join(directory, 'zones-after.json'), JSON.stringify(after, null, 2), { flag: 'wx' });
if (after.filter(row => !row.is_archived && row.payload.isActive).length !== 1) throw new Error('Active zone verification failed.');
for (const row of before) {
  const current = after.find(item => item.id === row.id);
  const expected = targets.some(item => item.id === row.id) ? { ...row.payload, isActive: false } : row.payload;
  if (!current || JSON.stringify(current.payload) !== JSON.stringify(expected) || current.is_archived !== row.is_archived) throw new Error('Zone preservation verification failed.');
}
console.log(JSON.stringify({ deactivated: targets.length, activeHeadquarters: headquarters[0].document_id, radiusMeters: headquarters[0].payload.radiusMeters, snapshot: directory }));
