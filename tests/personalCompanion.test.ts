import test from 'node:test';
import assert from 'node:assert/strict';
import { companionKey, readCompanionSettings, shouldCheckIn, cairoCompanionClock } from '../src/utils/personalCompanion';
const midday = new Date('2026-12-21T10:30:00Z');
const context = { now: midday, visible: true, quiet: false, exempt: false, checkedIn: true, checkedOut: false, onLeave: false, lastDay: null };
test('midday check-in follows Cairo time and is once per day', () => {
 assert.equal(cairoCompanionClock(midday).hour, 12);
 assert.equal(shouldCheckIn(context), true);
 assert.equal(shouldCheckIn({...context, lastDay: '2026-12-21'}), false);
 assert.equal(shouldCheckIn({...context, now:new Date('2026-12-21T14:00:00Z')}), false);
});
test('check-ins respect focus, attendance, quiet, leave and technical account', () => {
 for (const patch of [{visible:false},{quiet:true},{exempt:true},{checkedIn:false},{checkedOut:true},{onLeave:true}]) assert.equal(shouldCheckIn({...context,...patch}),false);
});
test('settings safely recover and never accept unknown values', () => {
 assert.deepEqual(readCompanionSettings('invalid'), {tone:'friendly',outfit:'office',quiet:false});
 assert.deepEqual(readCompanionSettings('null'), {tone:'friendly',outfit:'office',quiet:false});
 assert.deepEqual(readCompanionSettings('{"tone":"professional","outfit":"casual","quiet":true}'), {tone:'professional',outfit:'casual',quiet:true});
 assert.notEqual(companionKey('employee-a','settings'),companionKey('employee-b','settings'));
});

test('Cairo day changes independently of UTC and draft keys stay attached to original day', () => {
 const before = cairoCompanionClock(new Date('2026-12-21T21:59:00Z')).date;
 const after = cairoCompanionClock(new Date('2026-12-21T22:01:00Z')).date;
 assert.equal(before,'2026-12-21'); assert.equal(after,'2026-12-22');
 const pinnedDraftKey = companionKey('employee-a',`draft:${before}`);
 assert.notEqual(pinnedDraftKey,companionKey('employee-a',`draft:${after}`));
});
