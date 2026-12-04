import {echoCommand} from './record.mjs';
import {initialStep,step} from './steps.mjs';

export const PLAY_LIMIT=96;
export function startReplay(map, record) {
  if (map.version !== record?.version) throw Error('The recording belongs to a different map.');
  return Object.freeze({record,commands:Object.freeze([]),frame:initialStep(map)});
}

export function advance(map, run, direction) {
  if (run.record.version !== map.version) throw Error('The recording belongs to a different map.');
  if (run.commands.length >= PLAY_LIMIT) throw Error('Start a fresh crossing after 96 beats.');
  return Object.freeze({record:run.record,commands:Object.freeze([...run.commands,direction]),
    frame:step(map,run.frame,direction,echoCommand(run.record,run.frame.turn))});
}

export function replay(map, record, history) {
  if (!Array.isArray(history) || history.length > PLAY_LIMIT) throw Error('Invalid crossing history.');
  return history.reduce((run,direction)=>advance(map,run,direction),startReplay(map,record));
}

export function undo(map, run) {
  return replay(map,run.record,run.commands.slice(0,-1));
}
