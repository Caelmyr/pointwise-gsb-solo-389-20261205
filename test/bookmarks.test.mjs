import assert from 'node:assert/strict';
import test from 'node:test';
import {crossing} from '../src/map.mjs';
import {seal} from '../src/record.mjs';
import {advance,replay,undo} from '../src/replay.mjs';
import {saveShelf,restoreShelf,SHELF_STORAGE} from '../src/store.mjs';
import {
  COMPARISON_SEQUENCE, KEY_LABEL, createBookmark, teachingScenario,
  practiceLedger, originLedger, replayPractice, rewindPractice,
  adoptPractice, sameRecording, recordingSignature, historyFrames, plateMoveText,
} from '../src/bookmarks.mjs';

const memory = (initial) => {
  const state = new Map();
  if (initial) state.set(SHELF_STORAGE, JSON.stringify(initial));
  return {setItem:(k,v)=>state.set(k,v), getItem:k=>state.get(k)};
};

const scenario = () => teachingScenario(crossing, 1000);

test('teaching scenario stages exactly E E E W and the two named bookmarks', () => {
  const s = scenario();
  assert.deepEqual(s.record.commands, ['E','E','E','W']);
  assert.equal(s.bookmarks.length, 2);
  assert.deepEqual(s.bookmarks.map(b=>b.label), ['第一次同踩','返回同踩']);
  const [a,b] = s.bookmarks;
  assert.equal(a.beat, 2);
  assert.deepEqual(a.prefix, ['E','E']);
  assert.equal(b.beat, 4);
  assert.deepEqual(b.prefix, ['E','E','WAIT','E']);
  // The two bookmark pictures are identical: same actors, plates, open gate.
  assert.deepEqual(a.frame.live, b.frame.live);
  assert.deepEqual(a.frame.echo, b.frame.echo);
  assert.equal(a.frame.open, true);
  assert.equal(b.frame.open, true);
  assert.equal(a.frame.live[0], crossing.plates.live[0]);
  assert.equal(a.frame.echo[0], crossing.plates.echo[0]);
  // But they sit at different original beats, so echo playback differs next.
  assert.equal(a.frame.turn, 2);
  assert.equal(b.frame.turn, 4);
  assert.equal(s.formalRun.frame.turn, 4);
  assert.equal(b.frame.blocked, true); // the return bookmark was reached by a door collision
  assert.equal(a.frame.blocked, false);
});

test('bookmark A practice: same string yields collision step 2, entry step 3, win step 5', () => {
  const [a] = scenario().bookmarks;
  const ledger = practiceLedger(crossing, a, COMPARISON_SEQUENCE);
  assert.deepEqual(ledger.rows.map(r=>r.step), [1,2,3,4,5]);
  assert.deepEqual(ledger.rows.map(r=>r.originalBeat), [3,4,5,6,7]);
  assert.deepEqual(ledger.rows.map(r=>r.key), ['WAIT','E','E','E','E']);

  const [p1,p2,p3,p4,p5] = ledger.rows;
  // Step 1 (orig 3): WAIT, echo plays recorded beat index 2 = E and leaves its plate.
  assert.equal(p1.key, 'WAIT');
  assert.equal(p1.echoLeave, true);
  assert.equal(p1.liveLeave, false);
  assert.deepEqual(p1.echo, [4,1]);
  assert.equal(p1.open, false);
  assert.equal(p1.blocked, false);

  // Step 2 (orig 4): E into the closed door -> collision, still a counted step.
  assert.equal(p2.collision, 'door');
  assert.equal(p2.blocked, true);
  assert.deepEqual(p2.live, [3,2]);
  assert.equal(p2.echoArrive, true); // recorded W brings echo back to its plate
  assert.deepEqual(p2.echo, [3,1]);
  assert.equal(p2.open, true);

  // Step 3 (orig 5): door open, live leaves plate and truly enters the door cell.
  assert.equal(p3.enteredDoor, true);
  assert.equal(p3.liveLeave, true);
  assert.deepEqual(p3.live, [4,2]);
  assert.equal(p3.open, false); // plates no longer both covered after entry

  // Steps 4-5 walk the corridor to the exit.
  assert.deepEqual(p4.live, [5,2]);
  assert.deepEqual(p5.live, [6,2]);
  assert.equal(p5.won, true);

  const sum = ledger.summary;
  assert.deepEqual(sum.doorCollision, {step:2, originalBeat:4});
  assert.deepEqual(sum.entry, {step:3, originalBeat:5});
  assert.deepEqual(sum.win, {step:5, originalBeat:7});
  assert.equal(sum.won, true);
  const departSteps = sum.departures.map(d=>d.step);
  assert.deepEqual(departSteps, [1,2,3]); // echo leaves, echo returns, live leaves
});

