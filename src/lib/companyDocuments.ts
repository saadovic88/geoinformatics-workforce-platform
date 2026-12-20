import type { SupabaseClient } from '@supabase/supabase-js';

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
