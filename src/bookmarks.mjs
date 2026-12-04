import {DIRECTIONS, command, mapCell, same} from './map.mjs';
import {seal} from './record.mjs';
import {advance, replay} from './replay.mjs';
import {initialStep} from './steps.mjs';

/*
 * Bookmarked teaching points and the independent practice sessions grown from
 * them.
 *
 * A bookmark is an immutable snapshot of one beat of the formal crossing:
 *   - recording  : the sealed echo recording that was playing at that beat
 *   - beat       : the original game beat number (frame.turn)
 *   - prefix     : the formal live commands walked up to and including beat
 *   - frame      : the frozen board frame at that beat
 *   - practice   : the separate key history entered from this bookmark
 *
 * Two bookmarks may share identical live/echo coordinates and an open door
 * (the "first sync" and the "return sync" look alike). They must still run
 * from their own original beat, because echo playback is indexed by the beat
 * number stored in the bookmark frame.
 */

export const COMPARISON_SEQUENCE = Object.freeze(['WAIT', 'E', 'E', 'E', 'E']);

export const KEY_LABEL = Object.freeze({N: '北', E: '东', S: '南', W: '西', WAIT: '等'});
export const KEY_ARROW = Object.freeze({N: '↑', E: '→', S: '↓', W: '←', WAIT: '·'});

let idSequence = 0;
export function makeBookmarkId() {
  idSequence += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `bm-${Date.now().toString(36)}-${idSequence.toString(36)}-${rand}`;
}

/** Human-readable identity of a sealed recording: map version plus its beats. */
export function recordingSignature(record) {
  if (!record || !Array.isArray(record.commands)) return null;
  return `${record.version}::${record.commands.join(',')}`;
}

/**
 * Two recordings are the same video only when they belong to the same map
 * version and contain exactly the same echo beats. A re-recorded route is a
 * different recording even if it happens to use the same map.
 */
export function sameRecording(a, b) {
  if (!a || !b || a.version !== b.version) return false;
  if (!Array.isArray(a.commands) || !Array.isArray(b.commands)) return false;
  return a.commands.length === b.commands.length &&
    a.commands.every((dir, i) => dir === b.commands[i]);
}

/**
 * Capture the current formal run as a bookmark. The bookmark owns its own
 * copy of the recording, the prefix history and the frame snapshot, so later
 * re-recordings or formal undo cannot mutate it.
 */
export function createBookmark({id, label, run, now = Date.now()} = {}) {
  if (!run || !run.record || !run.frame) throw Error('A bookmark needs a sealed recording and a crossing run.');
  const text = typeof label === 'string' ? label.trim() : '';
  return Object.freeze({
    id: id || makeBookmarkId(),
    label: text || `书签 · 原局第 ${run.frame.turn} 拍`,
    createdAt: Number.isFinite(now) ? now : Date.now(),
    recording: run.record,
    beat: run.frame.turn,
    prefix: Object.freeze([...run.commands]),
    frame: run.frame,
    practice: Object.freeze({commands: Object.freeze([])}),
  });
}

/** A run-shaped seed whose frame is the bookmark snapshot (beat = bm.beat). */
export function practiceSeed(bookmark, commands = bookmark.practice?.commands ?? []) {
  return Object.freeze({
    record: bookmark.recording,
    commands: Object.freeze([...commands]),
    frame: bookmark.frame,
  });
}

/** Replay a practice key history from the bookmark's own original beat. */
export function replayPractice(map, bookmark, commands = bookmark.practice?.commands ?? []) {
  if (!Array.isArray(commands)) throw Error('Practice history must be an array.');
  return commands.reduce((run, direction) => advance(map, run, command(direction)), practiceSeed(bookmark, []));
}

/** Rewind a practice by one step, rebuilding from the bookmark snapshot. */
export function rewindPractice(map, bookmark, commands = bookmark.practice?.commands ?? []) {
  if (!commands.length) return practiceSeed(bookmark, []);
  return replayPractice(map, bookmark, commands.slice(0, -1));
}

