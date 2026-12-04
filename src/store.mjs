import {echoTrace,seal} from './record.mjs';
import {replay} from './replay.mjs';

export const STORAGE='echo-crossing/game-1';
export function save(store,map,draft,run) {
  const row = {schema:1,map:map.version,draft:[...draft],record:run ? [...run.record.commands] : null,
    history:run ? [...run.commands] : []};
  store.setItem(STORAGE,JSON.stringify(row));
}

export function restore(store,map) {
  const json=store.getItem(STORAGE);
  if (!json) return {draft:[],run:null};
  const data=JSON.parse(json);
  if (data?.schema!==1 || data.map!==map.version || !Array.isArray(data.history)) throw Error('Saved state belongs to a different map or format.');
  echoTrace(map,data.draft);
  if (data.record === null) {
    if (data.history.length) throw Error('A draft cannot hold crossings.');
    return {draft:[...data.draft],run:null};
  }
  if (data.draft.length) throw Error('A crossing cannot hold an active draft.');
  return {draft:[],run:replay(map,seal(map,data.record),data.history)};
}
