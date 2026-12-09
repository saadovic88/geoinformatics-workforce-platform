/**
 * Applies the confidential Auth-side half of Badr's identity update.
 * Requires .env with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, plus a
 * one-time BADR_NEW_PASSWORD environment value. It never prints a password.
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const oldEmail = 'badr.salama@geoinformatics.com';
const newEmail = 'badr.ibrahim@geoinformatics.com';
const password = process.env.BADR_NEW_PASSWORD;
for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!process.env[key]) throw new Error(`Missing ${key}.`);
}
if (!password || password.length < 12) {
  throw new Error('BADR_NEW_PASSWORD must be supplied and contain at least 12 characters.');
}

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { data: profiles, error: profileError } = await admin
  .from('profiles')
  .select('id, email')
  .in('email', [oldEmail, newEmail]);
if (profileError) throw profileError;
if (!profiles?.length) throw new Error('Badr profile was not found. Run migration 0041 first.');
if (profiles.length > 1) throw new Error('Both old and new Badr profiles exist; resolve the duplicate before continuing.');

const profile = profiles[0];
const { error: authError } = await admin.auth.admin.updateUserById(profile.id, {
  email: newEmail,
  email_confirm: true,
  password,
});
if (authError) throw authError;

const { error: updateError } = await admin.from('profiles')
  .update({ email: newEmail })
  .eq('id', profile.id);
if (updateError) throw updateError;

console.log(`Updated Badr's sign-in email and password for ${newEmail}.`);
