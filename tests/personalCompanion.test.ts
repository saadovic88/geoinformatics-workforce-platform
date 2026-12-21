import test from 'node:test';
import assert from 'node:assert/strict';
import { companionKey, companionFrame, companionPoses, readCompanionSettings, shouldCheckIn, cairoCompanionClock } from '../src/utils/personalCompanion';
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
 assert.deepEqual(readCompanionSettings('invalid'), {tone:'friendly',outfit:'office',quiet:false,pose:'automatic'});
 assert.deepEqual(readCompanionSettings('null'), {tone:'friendly',outfit:'office',quiet:false,pose:'automatic'});
 assert.deepEqual(readCompanionSettings('{"tone":"professional","outfit":"casual","quiet":true}'), {tone:'professional',outfit:'casual',quiet:true,pose:'automatic'});
 assert.notEqual(companionKey('employee-a','settings'),companionKey('employee-b','settings'));
});

test('Cairo day changes independently of UTC and draft keys stay attached to original day', () => {
 const before = cairoCompanionClock(new Date('2026-12-21T21:59:00Z')).date;
 const after = cairoCompanionClock(new Date('2026-12-21T22:01:00Z')).date;
 assert.equal(before,'2026-12-21'); assert.equal(after,'2026-12-22');
 const pinnedDraftKey = companionKey('employee-a',`draft:${before}`);
 assert.notEqual(pinnedDraftKey,companionKey('employee-a',`draft:${after}`));
});

test('every selectable pose stays in the safe frame whitelist with no jumping', () => {
 const allowed = [0,1,3,4,6,7,8];
 for (const outfit of ['office','casual'] as const) for (const pose of companionPoses) for (const wave of [false,true]) assert.ok(allowed.includes(companionFrame(outfit,pose,wave)));
 assert.equal(companionFrame('office','standing',true),0);
 assert.equal(companionFrame('casual','wave',false),4);
 assert.equal(companionFrame('office','working'),6);
 assert.equal(companionFrame('casual','coffee'),7);
 assert.equal(companionFrame('office','phone'),8);
 for (const pose of ['jump','celebrate',2,5,null]) assert.equal(readCompanionSettings(JSON.stringify({pose})).pose,'automatic');
});

test('manual pose preferences survive serialization while keeping clothing and quiet settings', () => {
 for (const pose of companionPoses) {
  const saved = readCompanionSettings(JSON.stringify({pose,outfit:'casual',quiet:true,tone:'professional'}));
  assert.equal(saved.pose,pose); assert.equal(saved.outfit,'casual'); assert.equal(saved.quiet,true);
 }
});