function plateEvents(map, before, after) {
  return {
    liveLeave: same(before.live, map.plates.live) && !same(after.live, map.plates.live),
    echoLeave: same(before.echo, map.plates.echo) && !same(after.echo, map.plates.echo),
    liveArrive: !same(before.live, map.plates.live) && same(after.live, map.plates.live),
    echoArrive: !same(before.echo, map.plates.echo) && same(after.echo, map.plates.echo),
  };
}

/**
 * Annotate one beat with the teaching facts the lesson needs.
 * `stepNumber` is 1-based within the ledger being built (practice step or
 * original-formal step); `originalBeat` is the resulting game turn.
 * `plateSeen` records whether each actor had already stood on its plate
 * earlier in this lineage (including the seed frame), so an arrival can be
 * labelled a first step-on versus a return.
 */
export function describeBeat(map, {stepNumber, key: direction, before, after, plateSeen = {live:false, echo:false}}) {
  const dir = command(direction);
  const [dx, dy] = DIRECTIONS[dir];
  const target = [before.live[0] + dx, before.live[1] + dy];
  const intoDoor = same(target, map.door);
  const intoWall = mapCell(map, 'live', target) === '#';

  let collision = null; // 'door' = blocked by the closed gate; 'wall' = blocked by geometry
  if (after.blocked) {
    if (intoDoor && !before.open) collision = 'door';
    else if (intoWall) collision = 'wall';
    else collision = 'blocked';
  }

  const enteredDoor = !same(before.live, map.door) && same(after.live, map.door);
  const plates = plateEvents(map, before, after);

  return Object.freeze({
    step: stepNumber,
    originalBeat: after.turn,
    key: dir,
    keyLabel: KEY_LABEL[dir],
    keyArrow: KEY_ARROW[dir],
    liveBefore: Object.freeze([...before.live]),
    echoBefore: Object.freeze([...before.echo]),
    openBefore: Boolean(before.open),
    live: Object.freeze([...after.live]),
    echo: Object.freeze([...after.echo]),
    open: Boolean(after.open),
    blocked: Boolean(after.blocked),
    collision,
    enteredDoor,
    won: Boolean(after.won),
    liveArriveReturn: plates.liveArrive && Boolean(plateSeen.live),
    echoArriveReturn: plates.echoArrive && Boolean(plateSeen.echo),
    ...plates,
  });
}

/** Track plate occupancy across a replay lineage for arrival wording. */
function trackPlateSeen(map, frame, seen) {
  if (same(frame.live, map.plates.live)) seen.live = true;
  if (same(frame.echo, map.plates.echo)) seen.echo = true;
  return seen;
}

/**
 * Build the full beat ledger for a practice session. Every row carries both
 * the practice-relative step number and the original recording beat number.
 */
export function practiceLedger(map, bookmark, commands = bookmark.practice?.commands ?? []) {
  let run = practiceSeed(bookmark, []);
  const plateSeen = trackPlateSeen(map, run.frame, {live:false, echo:false});
  const rows = [];
  for (let i = 0; i < commands.length; i += 1) {
    const before = run.frame;
    const next = advance(map, run, commands[i]);
    rows.push(describeBeat(map, {stepNumber: i + 1, key: commands[i], before, after: next.frame, plateSeen}));
    trackPlateSeen(map, next.frame, plateSeen);
    run = next;
  }
  return Object.freeze({
    startBeat: bookmark.beat,
    rows: Object.freeze(rows),
    finalFrame: run.frame,
    summary: summarizeLedger(bookmark.beat, rows),
  });
}

/** All board frames (including the beat-0 seed) for a command history. */
export function historyFrames(map, record, history, seed = null) {
  let run = {record, commands: Object.freeze([]), frame: seed ?? initialStep(map)};
  const frames = [run.frame];
  for (const direction of history) {
    run = advance(map, run, direction);
    frames.push(run.frame);
  }
  return Object.freeze(frames);
}

/** Frames of the bookmark's own original formal history, for the old-game viewer. */
export function originFrames(map, bookmark) {
  return historyFrames(map, bookmark.recording, bookmark.prefix);
}

