import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutNoteFields } from '../src/utils/checkoutNote.ts';

test('checkout notes are optional and skipping or whitespace preserves an existing note', () => {
  const saved = { employeeNote: 'Existing daily note', checkInTime: '09:00:00' };
  for (const note of [undefined, '', '   ']) {
    assert.equal({ ...saved, ...checkoutNoteFields(note) }.employeeNote, saved.employeeNote);
  }
});
test('checkout includes a trimmed note in the same saved attendance object', () => {
  const record = { checkInTime: '09:00:00', ...checkoutNoteFields('  ملاحظة التقفيل  '), checkOutTime: '17:00:00' };
  assert.equal(record.employeeNote, 'ملاحظة التقفيل');
  assert.equal(record.checkOutTime, '17:00:00');
  assert.throws(() => checkoutNoteFields('a'.repeat(2001)));
  assert.equal(checkoutNoteFields('a'.repeat(2000)).employeeNote?.length, 2000);
});