test('bookmark B practice: no in-practice collision, entry step 2, win step 4', () => {
  const [,b] = scenario().bookmarks;
  // B reaches the exit on the 4th key of the shared string (WAIT + three E);
  // the fifth comparison key would be a beat after the win and is not walked.
  const bKeys = COMPARISON_SEQUENCE.slice(0,4);
  const ledger = practiceLedger(crossing, b, bKeys);
  assert.deepEqual(ledger.rows.map(r=>r.originalBeat), [5,6,7,8]);
  const [p1,p2,p3,p4] = ledger.rows;
  // Recorded script is exhausted at beat 4; echo holds its plate through WAIT.
  assert.equal(p1.key, 'WAIT');
  assert.deepEqual(p1.echo, [3,1]);
  assert.equal(p1.open, true);
  assert.equal(p1.blocked, false);
  assert.equal(p1.liveLeave || p1.echoLeave, false);

  assert.equal(p2.collision, null);
  assert.equal(p2.enteredDoor, true);
  assert.deepEqual(p2.live, [4,2]);
  assert.deepEqual(p2.echo, [3,1]);

  assert.deepEqual(p3.live, [5,2]);
  assert.equal(p4.won, true);
  assert.deepEqual(p4.live, [6,2]);

  const sum = ledger.summary;
  assert.equal(sum.doorCollision, null);
  assert.deepEqual(sum.entry, {step:2, originalBeat:6});
  assert.deepEqual(sum.win, {step:4, originalBeat:8});
  // Only the live actor leaves its plate (at the entry step); the echo holds.
  assert.deepEqual(sum.departures.map(d=>d.step), [2]);
  assert.equal(sum.departures[0].liveLeave, true);
  assert.equal(sum.departures[0].liveArrive, false);
});

test('the fifth comparison key after B wins is rejected by the engine (UI disables it)', () => {
  const [,b] = scenario().bookmarks;
  const run4 = replayPractice(crossing, b, ['WAIT','E','E','E']);
  assert.equal(run4.frame.won, true);
  assert.throws(()=>advance(crossing, run4, 'E'), /has ended/);
  // A still needs all five keys to win.
  const [a] = scenario().bookmarks;
  const run4a = replayPractice(crossing, a, ['WAIT','E','E','E']);
  assert.equal(run4a.frame.won, false);
  const run5a = advance(crossing, run4a, 'E');
  assert.equal(run5a.frame.won, true);
});

test('the two practice histories are independent and survive re-derivation', () => {
  const [a,b] = scenario().bookmarks;
  const pa = replayPractice(crossing, a, ['WAIT','E']);
  const pb = replayPractice(crossing, b, ['WAIT','E','E']);
  assert.deepEqual(pa.commands, ['WAIT','E']);
  assert.deepEqual(pb.commands, ['WAIT','E','E']);
  // Replaying stored commands from each bookmark reproduces the same frames.
  assert.deepEqual(replayPractice(crossing, a, pa.commands).frame, pa.frame);
  assert.deepEqual(replayPractice(crossing, b, pb.commands).frame, pb.frame);
  // Rewind rebuilds from the bookmark beat, not from beat zero.
  const rewoundA = rewindPractice(crossing, a, ['WAIT','E']);
  assert.equal(rewoundA.commands.length, 1);
  assert.equal(rewoundA.frame.turn, 3);
  assert.deepEqual(rewoundA.frame.echo, [4,1]);
  const rewoundB = rewindPractice(crossing, b, ['WAIT','E','E']);
  assert.equal(rewoundB.frame.turn, 6);
  assert.deepEqual(rewoundB.frame.live, [4,2]);
});