/** Ledger for the bookmark's own original formal history (the old game). */
export function originLedger(map, bookmark) {
  const record = bookmark.recording;
  let run = {record, commands: Object.freeze([]), frame: initialStep(map)};
  const plateSeen = trackPlateSeen(map, run.frame, {live:false, echo:false});
  const rows = [];
  for (let i = 0; i < bookmark.prefix.length; i += 1) {
    const before = run.frame;
    const next = advance(map, run, bookmark.prefix[i]);
    rows.push(describeBeat(map, {stepNumber: i + 1, key: bookmark.prefix[i], before, after: next.frame, plateSeen}));
    trackPlateSeen(map, next.frame, plateSeen);
    run = next;
  }
  return Object.freeze({rows: Object.freeze(rows), finalFrame: run.frame, summary: summarizeLedger(0, rows)});
}

function first(rows, predicate) {
  const row = rows.find(predicate);
  return row ? {step: row.step, originalBeat: row.originalBeat} : null;
}

export function summarizeLedger(startBeat, rows) {
  const doorCollision = first(rows, row => row.collision === 'door');
  const wallCollision = first(rows, row => row.collision === 'wall');
  const entry = first(rows, row => row.enteredDoor);
  const win = first(rows, row => row.won);
  const departures = rows
    .map(row => ({
      step: row.step,
      originalBeat: row.originalBeat,
      liveLeave: row.liveLeave,
      echoLeave: row.echoLeave,
      liveArrive: row.liveArrive,
      echoArrive: row.echoArrive,
      liveReturn: row.liveArriveReturn,
      echoReturn: row.echoArriveReturn,
    }))
    .filter(event => event.liveLeave || event.echoLeave || event.liveArrive || event.echoArrive);
  return Object.freeze({
    startBeat,
    stepCount: rows.length,
    doorCollision,
    wallCollision,
    entry,
    win,
    departures: Object.freeze(departures),
    won: Boolean(win),
  });
}

/**
 * Adopt a practice: splice its commands back onto THIS bookmark's own prefix
 * history and rebuild the formal run with the original deterministic engine.
 * The result is a normal run, so the existing Undo rewinds it beat by beat.
 * Adoption is refused when the current formal run plays a different recording.
 */
export function adoptPractice(map, currentRun, bookmark, commands = bookmark.practice?.commands ?? []) {
  if (!currentRun?.record) {
    throw Error('当前正式演示还没有封存录影；请先继续（或重录）正式录影，再采用练习。');
  }
  if (!sameRecording(bookmark.recording, currentRun.record)) {
    throw Error('书签绑定的旧录影与当前正式演示的录影不是同一段，练习不能接到新录影上。');
  }
  const merged = [...bookmark.prefix, ...commands];
  return replay(map, bookmark.recording, merged);
}

/**
 * The exact teaching scenario from the lesson brief:
 *   recording (echo) : 东 东 东 西 = E E E W
 *   live formal      : 东 东            -> bookmark 第一次同踩 (beat 2)
 *                      等 东            -> bookmark 返回同踩 (beat 4)
 * Both bookmarks end on matching plates with the gate lit, but at different
 * original beats. Practice sessions start empty.
 */
export function teachingScenario(map, now = Date.now()) {
  const record = seal(map, ['E', 'E', 'E', 'W']);
  const firstSync = replay(map, record, ['E', 'E']);
  const afterWait = advance(map, firstSync, 'WAIT');
  const returnSync = advance(map, afterWait, 'E');
  const first = createBookmark({id: 'bm-first-sync', label: '第一次同踩', run: firstSync, now});
  const returned = createBookmark({id: 'bm-return-sync', label: '返回同踩', run: returnSync, now: now + 1});
  return Object.freeze({
    record,
    formalRun: returnSync,
    bookmarks: Object.freeze([first, returned]),
  });
}

/** Chinese description of plate departures/arrivals on one beat. */
export function plateMoveText(row) {
  const phrases = [];
  if (row.liveLeave) phrases.push('活人离开踏板');
  if (row.echoLeave) phrases.push('回声离开踏板');
  if (row.liveArrive) phrases.push(row.liveArriveReturn ? '活人踩回踏板' : '活人踩上踏板');
  if (row.echoArrive) phrases.push(row.echoArriveReturn ? '回声踩回踏板' : '回声踩上踏板');
  return phrases.length ? phrases.join('；') : '双方都在各自踏板上';
}
