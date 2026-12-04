import {command} from './map.mjs';
import {moveActor} from './steps.mjs';

export const RECORD_LIMIT = 12;
export function echoTrace(map, commands) {
  if (!Array.isArray(commands) || commands.length > RECORD_LIMIT) throw Error('A recording may hold at most 12 beats.');
  let at = map.starts.echo;
  return Object.freeze([at,...commands.map(direction => {
    at = moveActor(map,'echo',at,command(direction),true).at;
    return at;
  })]);
}

export function seal(map, commands) {
  if (!Array.isArray(commands) || !commands.length) throw Error('Record at least one beat before sealing.');
  const path = echoTrace(map,commands);
  return Object.freeze({version:map.version,commands:Object.freeze([...commands]),path});
}

export function echoCommand(record, turn) {
  if (!Number.isInteger(turn) || turn < 0) throw Error('Invalid playback beat.');
  return record.commands[turn] ?? 'WAIT';
}