test('origin ledger explains bookmark B via the beat-4 door collision', () => {
  const [a,b] = scenario().bookmarks;
  const originA = originLedger(crossing, a);
  assert.equal(originA.rows.length, 2);
  assert.equal(originA.rows.at(-1).collision, null);
  // Beat 2 is the FIRST sync: both actors step onto their plates (not "return").
  const beat2 = originA.rows[1];
  assert.equal(beat2.liveArrive, true);
  assert.equal(beat2.echoArrive, true);
  assert.equal(beat2.liveArriveReturn, false);
  assert.equal(beat2.echoArriveReturn, false);
  assert.match(plateMoveText(beat2), /活人踩上踏板；回声踩上踏板/);

  const originB = originLedger(crossing, b);
  assert.deepEqual(originB.rows.map(r=>r.originalBeat), [1,2,3,4]);
  const beat3 = originB.rows[2];
  assert.equal(beat3.echoLeave, true); // recorded E carries the echo off its plate
  assert.equal(originB.rows.at(-1).collision, 'door');
  assert.equal(originB.rows.at(-1).step, 4);
  // Beat 4 is the RETURN sync: the echo comes back to its plate.
  const beat4 = originB.rows[3];
  assert.equal(beat4.echoArrive, true);
  assert.equal(beat4.echoArriveReturn, true);
  assert.match(plateMoveText(beat4), /回声踩回踏板/);
  const frames = historyFrames(crossing, b.recording, b.prefix);
  assert.equal(frames.length, 5);
  assert.equal(frames[0].turn, 0);
  assert.equal(frames[4].turn, 4);
});

test('adopting A splices its practice onto A own prefix and original undo rewinds it', () => {
  const s = scenario();
  const a = s.bookmarks[0];
  const practiceKeys = COMPARISON_SEQUENCE;
  const adopted = adoptPractice(crossing, s.formalRun, a, practiceKeys);
  // prefix E,E + WAIT,E,E,E,E = seven formal beats, winning at beat 7.
  assert.deepEqual(adopted.commands, ['E','E','WAIT','E','E','E','E']);
  assert.equal(adopted.frame.turn, 7);
  assert.equal(adopted.frame.won, true);
  assert.equal(adopted.frame.enteredAt, 5);
  // The adopted run is exactly the deterministic replay of the merged history.
  const expected = replay(crossing, a.recording, [...a.prefix, ...practiceKeys]);
  assert.deepEqual(adopted.frame, expected.frame);
  // The original undo replays the merged history and walks back one beat.
  const once = undo(crossing, adopted);
  assert.equal(once.frame.turn, 6);
  assert.deepEqual(once.frame.live, [5,2]);
  const twice = undo(crossing, once);
  assert.equal(twice.frame.turn, 5);
  assert.deepEqual(twice.frame.live, [4,2]);
  assert.equal(twice.frame.enteredAt, 5);
  // Undo all the way back to the bookmark A beat (2) and beyond.
  let cur = adopted;
  for (let i=0;i<5;i++) cur = undo(crossing,cur);
  assert.equal(cur.frame.turn, 2);
  assert.deepEqual(cur.frame.live, [3,2]);
  assert.deepEqual(cur.frame.echo, [3,1]);
  assert.equal(cur.frame.open, true);
});

test('adopting B yields the eight-beat history and its own undo path', () => {
  const s = scenario();
  const b = s.bookmarks[1];
  const practiceKeys = ['WAIT','E','E','E']; // B wins on its 4th practice key
  const adopted = adoptPractice(crossing, s.formalRun, b, practiceKeys);
  assert.deepEqual(adopted.commands, ['E','E','WAIT','E','WAIT','E','E','E']);
  assert.equal(adopted.frame.turn, 8);
  assert.equal(adopted.frame.won, true);
  assert.equal(adopted.frame.enteredAt, 6);
  const rewound = undo(crossing, adopted);
  assert.equal(rewound.frame.turn, 7);
  assert.deepEqual(rewound.frame.live, [5,2]);
});

