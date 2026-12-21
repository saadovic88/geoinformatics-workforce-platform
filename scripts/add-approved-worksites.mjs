import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ path: '.env', quiet: true });
const sites = JSON.parse(await fs.readFile(new URL('../src/data/additionalWorksites.json', import.meta.url), 'utf8'));
if (sites.length !== 5 || new Set(sites.map(site => site.id)).size !== 5) throw new Error('Expected five unique approved workplaces.');
for (const site of sites) {
  if (!Number.isFinite(site.latitude) || !Number.isFinite(site.longitude) || site.latitude < 20 || site.latitude > 33 || site.longitude < 24 || site.longitude > 37
    || site.radiusMeters !== 500 || site.isPrimary || !site.isActive || !site.nameAr || !site.nameEn) throw new Error(`Invalid approved site: ${site.id}`);
}
const client = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const readZones = async () => {
  const { data, error } = await client.from('company_data_documents').select('*').eq('kind', 'zone');
  if (error) throw new Error(error.message);
  return data;
};
const before = await readZones();
const backupDirectory = path.join(process.env.LOCALAPPDATA || os.homedir(), 'Geoinformatics', 'worksite-additions', new Date().toISOString().replaceAll(':', '-'));
await fs.mkdir(backupDirectory, { recursive: true });
await fs.writeFile(path.join(backupDirectory, 'zones-before.json'), JSON.stringify(before, null, 2), { flag: 'wx' });
const normalize = value => String(value || '').trim().toLowerCase();
const additions = sites.filter(site => !before.some(row => row.document_id === site.id
  || normalize(row.payload.nameEn) === normalize(site.nameEn) || normalize(row.payload.nameAr) === normalize(site.nameAr)));
if (additions.length) {
  // One atomic INSERT: no upsert, update, delete, or overwrite of an existing location.
  const { error } = await client.from('company_data_documents').insert(additions.map(site => ({ kind: 'zone', document_id: site.id, owner_id: null, payload: site })));
  if (error) throw new Error(error.message);
}
const after = await readZones();
for (const old of before) {
  const current = after.find(row => row.id === old.id);
  if (!current || JSON.stringify(current.payload) !== JSON.stringify(old.payload) || current.is_archived !== old.is_archived) throw new Error('An existing zone changed during verification; review the saved snapshot.');
}
for (const site of sites) {
  const matches = after.filter(row => row.document_id === site.id || normalize(row.payload.nameEn) === normalize(site.nameEn) || normalize(row.payload.nameAr) === normalize(site.nameAr));
  if (matches.length !== 1) throw new Error(`Missing or duplicate workplace: ${site.id}`);
  const row = matches[0];
  if (row.is_archived || !row.payload.isActive || row.payload.isPrimary || row.payload.radiusMeters !== 500
    || row.payload.latitude !== site.latitude || row.payload.longitude !== site.longitude) throw new Error(`Existing workplace needs explicit review, not an automatic overwrite: ${site.id}`);
}
await fs.writeFile(path.join(backupDirectory, 'zones-after.json'), JSON.stringify(after, null, 2), { flag: 'wx' });
console.log(`Verified all five workplaces at 500m. Added ${additions.length}; existing ${before.length} zones unchanged. Snapshot: ${backupDirectory}`);
