import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createCompanySyncGuard, readCompanyDocuments, writeCompanyDocumentSafely } from '../src/lib/companyDocuments';

test('an older poll cannot overwrite a newer company snapshot or a confirmed RPC decision', () => {
  const sync = createCompanySyncGuard();
  const poll = sync.beginRead();
  const foreground = sync.beginRead();
  assert.equal(foreground(), true);
  assert.equal(poll(), false);
  sync.invalidate();
  assert.equal(foreground(), false);
  assert.equal(sync.beginRead()(), true);
});

test('reads overlapping direct and background writes stay invalid even after both finish', () => {
  const sync = createCompanySyncGuard();
  const before = sync.beginRead();
  const finishDirect = sync.beginWrite();
  const finishBackground = sync.beginWrite();
  assert.equal(before(), false);
  finishDirect();
  assert.equal(sync.saving, true);
  const during = sync.beginRead();
  assert.equal(during(), false);
  finishBackground();
  assert.equal(sync.saving, false);
  assert.equal(during(), false);
  assert.equal(sync.beginRead()(), true);
});

test('edits require the same active owner at write time, including unowned settings', async () => {
  for (const ownerId of ['employee', null]) {
    const conditions: Record<string, unknown> = {};
    const payload = { id: 'day', hours: 8 };
    const query = {
      update: (changes: unknown) => {
        assert.deepEqual(changes, { payload });
        return query;
      },
      eq: (key: string, value: unknown) => { conditions[key] = value; return query; },
      is: (key: string, value: unknown) => { conditions[key + ' IS'] = value; return query; },
      select: async () => ({ data: [{ document_id: payload.id }], error: null }),
    };
    const client = { from: () => query } as unknown as SupabaseClient;
    const kind = ownerId ? 'attendance' : 'schedule';
    const old = '{"hours":0}';
    const result = await writeCompanyDocumentSafely(client, kind, { id: payload.id, ownerId, payload }, old);
    assert.equal(result.ok, true);
    assert.deepEqual(conditions, {
      kind, document_id: payload.id, payload: old, is_archived: false,
      [ownerId ? 'owner_id' : 'owner_id IS']: ownerId,
    });
  }
});

test('a stalled pagination cursor fails the refresh instead of looping or publishing a partial result', async () => {
  let requests = 0;
  const query = {
    select: () => query, eq: () => query, order: () => query, gt: () => query, limit: () => query,
    then: (resolve: (result: unknown) => unknown) => {
      assert.ok(++requests <= 2);
      return Promise.resolve({ data: Array.from({ length: 500 }, (_, id) => ({ id: String(id) })), error: null }).then(resolve);
    },
  };
  const result = await readCompanyDocuments({ from: () => query } as unknown as SupabaseClient);
  assert.equal(result.data, null);
  assert.match(result.error?.message ?? '', /next page/);
  assert.equal(requests, 2);
});

function cappedClient(count: number | null, pages: string[][]) {
  const cursors: string[] = [];
  let requests = 0;
  const query = {
    select: (_columns: string, options?: { count: string }) => {
      assert.equal(options?.count, requests++ ? undefined : 'exact');
      return query;
    },
    eq: () => query, order: () => query, limit: () => query,
    gt: (key: string, value: string) => { assert.equal(key, 'id'); cursors.push(value); return query; },
    then: (resolve: (result: unknown) => unknown) => {
      const page = pages[cursors.length];
      assert.ok(page, 'unexpected extra request');
      return Promise.resolve({
        data: page.map(id => ({ id, document_id: id, kind: 'task', payload: {}, owner_id: null })),
        error: null, count: cursors.length ? null : count,
      }).then(resolve);
    },
  };
  return { client: { from: () => query } as unknown as SupabaseClient, cursors };
}

test('the initial exact count keeps pagination going past a short server-capped page', async () => {
  const { client, cursors } = cappedClient(5, [['a', 'b'], ['c', 'd'], ['e']]);
  const result = await readCompanyDocuments(client);
  assert.deepEqual(cursors, ['b', 'd']);
  assert.deepEqual(result.data?.map(row => row.document_id), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(result.error, null);
});

test('an empty, overlapping, or inconsistent continuation never publishes a partial snapshot', async () => {
  for (const continuation of [[], ['b', 'c'], ['c', 'c'], ['c', 'd', 'e']]) {
    const { client } = cappedClient(4, [['a', 'b'], continuation]);
    const result = await readCompanyDocuments(client);
    assert.equal(result.data, null);
    assert.ok(result.error);
  }
});

test('empty results and servers without a count keep the short-page fallback', async () => {
  const empty = await readCompanyDocuments(cappedClient(0, [[]]).client);
  assert.deepEqual(empty, { data: [], error: null });
  const uncounted = await readCompanyDocuments(cappedClient(null, [['a']]).client);
  assert.equal(uncounted.data?.length, 1);
});
