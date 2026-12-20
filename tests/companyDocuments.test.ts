import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCompanyDocuments } from '../src/lib/companyDocuments';

function clientWithPages(failSecond = false) {
  const ranges: string[] = [];
  let cursor = '';
  const row = { id: 'last', kind: 'task', document_id: 'a', owner_id: null, payload: {} };
  const query = {
    select: () => query, eq: () => query, order: () => query,
    gt: (_key: string, value: string) => { cursor = value; return query; },
    limit: () => query,
    then: (resolve: (value: unknown) => unknown) => {
      ranges.push(cursor);
      return Promise.resolve(cursor && failSecond ? { data: null, error: { message: 'Connection lost' } } : { data: cursor ? [row] : Array.from({ length: 500 }, () => row), error: null }).then(resolve);
    },
  };
  return { client: { from: () => query } as unknown as SupabaseClient, ranges };
}

test('company snapshot loads every page instead of truncating records', async () => {
  const { client, ranges } = clientWithPages();
  const result = await readCompanyDocuments(client);
  assert.equal(result.data?.length, 501);
  assert.deepEqual(ranges, ['', 'last']);
});

test('a failed page never returns an incomplete company snapshot', async () => {
  const { client } = clientWithPages(true);
  const result = await readCompanyDocuments(client);
  assert.equal(result.data, null);
  assert.equal(result.error?.message, 'Connection lost');
});
