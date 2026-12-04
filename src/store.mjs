import {command} from './map.mjs';
import {echoTrace,seal} from './record.mjs';
import {replay} from './replay.mjs';
import {replayPractice} from './bookmarks.mjs';

export const STORAGE='echo-crossing/game-1';
export const SHELF_STORAGE='echo-crossing/bookmarks-1';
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

/* ------------------------------------------------------------------ */
/* Bookmark shelf: two (or more) independent teaching practice tracks  */
/* ------------------------------------------------------------------ */

function serializeView(view) {
  if (view?.name === 'practice' && typeof view.id === 'string') {
    return {name:'practice', id:view.id};
  }
  if (view?.name === 'archive' && typeof view.id === 'string') {
    return {name:'archive', id:view.id, beat:Number.isInteger(view.beat) ? view.beat : null};
  }
  return {name:'formal'};
}

export function saveShelf(store,map,bookmarks,view={name:'formal'}) {
  const row = {
    schema:1,
    map:map.version,
    view:serializeView(view),
    bookmarks:bookmarks.map(bm=>({
      id:bm.id,
      label:bm.label,
      createdAt:bm.createdAt ?? null,
      recording:{version:bm.recording.version, commands:[...bm.recording.commands]},
      beat:bm.beat,
      prefix:[...bm.prefix],
      frame:bm.frame,
      practice:{commands:[...(bm.practice?.commands ?? [])]},
    })),
  };
  store.setItem(SHELF_STORAGE,JSON.stringify(row));
}

/**
 * Rebuild one bookmark from stored JSON. The frame and both histories are
 * recomputed through the rule engine, so a tampered or incompatible row is
 * rejected instead of rendering a desynced board.
 */
function hydrateBookmark(map,raw) {
  if (!raw || typeof raw.id!=='string' || typeof raw.label!=='string') throw Error('书签数据缺少标识或名称。');
  if (raw?.recording?.version!==map.version || !Array.isArray(raw.recording.commands)) {
    throw Error('书签绑定的录影属于不同的地图版本。');
  }
  const record=seal(map,raw.recording.commands.map(dir=>command(dir)));
  if (!Array.isArray(raw.prefix) || raw.prefix.length > 96) throw Error('书签的原局历史格式无效。');
  const prefix=Object.freeze(raw.prefix.map(dir=>command(dir)));
  const formalRun=replay(map,record,prefix);
  if (!Number.isInteger(raw.beat) || raw.beat!==formalRun.frame.turn) {
    throw Error('书签拍号与原局历史不一致。');
  }
  const rawPractice=raw.practice?.commands;
  if (!Array.isArray(rawPractice) || rawPractice.length > 96) throw Error('练习历史格式无效。');
  const practiceCommands=Object.freeze(rawPractice.map(dir=>command(dir)));
  const hydrated={
    id:raw.id,
    label:raw.label,
    createdAt:Number.isFinite(raw.createdAt)?raw.createdAt:null,
    recording:record,
    beat:formalRun.frame.turn,
    prefix,
    frame:formalRun.frame,
    practice:Object.freeze({commands:practiceCommands}),
  };
  // Touch the replay once to validate that the stored practice is legal
  // (e.g. it never attempts a beat after a win).
  replayPractice(map,hydrated,practiceCommands);
  return Object.freeze(hydrated);
}

function hydrateView(raw,ids) {
  if (raw?.name==='practice' && ids.includes(raw.id)) return {name:'practice',id:raw.id};
  if (raw?.name==='archive' && ids.includes(raw.id)) {
    return {name:'archive',id:raw.id,beat:Number.isInteger(raw.beat) && raw.beat>=0 ? raw.beat : null};
  }
  return {name:'formal'};
}

export function restoreShelf(store,map) {
  const json=store.getItem(SHELF_STORAGE);
  if (!json) return {bookmarks:[],view:{name:'formal'}};
  const data=JSON.parse(json);
  if (data?.schema!==1 || data.map!==map.version || !Array.isArray(data.bookmarks)) {
    throw Error('Saved bookmark shelf belongs to a different format or map.');
  }
  const bookmarks=data.bookmarks.map(raw=>hydrateBookmark(map,raw));
  const ids=bookmarks.map(bm=>bm.id);
  return {bookmarks,view:hydrateView(data.view,ids)};
}
