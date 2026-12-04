import {crossing,same,mapCell} from './map.mjs';
import {echoTrace,RECORD_LIMIT,seal} from './record.mjs';
import {advance,startReplay,undo,PLAY_LIMIT} from './replay.mjs';
import {restore,save} from './store.mjs';

export function pageModel(draft,run,banner='') {
  const finished=Boolean(run?.frame.won);
  if (!run) return {phase:'Record the echo',cue:'Walk the echo onto its plate. Blocked steps still use a beat.',
    status:banner||`Recording beat ${draft.length} of ${RECORD_LIMIT}.`,canSeal:draft.length>0,
    canUndo:draft.length>0,canMove:draft.length<RECORD_LIMIT,crossing:false};
  const frame=run.frame;
  const notice=finished ? `Crossed on beat ${frame.turn}.` : `Beat ${frame.turn}. Door ${frame.open?'open':'closed'}.${frame.blocked?' Your last move was blocked.':''}`;
  return {phase:finished?'Crossing complete':'Cross beside your echo',
    cue:'Both plates open the door for the next move. Your echo holds its final square.',status:banner||notice,
    canSeal:false,canUndo:run.commands.length>0,canMove:!finished && run.commands.length<PLAY_LIMIT,crossing:true};
}

export function tile(map,layer,coord,position,isOpen) {
  if (mapCell(map,layer,coord)==='#') return {mark:'',kind:'wall'};
  if (same(coord,position)) return {mark:'●',kind:'actor'};
  if (same(coord,map.plates[layer])) return {mark:'◈',kind:'plate'};
  if (layer==='live'&&same(coord,map.door)) return {mark:isOpen?'▯':'▥',kind:isOpen?'door open':'door'};
  if (layer==='live'&&same(coord,map.goal)) return {mark:'▸',kind:'goal'};
  return {mark:'',kind:'floor'};
}

function startPage() {
  const byId=id=>document.getElementById(id);
  const model={draft:[],run:null};
  let banner='';
  try {Object.assign(model,restore(localStorage,crossing));}
  catch {banner='Saved play could not be restored. Record a fresh route.';}
  const moves=[...document.querySelectorAll('[data-move]')];

  function board(layer,position,open) {
    const region=byId(layer);
    const cells=[];
    region.style.setProperty('--board-width',crossing.width);
    for(let y=0;y<crossing.height;y++) for(let x=0;x<crossing.width;x++) {
      const {mark,kind}=tile(crossing,layer,[x,y],position,open);
      const cell=document.createElement('span');
      cell.className=`cell ${kind}`; cell.textContent=mark; cell.setAttribute('aria-hidden','true'); cells.push(cell);
    }
    region.replaceChildren(...cells);
    byId(`${layer}-coordinates`).textContent=`Column ${position[0]}, row ${position[1]}`;
  }

  function render() {
    const {draft,run}=model;
    const page=pageModel(draft,run,banner);
    byId('phase').textContent=page.phase; byId('cue').textContent=page.cue; byId('state').textContent=page.status;
    byId('seal').hidden=page.crossing; byId('seal').disabled=!page.canSeal;
    byId('undo').disabled=!page.canUndo; byId('restart').hidden=byId('new').hidden=!page.crossing;
    for(const button of moves) button.disabled=!page.canMove;
    board('live',run?.frame.live||crossing.starts.live,!!run?.frame.open);
    board('echo',run?.frame.echo||echoTrace(crossing,draft).at(-1),!!run?.frame.open);
    const route=run?.record.commands||draft;
    byId('trail').textContent=route.length?`Echo route: ${route.join(' · ')}`:'No recorded steps.';
  }

  function update(change) {
    banner='';
    try {change(); save(localStorage,crossing,model.draft,model.run);}
    catch(error){banner=error.message;}
    render();
  }

  for(const button of moves) button.addEventListener('click',()=>update(()=>{
    const direction=button.dataset.move;
    if(model.run) model.run=advance(crossing,model.run,direction);
    else if(model.draft.length<RECORD_LIMIT) model.draft=[...model.draft,direction];
  }));
  byId('seal').addEventListener('click',()=>update(()=>{
    model.run=startReplay(crossing,seal(crossing,model.draft)); model.draft=[];
  }));
  byId('undo').addEventListener('click',()=>update(()=>{
    if(model.run) model.run=undo(crossing,model.run);
    else model.draft=model.draft.slice(0,-1);
  }));
  byId('restart').addEventListener('click',()=>update(()=>{
    model.run=startReplay(crossing,model.run.record);
  }));
  byId('new').addEventListener('click',()=>update(()=>{model.run=null;model.draft=[];}));
  render();
}

if(typeof document!=='undefined') startPage();
