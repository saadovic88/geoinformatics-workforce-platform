import type { NotificationItem } from '../types';
import { equalDocumentPayload } from './companyDocuments';

/** A rapid undo must also be queued when the previous edit is still in flight.
 * Finishing an older batch must not detach a newer one on the same document. */
export function createPendingChanges() {
  const pending = new Map<string, symbol>();
  return {
    plan<T extends { id: string; payload: unknown }>(kind: string, documents: T[], saved?: Map<string, string>) {
      const key = (doc: T) => kind + ':' + doc.id;
      const changed = documents.filter(doc => pending.has(key(doc)) || saved?.get(doc.id) !== JSON.stringify(doc.payload));
      const batch = Symbol();
      for (const doc of changed) pending.set(key(doc), batch);
      return {
        changed,
        finish() {
          for (const doc of changed) if (pending.get(key(doc)) === batch) pending.delete(key(doc));
        },
      };
    },
  };
}

// An insert-only notification RPC can commit even if its response gets lost.
// Only an authorized copy of this exact message proves delivery. The
// recipient may already have marked it as read.
export function notificationDelivered(item: NotificationItem, documents: ReadonlyArray<{
  kind: string; document_id: string; owner_id: string | null; payload: unknown;
}>) {
  const owner = item.userId === 'all' ? null : item.userId;
  return documents.some(row => {
    if (row.kind !== 'notification' || row.document_id !== item.id || row.owner_id !== owner) return false;
    const delivered = row.payload as NotificationItem | null;
    return !!delivered && typeof delivered.isRead === 'boolean'
      && equalDocumentPayload(delivered, { ...item, isRead: delivered.isRead });
  });
}
