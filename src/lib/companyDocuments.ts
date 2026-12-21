import type { SupabaseClient } from '@supabase/supabase-js';

export function equalDocumentPayload(first: unknown, second: unknown) {
  const canonical = (value: unknown) => JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  return canonical(first) === canonical(second);
}

export async function writeCompanyDocumentSafely(client: SupabaseClient, kind: string,
  document: { id: string; ownerId: string | null; payload: unknown }, expected?: string) {
  const row = { kind, document_id: document.id, owner_id: document.ownerId, payload: document.payload };
  const result = expected === undefined
    ? await client.from('company_data_documents').insert(row).select('document_id')
    : await client.from('company_data_documents').update({ owner_id: document.ownerId, payload: document.payload })
        .eq('kind', kind).eq('document_id', document.id).eq('payload', expected).select('document_id');
  if (!result.error && result.data?.length) return { ok: true };
  // A lost response or a second queued save may have already committed exactly
  // this version. Confirm the saved row instead of overwriting it or failing
  // forever on a duplicate key. A genuinely different version remains a conflict.
  if (result.error?.code === '23505' || (!result.error && !result.data?.length)) {
    const confirmed = await client.from('company_data_documents').select('owner_id,payload')
      .eq('kind', kind).eq('document_id', document.id).eq('is_archived', false).maybeSingle();
    if (!confirmed.error && confirmed.data?.owner_id === document.ownerId
      && equalDocumentPayload(confirmed.data.payload, document.payload)) return { ok: true };
  }
  return { ok: false, message: result.error?.message || 'This record changed elsewhere. Your older version was not saved.' };
}

/** Read every visible active record; a failed page must never become a partial snapshot. */
export async function readCompanyDocuments(client: SupabaseClient) {
  const records: Array<{ kind: string; document_id: string; owner_id: string | null; payload: unknown }> = [];
  const pageSize = 500;
  let cursor: string | undefined;
  for (;;) {
    let query = client.from('company_data_documents')
      .select('id, kind, document_id, owner_id, payload').eq('is_archived', false)
      .order('id', { ascending: true }).limit(pageSize);
    if (cursor) query = query.gt('id', cursor);
    const { data, error } = await query;
    if (error) return { data: null, error };
    if (!data) return { data: null, error: { message: 'No response received while loading company records.' } };
    records.push(...data);
    if (data.length < pageSize) return { data: records, error: null };
    cursor = data[data.length - 1].id;
  }
}
