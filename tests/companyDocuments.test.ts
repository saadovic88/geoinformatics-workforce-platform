import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCompanyDocuments, equalDocumentPayload, writeCompanyDocumentSafely } from '../src/lib/companyDocuments';

function saveClient(write: unknown, confirmed: unknown) {
  let writes = 0;
  const filters: [string, unknown][] = [];
  const query = {
    insert: () => { writes++; return query; }, update: () => { writes++; return query; },
    select: () => query,
    eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
    maybeSingle: async () => confirmed,
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(write).then(resolve),
  };
  return { client: { from: () => query } as unknown as SupabaseClient, filters, writes: () => writes };
}

test('a committed insert with a lost response succeeds on retry without overwriting it', async () => {
  const h = saveClient({ error: { code: '23505', message: 'Duplicate' }, data: null },
    { error: null, data: { owner_id: 'employee', payload: { details: { a: 1, b: 2 }, id: 'audit' } } });
  const result = await writeCompanyDocumentSafely(h.client, 'audit', {
    id: 'audit', ownerId: 'employee', payload: { id: 'audit', details: { b: 2, a: 1 } },
  });
  assert.equal(result.ok, true);
  assert.equal(h.writes(), 1);
  assert.ok(h.filters.some(([key, value]) => key === 'is_archived' && value === false));
});

test('an already-applied update is confirmed after an optimistic comparison misses', async () => {
  const h = saveClient({ data: [], error: null }, { data: { owner_id: 'employee', payload: { isRead: true } }, error: null });
  const result = await writeCompanyDocumentSafely(h.client, 'notification',
    { id: 'notice', ownerId: 'employee', payload: { isRead: true } }, '{"isRead":false}');
  assert.equal(result.ok, true);
  assert.ok(h.filters.some(([key, value]) => key === 'payload' && value === '{"isRead":false}'));
});

test('concurrent edits and changed ownership remain conflicts rather than being overwritten', async () => {
  for (const saved of [{ owner_id: 'employee', payload: { hours: 8 } }, { owner_id: 'other', payload: { hours: 7 } }]) {
    const h = saveClient({ data: [], error: null }, { data: saved, error: null });
    const result = await writeCompanyDocumentSafely(h.client, 'attendance',
      { id: 'day', ownerId: 'employee', payload: { hours: 7 } }, '{"hours":0}');
    assert.equal(result.ok, false);
    assert.equal(h.writes(), 1);
  }
});

test('denied saves remain visible failures and array order remains significant', async () => {
  const h = saveClient({ data: null, error: { code: '42501', message: 'Permission denied' } }, {});
  const result = await writeCompanyDocumentSafely(h.client, 'audit', { id: 'log', ownerId: 'employee', payload: {} });
  assert.equal(result.ok, false);
  assert.equal(result.message, 'Permission denied');
  assert.equal(equalDocumentPayload({ approvals: [1, 2] }, { approvals: [2, 1] }), false);
});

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
