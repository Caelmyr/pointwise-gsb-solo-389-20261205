import assert from 'node:assert/strict';
import test from 'node:test';
import {crossing,createMap,command,mapCell,same} from '../src/map.mjs';
import {doorAfter,initialStep,moveActor,step} from '../src/steps.mjs';
import {echoCommand,echoTrace,seal} from '../src/record.mjs';
import {advance,replay,startReplay,undo} from '../src/replay.mjs';
import {restore,save,STORAGE} from '../src/store.mjs';
import {pageModel,tile} from '../src/app.mjs';

const mapInput = () => ({version:crossing.version,rows:crossing.layers,starts:crossing.starts,
  plates:crossing.plates,door:crossing.door,goal:crossing.goal});
const sticky = () => seal(crossing,['E','E']);
const after = (...actions) => replay(crossing,sticky(),actions);
function memory(record) {
  const state=new Map(); if(record!==undefined) state.set(STORAGE,JSON.stringify(record));
  return {setItem:(k,v)=>state.set(k,v),getItem:k=>state.get(k)};
}

test('wrong-layer start inside a wall blocks loading',()=>{
  assert.throws(()=>createMap({...mapInput(),starts:{...crossing.starts,live:[1,1]}}),/start lies outside/);
});
test('both grids use the same dimensions',()=>{
  const row=mapInput(); assert.equal(crossing.width,8); assert.equal(crossing.height,6);
  assert.throws(()=>createMap({...row,rows:{...row.rows,echo:row.rows.echo.slice(0,4)}}),/rectangular/);
});
test('a point uses layer-specific walls and clamps off-map to walls',()=>{
  assert.equal(mapCell(crossing,'live',[1,1]),'#'); assert.equal(mapCell(crossing,'echo',[1,1]),'.');
  assert.equal(mapCell(crossing,'echo',[-1,1]),'#');
});
test('commands cannot resolve inherited property names',()=>{
  assert.equal(command('WAIT'),'WAIT'); assert.throws(()=>command('toString'),/Unknown/);
});
test('live markers cannot reuse a coordinate',()=>{
  assert.throws(()=>createMap({...mapInput(),goal:crossing.door}),/Unique floor marks/);
});

test('recording preserves a blocked beat and its repeated coordinate',()=>{
  const out=seal(crossing,['N','E']); assert.deepEqual(out.commands,['N','E']);
  assert.deepEqual(out.path,[[1,1],[1,1],[2,1]]);
});
test('empty drafts may be previewed but cannot be sealed',()=>{
  assert.deepEqual(echoTrace(crossing,[]),[[1,1]]); assert.throws(()=>seal(crossing,[]),/at least one beat/);
});
test('recording is copied and immutable when sealed',()=>{
  const actions=['E']; const out=seal(crossing,actions); actions[0]='S';
  assert.deepEqual(out.commands,['E']); assert.ok(Object.isFrozen(out.path));
});
test('recording limit counts blocked steps too',()=>{
  assert.equal(echoTrace(crossing,Array(12).fill('N')).length,13);
  assert.throws(()=>echoTrace(crossing,Array(13).fill('N')),/12 beats/);
});
test('playback command uses its real index and holds after last beat',()=>{
  const out=seal(crossing,['W','E']); assert.equal(echoCommand(out,0),'W'); assert.equal(echoCommand(out,1),'E');
  assert.equal(echoCommand(out,2),'WAIT'); assert.throws(()=>echoCommand(out,-1),/playback beat/);
});

test('two actors on the same tile cannot substitute for the other plate',()=>{
  assert.equal(doorAfter(crossing,crossing.plates.live,crossing.plates.live),false);
  assert.equal(doorAfter(crossing,crossing.plates.echo,crossing.plates.echo),false);
  assert.equal(doorAfter(crossing,crossing.plates.live,crossing.plates.echo),true);
});
test('an echo landing on its plate cannot open a previously closed door for the same move',()=>{
  const first=step(crossing,initialStep(crossing),'E','WAIT');
  const second=step(crossing,first,'E','E');
  assert.equal(second.open,false); assert.deepEqual(second.live,[3,2]);
  const third=step(crossing,second,'E','E');
  assert.deepEqual(third.live,[3,2]); assert.equal(third.blocked,true); assert.equal(third.open,true);
  const fourth=step(crossing,third,'E','WAIT'); assert.deepEqual(fourth.live,[4,2]); assert.equal(fourth.enteredAt,4);
});
test('waiting is not classified as a blocked move',()=>{
  assert.deepEqual(moveActor(crossing,'live',[1,2],'WAIT',false),{at:[1,2],blocked:false});
});
test('live actor in a door may leave when the door closes',()=>{
  const third=after('E','E','E').frame; assert.equal(third.open,false);
  assert.deepEqual(moveActor(crossing,'live',third.live,'E',false),{at:[5,2],blocked:false});
});
test('visiting the goal alone cannot bypass door qualification',()=>{
  const base=initialStep(crossing);
  const frame=step(crossing,{...base,live:[5,2]},'E','E'); assert.deepEqual(frame.live,[6,2]);
  assert.equal(frame.won,false);
});