test('adoption refuses a different recording and a missing formal run', () => {
  const s = scenario();
  const [a] = s.bookmarks;
  const newRecord = seal(crossing, ['E','E']); // a re-recorded, different video
  const newRun = replay(crossing, newRecord, ['E']);
  assert.equal(sameRecording(a.recording, newRecord), false);
  assert.equal(recordingSignature(a.recording) !== recordingSignature(newRecord), true);
  assert.throws(()=>adoptPractice(crossing, newRun, a, COMPARISON_SEQUENCE), /不是同一段/);
  assert.throws(()=>adoptPractice(crossing, null, a, COMPARISON_SEQUENCE), /还没有封存录影/);
  // The old practice still runs against its own stored recording after the switch.
  const ledger = practiceLedger(crossing, a, COMPARISON_SEQUENCE);
  assert.equal(ledger.summary.win.originalBeat, 7);
});

test('bookmark shelf round-trips including per-practice progress and active view', () => {
  const s = scenario();
  const [a,b] = s.bookmarks;
  const practicedA = {...a, practice:{commands:['WAIT','E']}};
  const practicedB = {...b, practice:{commands:['WAIT','E','E','E']}};
  const store = memory();
  saveShelf(store, crossing, [practicedA,practicedB], {name:'practice',id:b.id});
  const restored = restoreShelf(store, crossing);
  assert.equal(restored.bookmarks.length, 2);
  assert.deepEqual(restored.view, {name:'practice',id:'bm-return-sync'});
  const [ra,rb] = restored.bookmarks;
  assert.equal(ra.label, '第一次同踩');
  assert.deepEqual(ra.practice.commands, ['WAIT','E']);
  assert.deepEqual(rb.practice.commands, ['WAIT','E','E','E']);
  assert.equal(ra.beat, 2);
  assert.equal(rb.beat, 4);
  // Restored practice positions reproduce the exact frames.
  assert.deepEqual(practiceLedger(crossing,ra).summary.doorCollision, {step:2,originalBeat:4});
  assert.equal(practiceLedger(crossing,rb).summary.win.step, 4);
  // The stored old recording survives a "current" new recording in the same map.
  assert.deepEqual(rb.recording.commands, ['E','E','E','W']);
});

test('shelf restore falls back to formal view when the active bookmark is gone', () => {
  const s = scenario();
  const store = memory();
  saveShelf(store, crossing, s.bookmarks, {name:'practice',id:'deleted-bm'});
  const restored = restoreShelf(store, crossing);
  assert.deepEqual(restored.view, {name:'formal'});
});

test('shelf restore rejects unknown commands and wrong map versions', () => {
  const s = scenario();
  const [a] = s.bookmarks;
  const raw = {schema:1,map:crossing.version,view:{name:'formal'},bookmarks:[{
    id:a.id,label:a.label,createdAt:1,
    recording:{version:crossing.version,commands:['E','E','E','W']},
    beat:2,prefix:['E','E'],frame:a.frame,
    practice:{commands:['BYPASS']},
  }]};
  assert.throws(()=>restoreShelf(memory(raw),crossing), /Unknown direction/);
  const wrongMap = JSON.parse(JSON.stringify(raw));
  wrongMap.map='crossing-other';
  assert.throws(()=>restoreShelf(memory(wrongMap),crossing), /different format or map/);
  const badBeat = JSON.parse(JSON.stringify(raw));
  badBeat.bookmarks[0].practice.commands=[];
  badBeat.bookmarks[0].beat=99;
  assert.throws(()=>restoreShelf(memory(badBeat),crossing), /拍号/);
});

test('empty shelf storage restores an empty shelf and formal view', () => {
  const restored = restoreShelf(memory(), crossing);
  assert.deepEqual(restored, {bookmarks:[],view:{name:'formal'}});
});

test('createBookmark derives a default label from the beat and freezes snapshots', () => {
  const run = replay(crossing, seal(crossing,['E']), ['E']);
  const bm = createBookmark({run});
  assert.match(bm.label, /原局第 1 拍/);
  assert.equal(bm.beat,1);
  assert.ok(Object.isFrozen(bm.prefix));
  assert.ok(Object.isFrozen(bm.practice.commands));
});

test('Chinese key labels cover every engine command', () => {
  for (const key of ['N','E','S','W','WAIT']) assert.ok(KEY_LABEL[key]);
  assert.equal(KEY_LABEL.E,'东');
  assert.equal(KEY_LABEL.WAIT,'等');
});
