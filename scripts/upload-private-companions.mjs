import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ path: '.env', quiet: true });
const directory = process.argv[2];
if (!directory) throw new Error('Provide the private directory containing GEO-XXX.png sprite sheets.');
const client = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: bucket, error: bucketError } = await client.storage.getBucket('avatars');
if (bucketError || !bucket || bucket.public) throw new Error('A private avatars bucket is required.');
const { data: profiles, error } = await client.from('profiles').select('id,employee_code,role_id').eq('status', 'active');
if (error) throw new Error(error.message);
const files = (await fs.readdir(directory)).filter(file => /^GEO-\d{3}\.png$/.test(file));
if (!files.length) throw new Error('No sprite sheets were found.');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const prepared = [];
// Validate every input before any upload. Never change a profile photo or replace an object.
for (const file of files) {
  const code = file.slice(0, -4);
  const profile = profiles.find(item => item.employee_code === code && item.role_id !== 'sys_admin');
  if (!profile) throw new Error(`No active employee for ${code}.`);
  const bytes = await fs.readFile(path.join(directory, file));
  if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`Invalid PNG: ${code}.`);
  if (bucket.file_size_limit && bytes.length > bucket.file_size_limit) throw new Error(`Sprite exceeds the private bucket size limit: ${code}.`);
  prepared.push({ code, bytes, object: `${profile.id}/companion-v1.png`, hash: digest(bytes) });
}
const receipts = [];
for (const item of prepared) {
  const existing = await client.storage.from('avatars').download(item.object);
  if (existing.data) {
    if (digest(Buffer.from(await existing.data.arrayBuffer())) !== item.hash) throw new Error(`Different sprite already exists for ${item.code}; refusing to overwrite it.`);
  } else {
    // upsert:false also protects against a concurrent upload after the existence check.
    const uploaded = await client.storage.from('avatars').upload(item.object, item.bytes, { contentType: 'image/png', upsert: false, cacheControl: '3600' });
    if (uploaded.error) throw new Error(`Upload failed for ${item.code}: ${uploaded.error.message}`);
  }
  const check = await client.storage.from('avatars').download(item.object);
  if (!check.data || digest(Buffer.from(await check.data.arrayBuffer())) !== item.hash) throw new Error(`Stored sprite verification failed: ${item.code}.`);
  receipts.push({ code: item.code, sha256: item.hash, verifiedAt: new Date().toISOString() });
  console.log(`${item.code}: private sprite verified`);
}
await fs.writeFile(path.join(directory, 'upload-receipts.json'), JSON.stringify(receipts, null, 2));
console.log(`Verified ${receipts.length} private companions. No existing records or photos were deleted or replaced.`);
