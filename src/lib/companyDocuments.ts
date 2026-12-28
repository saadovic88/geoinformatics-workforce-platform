import type { SupabaseClient } from '@supabase/supabase-js';

/** Only the latest read may publish, and only if it never overlapped a save. */
export function createCompanySyncGuard() {
  let revision = 0;
  let writing = 0;
  return {
    get saving() { return writing > 0; },
    invalidate() { revision++; },
    beginRead() {
      const ticket = ++revision;
      return () => writing === 0 && ticket === revision;
    },
    beginWrite() {
      writing++;
      revision++;
      return () => { writing--; revision++; };
    },
  };
}

export function equalDocumentPayload(first: unknown, second: unknown) {
  const canonical = (value: unknown) => JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  return canonical(first) === canonical(second);
}

export async function writeCompanyDocumentSafely(client: SupabaseClient, kind: string,
  document: { id: string; ownerId: string | null; payload: unknown }, expected?: string) {
  const row = { kind, document_id: document.id, owner_id: document.ownerId, payload: document.payload };
  // An unchanged payload doesn't guarantee the row is still active or belongs
  // to the same employee. A normal edit must never transfer ownership.
  const query = client.from('company_data_documents');
  const update = expected === undefined ? null : query.update({ payload: document.payload })
    .eq('kind', kind).eq('document_id', document.id).eq('is_archived', false).eq('payload', expected);
  const result = update
    ? await (document.ownerId === null ? update.is('owner_id', null) : update.eq('owner_id', document.ownerId)).select('document_id')
    : await query.insert(row).select('document_id');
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
  let expectedTotal: number | undefined;
  for (;;) {
    // Count only the first page. Later queries exclude the IDs already seen,
    // so their count would describe the remaining rows, not the whole result.
    let query = client.from('company_data_documents')
      .select('id, kind, document_id, owner_id, payload', cursor ? undefined : { count: 'exact' })
      .eq('is_archived', false)
      .order('id', { ascending: true }).limit(pageSize);
    if (cursor) query = query.gt('id', cursor);
    const { data, error, count } = await query;
    if (error) return { data: null, error };
    if (!Array.isArray(data)) return { data: null, error: { message: 'No response received while loading company records.' } };
    if (!cursor && count != null) expectedTotal = count;
    if (expectedTotal !== undefined) {
      if (!Number.isSafeInteger(expectedTotal) || records.length + data.length > expectedTotal) {
        return { data: null, error: { message: 'Company record count changed during loading. Please retry syncing.' } };
      }
      // UUID ordering is stable. Repeated rows must not satisfy the total.
      if (data.some((row, index) => !row?.id || row.id <= (index ? data[index - 1].id : cursor ?? ''))) {
        return { data: null, error: { message: 'Could not load the next page of company records.' } };
      }
    }
    records.push(...data);
    // A lower server-side row cap can produce short, non-final pages.
    if (expectedTotal === undefined ? data.length < pageSize : records.length === expectedTotal) {
      return { data: records, error: null };
    }
    const nextCursor = data[data.length - 1]?.id;
    if (!nextCursor || (cursor && nextCursor <= cursor)) {
      return { data: null, error: { message: 'Could not load the next page of company records.' } };
    }
    cursor = nextCursor;
  }
}