test('after its one recorded beat the echo holds its final position',()=>{
  const recording=seal(crossing,['E']); const run=replay(crossing,recording,['WAIT','WAIT','WAIT']);
  assert.deepEqual(run.frame.echo,[2,1]); assert.equal(run.frame.turn,3);
});
test('permanent echo plate can support an actual five-beat win',()=>{
  const run=after('E','E','E','E','E'); assert.equal(run.frame.won,true);
  assert.equal(run.frame.firstOpenedAt,2); assert.equal(run.frame.enteredAt,3); assert.equal(run.frame.turn,5);
});
test('departing echo at third beat needs the later real reunion to enter if player waited',()=>{
  const ghost=seal(crossing,['E','E','E','W']);
  const run=replay(crossing,ghost,['E','WAIT','WAIT','E','E','E','E']);
  assert.equal(run.frame.firstOpenedAt,4); assert.equal(run.frame.enteredAt,5); assert.equal(run.frame.won,true);
});
test('undo replays the active commands and retains the sealed object',()=>{
  const run=after('E','E','E'); const rewound=undo(crossing,run);
  assert.equal(rewound.record,run.record); assert.equal(rewound.frame.turn,2); assert.equal(rewound.frame.open,true);
});
test('cannot continue an ended replay or load a wrong map recording',()=>{
  const run=after('E','E','E','E','E'); assert.throws(()=>advance(crossing,run,'E'),/has ended/);
  assert.throws(()=>startReplay(crossing,{...run.record,version:'other'}),/different map/);
});

test('restoring a conflicting map ID or unknown move rejects any cached result',()=>{
  const raw={schema:1,map:crossing.version,draft:[],record:['E'],history:['BYPASS'],won:true};
  assert.throws(()=>restore(memory(raw),crossing),/Unknown direction/);
  assert.throws(()=>restore(memory({...raw,map:'crossing-old',history:[]}),crossing),/different map/);
});
test('draft position can be recovered from its original commands',()=>{
  const store=memory(); save(store,crossing,['N','E'],null);
  assert.deepEqual(restore(store,crossing),{draft:['N','E'],run:null});
});
test('finished crossing is recovered by deterministic replay',()=>{
  const run=after('E','E','E','E','E'), store=memory(); save(store,crossing,[],run);
  assert.deepEqual(restore(store,crossing).run.frame,run.frame);
  assert.deepEqual(restore(store,crossing).run.record.path,run.record.path);
});
test('a draft cannot smuggle in an active crossing history',()=>{
  const raw={schema:1,map:crossing.version,draft:['E'],record:null,history:['E']};
  assert.throws(()=>restore(memory(raw),crossing),/draft cannot hold/);
});
test('empty local storage restores a fresh draft',()=>{
  assert.deepEqual(restore(memory(),crossing),{draft:[],run:null});
});

test('starting a new crossing after winning clears completion from the workbench',()=>{
  const finished=after('E','E','E','E','E'); assert.equal(pageModel([],finished).phase,'Crossing complete');
  const restarted=pageModel([],startReplay(crossing,finished.record));
  assert.equal(restarted.status,'Beat 0. Door closed.'); assert.equal(restarted.canMove,true);
});
test('before recording a beat there is no seal or undo action',()=>{
  const initial=pageModel([],null); assert.equal(initial.canSeal,false); assert.equal(initial.canUndo,false);
  assert.equal(pageModel(['E'],null).canSeal,true);
});
test('full draft stops directional controls without ending the game',()=>{
  const full=pageModel(Array(12).fill('WAIT'),null);
  assert.equal(full.canMove,false); assert.equal(full.canSeal,true); assert.equal(full.canUndo,true);
});
test('live tile distinguishes a closed entrance, open entrance and another layer wall',()=>{
  assert.equal(tile(crossing,'live',crossing.door,crossing.starts.live,false).kind,'door');
  assert.equal(tile(crossing,'live',crossing.door,crossing.starts.live,true).kind,'door open');
  assert.equal(tile(crossing,'echo',crossing.door,crossing.starts.echo,true).kind,'wall');
});
test('last move blocked status is visibly tied to its step',()=>{
  assert.match(pageModel([],after('W')).status,/Beat 1. Door closed. Your last move was blocked./);
  assert.ok(same(after('W','E').frame.live,[2,2]));
});
