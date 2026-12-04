import {crossing,same,mapCell} from './map.mjs';
import {echoTrace,echoCommand,RECORD_LIMIT,seal} from './record.mjs';
import {advance,startReplay,undo,PLAY_LIMIT} from './replay.mjs';
import {restore,save,restoreShelf,saveShelf} from './store.mjs';
import {
  COMPARISON_SEQUENCE, KEY_LABEL, createBookmark, teachingScenario,
  practiceLedger, originLedger, originFrames, replayPractice,
  sameRecording, recordingSignature, adoptPractice, plateMoveText,
} from './bookmarks.mjs';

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

const coordText = point => `[${point[0]}, ${point[1]}]`;
const routeText = recordOrCommands => {
  const commands = Array.isArray(recordOrCommands) ? recordOrCommands : recordOrCommands?.commands;
  return (commands ?? []).map(dir => KEY_LABEL[dir] ?? dir).join(' · ');
};

function startPage() {
  const byId=id=>document.getElementById(id);
  const model={draft:[],run:null,bookmarks:[],view:{name:'formal'}};
  let banner='';
  let notice='';
  try {Object.assign(model,restore(localStorage,crossing));}
  catch(error){banner=`Saved play could not be restored. Record a fresh route. (${error.message})`;}
  try {
    const shelf=restoreShelf(localStorage,crossing);
    model.bookmarks=shelf.bookmarks;
    model.view=shelf.view;
  } catch(error) {
    banner = banner || `书签架无法恢复，已从空书签架开始：${error.message}`;
  }
  const moves=[...document.querySelectorAll('[data-move]')];

  function el(tag,className,text) {
    const node=document.createElement(tag);
    if (className) node.className=className;
    if (text!==undefined && text!==null) node.textContent=text;
    return node;
  }
  function badge(text,kind='badge') { return el('span',`badge ${kind}`,text); }
  function callout(title,text,kind='info') {
    const box=el('div',`callout callout-${kind}`);
    box.append(el('strong','callout-title',title));
    box.append(el('p','callout-body',text));
    return box;
  }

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

  function activeBookmark() {
    const id=model.view?.id;
    return model.bookmarks.find(bm=>bm.id===id) || null;
  }
  function archiveIndex(bm) {
    const max=bm.prefix.length;
    const raw=model.view?.name==='archive' && Number.isInteger(model.view.beat) ? model.view.beat : max;
    return Math.min(Math.max(raw,0),max);
  }
  function replacePracticeCommands(id,commands) {
    model.bookmarks=model.bookmarks.map(bm=>bm.id===id ? {...bm,practice:{commands:[...commands]}} : bm);
  }

  function persist() {
    save(localStorage,crossing,model.draft,model.run);
    saveShelf(localStorage,crossing,model.bookmarks,model.view);
  }

  function update(change) {
    banner=''; notice='';
    let message='';
    try {
      message=change() ?? '';
      persist();
    } catch(error) {
      banner=error.message || String(error);
    }
    if (message) notice=message;
    render();
  }

  function pressDirection(direction) {
    update(()=>{
      if (model.view?.name==='practice') {
        const bm=activeBookmark();
        if (!bm) return '';
        const run=replayPractice(crossing,bm);
        if (run.frame.won || bm.practice.commands.length>=PLAY_LIMIT) return '';
        const next=advance(crossing,run,direction);
        replacePracticeCommands(bm.id,next.commands);
        return '';
      }
      if (model.view?.name==='archive') return ''; // the old-game viewer is read-only
      if(model.run) model.run=advance(crossing,model.run,direction);
      else if(model.draft.length<RECORD_LIMIT) model.draft=[...model.draft,direction];
      return '';
    });
  }

  function undoActive() {
    if (model.view?.name==='practice') {
      const bm=activeBookmark();
      if (!bm || !bm.practice.commands.length) return;
      replacePracticeCommands(bm.id,bm.practice.commands.slice(0,-1));
    } else if(model.run) {
      model.run=undo(crossing,model.run);
    } else {
      model.draft=model.draft.slice(0,-1);
    }
  }

  /* --------------------------- shelf cards --------------------------- */

  function renderShelf() {
    const host=byId('bookmark-cards');
    host.replaceChildren();
    const addBtn=byId('add-bookmark');
    const hint=byId('bookmark-create-hint');
    if (!model.run) {
      addBtn.disabled=true;
      hint.textContent='先封存一段录影并在正式演示里走出至少一拍，才能把当前拍记成书签；也可以直接载入本课场景。';
    } else {
      addBtn.disabled=false;
      hint.textContent=`正式演示当前在第 ${model.run.frame.turn} 拍。书签保存这一拍的画面、它自己的历史和绑定的录影。`;
    }
    if (!model.bookmarks.length) {
      host.append(el('p','hint','还没有书签。在正式演示走到关键拍时输入名称并点「在当前正式拍记书签」；教学演示可点上方按钮一键载入「东·东·东·西」场景。'));
      return;
    }
    for (const bm of model.bookmarks) host.append(renderCard(bm));
  }

  function renderCard(bm) {
    const card=el('article',`bm-card${model.view?.id===bm.id ? ' active':''}`);
    const head=el('div','bm-card-head');
    head.append(el('h3','bm-label',bm.label), el('span','beat-badge',`原局第 ${bm.beat} 拍`));
    card.append(head);
    card.append(el('p','bm-line',`录影：${routeText(bm.recording)}　[${recordingSignature(bm.recording)}]`));
    const f=bm.frame;
    card.append(el('p','bm-line',
      `书签画面：活人 ${coordText(f.live)}（踏板 ${coordText(crossing.plates.live)}）· 回声 ${coordText(f.echo)}（踏板 ${coordText(crossing.plates.echo)}）· 门${f.open?'亮（开）':'关'}`));
    const ledger=practiceLedger(crossing,bm);
    const progress=el('p','bm-line bm-progress');
    if (ledger.summary.win) {
      progress.textContent=`练习已通关：练习第 ${ledger.summary.win.step} 步 / 原局第 ${ledger.summary.win.originalBeat} 拍；两个练习各自保留。`;
    } else if (ledger.rows.length) {
      const last=ledger.rows.at(-1);
      progress.textContent=`练习停在第 ${ledger.rows.length} 步（原局第 ${last.originalBeat} 拍）：活人 ${coordText(last.live)}、回声 ${coordText(last.echo)}。`;
    } else {
      progress.textContent='练习未开始（从书签起 0 步）。';
    }
    card.append(progress);
    const match=sameRecording(bm.recording,model.run?.record);
    if (!match) {
      card.append(el('p','bm-warn',model.run?.record
        ? '与当前正式录影不是同一段：练习仍可在旧录影里继续，但不能接入新录影。'
        : '当前正式演示尚未封存录影（可能正在重录）：旧书签仍可在原录影里查看和练习。'));
    }
    const actions=el('div','bm-card-actions');
    const openBtn=el('button','',model.view?.name==='practice'&&model.view.id===bm.id ? '练习进行中…' : '打开练习');
    openBtn.type='button';
    openBtn.addEventListener('click',()=>update(()=>{model.view={name:'practice',id:bm.id};}));
    const oldBtn=el('button','','查看旧局');
    oldBtn.type='button';
    oldBtn.addEventListener('click',()=>update(()=>{model.view={name:'archive',id:bm.id,beat:bm.prefix.length};}));
    actions.append(openBtn,oldBtn);
    card.append(actions);
    return card;
  }

  /* ------------------------- practice panel -------------------------- */

  function renderPractice() {
    const panel=byId('practice-panel');
    const bm=model.view?.name==='practice' ? activeBookmark() : null;
    if (!bm) { panel.hidden=true; return; }
    panel.hidden=false;
    byId('practice-title').textContent=`练习对照 · ${bm.label}`;

    const ledger=practiceLedger(crossing,bm);
    const finalRun=replayPractice(crossing,bm);
    const match=sameRecording(bm.recording,model.run?.record);

    const badges=byId('practice-badges');
    badges.replaceChildren();
    badges.append(badge(`书签起点：原局第 ${bm.beat} 拍`,'badge beat'));
    badges.append(badge(`绑定录影：${routeText(bm.recording)}`,'badge rec'));
    badges.append(match
      ? badge('与当前正式录影同一段 · 练习可以采用接回','badge ok')
      : badge(model.run?.record ? '当前正式录影已更换 · 不能接入新录影' : '当前正式演示未封存录影 · 不能接入','badge warn'));

    const track=byId('sequence-track');
    track.replaceChildren();
    COMPARISON_SEQUENCE.forEach((key,i)=>{
      const chip=el('span','seq-chip',`第${i+1}步 ${KEY_LABEL[key]}`);
      if (i<ledger.rows.length) chip.classList.add('done');
      const actual=ledger.rows[i];
      if (actual && actual.key!==key) {
        chip.classList.add('deviate');
        chip.title=`这一步实际按的是「${actual.keyLabel}」，不是对比串里的「${KEY_LABEL[key]}」`;
      }
      if (ledger.summary.win && i>=ledger.summary.win.step) chip.classList.add('unused');
      track.append(chip);
    });

    const sum=byId('practice-summary');
    sum.replaceChildren();
    const echoSlotLine = bm.beat < bm.recording.commands.length
      ? `回声下一拍（原局第 ${bm.beat + 1} 拍）取用录影第 ${bm.beat + 1} 个指令「${KEY_LABEL[echoCommand(bm.recording, bm.beat)]}」。`
      : `录影只有 ${bm.recording.commands.length} 个指令，在原局第 ${bm.recording.commands.length} 拍已全部播完；从原局第 ${bm.beat + 1} 拍起回声原地持有（等同「等」）。`;
    sum.append(callout('起点（两张书签画面相同，拍号不同）',
      `从「${bm.label}」的原局第 ${bm.beat} 拍起算，练习第 0 步时活人 ${coordText(bm.frame.live)}、回声 ${coordText(bm.frame.echo)}，门${bm.frame.open?'开':'关'}。${echoSlotLine}取哪条回声指令由原局拍号决定，与坐标无关。`,'info'));

    const c=ledger.summary.doorCollision;
    if (c) {
      const row=ledger.rows.find(r=>r.step===c.step);
      const sibling=model.bookmarks.find(other=>other.id!==bm.id
        && sameRecording(other.recording,bm.recording) && other.beat===c.originalBeat);
      const crossLink=sibling
        ? ` 这一拍正是书签「${sibling.label}」被记下的原局时刻（该书签停在原局第 ${sibling.beat} 拍）——两张书签画面相同，差别就在这一拍之后的回声脚本。`
        : '';
      sum.append(callout('哪一步撞门',
        `练习第 ${c.step} 步＝原局第 ${c.originalBeat} 拍：按「${row.keyLabel}${row.keyArrow}」时门还关着，活人撞在门上停在 ${coordText(row.live)}；这是失败按键，但照样算练习第 ${c.step} 步。${crossLink}`,'collision'));
    } else {
      sum.append(callout('哪一步撞门','本次已走的练习拍里没有撞门（门在需要通过的拍上是开的）。','info'));
    }

    const e=ledger.summary.entry;
    if (e) {
      const row=ledger.rows.find(r=>r.step===e.step);
      sum.append(callout('哪一步真正进门',
        `练习第 ${e.step} 步＝原局第 ${e.originalBeat} 拍：活人从 ${coordText(row.liveBefore)} 跨上门格 ${coordText(crossing.door)}（${coordText(row.live)}），这才是真正进门；此前停在踏板上不算进门。`,'entry'));
    } else {
      sum.append(callout('哪一步真正进门','尚未有任何一拍真正跨进门格。','info'));
    }

    const w=ledger.summary.win;
    if (w) {
      sum.append(callout('走到赢',
        `练习第 ${w.step} 步＝原局第 ${w.originalBeat} 拍，活人到达出口 ${coordText(crossing.goal)}。对比串到此已走到赢，后面的键无需再按。`,'win'));
    }

    const dep=ledger.summary.departures;
    sum.append(callout('谁离开踏板',
      dep.length
        ? dep.map(d=>{
            const phrases=[];
            if (d.liveLeave) phrases.push('活人离开踏板');
            if (d.echoLeave) phrases.push('回声离开踏板');
            if (d.liveArrive) phrases.push(d.liveReturn ? '活人踩回踏板' : '活人踩上踏板');
            if (d.echoArrive) phrases.push(d.echoReturn ? '回声踩回踏板' : '回声踩上踏板');
            return `练习第${d.step}步（原局第${d.originalBeat}拍）${phrases.join('、')}`;
          }).join('；')
        : '截至目前没有演员离开各自踏板。','plate'));

    const origin=originLedger(crossing,bm);
    const lastOrigin=origin.rows.at(-1);
    if (lastOrigin?.collision==='door') {
      sum.append(callout('这张书签的由来（原局上下文）',
        `「${bm.label}」刻在原局第 ${bm.beat} 拍：它自己历史的最后一键是「${lastOrigin.keyLabel}」——那一拍活人撞上关闭的门（撞门），同一拍回声回到回声踏板、双板同踩使门重新亮起。所以它与「第一次同踩」在两张图上同样站板、门同样亮，但一个停在第 2 拍（回声还有东、西两拍脚本），一个停在第 4 拍（回声脚本已走完、原地持有）。`,'origin'));
    }

    const tbody=byId('ledger-rows');
    tbody.replaceChildren();
    byId('ledger-empty').hidden=ledger.rows.length>0;
    for (const r of ledger.rows) {
      const tr=el('tr', r.collision==='door' ? 'row-collision' : r.enteredDoor ? 'row-entry' : r.won ? 'row-win' : '');
      tr.append(
        el('td','num',String(r.step)),
        el('td','num beat-cell',String(r.originalBeat)),
        el('td','key-cell',`${r.keyLabel} ${r.keyArrow}`),
        el('td','coord',coordText(r.live)),
        el('td','coord',coordText(r.echo)),
        el('td','',r.open?'开':'关'),
        el('td','plate-cell',plateMoveText(r)),
        el('td','mark-cell',r.collision==='door'?'撞门':r.collision?'被挡':''),
        el('td','mark-cell',r.enteredDoor?'进门 ✓':''),
      );
      tbody.append(tr);
    }

    byId('practice-undo').disabled=ledger.rows.length===0;
    const adopt=byId('adopt-practice');
    adopt.disabled=!match;
    adopt.textContent=match
      ? `采用此练习（${ledger.rows.length} 步）· 接回「${bm.label}」自己的历史`
      : '录影不一致 · 不能采用';

    const note=byId('adopt-note');
    note.replaceChildren();
    if (match) {
      note.className='adopt-note ok';
      note.textContent=`采用后：正式演示历史重建为「${bm.label}」自己的原局前 ${bm.prefix.length} 拍（${routeText(bm.prefix)}）＋ 本练习 ${ledger.rows.length} 步，共 ${bm.prefix.length+ledger.rows.length} 拍；视图切回正式演示，原来的「Undo beat 撤销」会从最后一拍开始逐步回走。两张练习仍分开保留，切换书签不会丢失各自进度。`;
    } else {
      note.className='adopt-note warn';
      const reason=model.run?.record
        ? `不能接入的原因：书签绑定的是旧录影「${routeText(bm.recording)}」，书签在原局第 ${bm.beat} 拍，回声在这一拍之后要按旧录影自己的第 ${bm.beat+1} 个及后续指令播放；当前正式演示已经换成录影「${routeText(model.run.record)}」。同串按键在两段录影里对应不同的回声指令与拍点，接回新录影会让两层拍号错位，教学对照就不成立了。旧书签的练习仍可在原录影里继续。`
        : `不能接入的原因：当前正式演示还没有封存录影（已重录/正在录制新局）。书签练习的每一拍都依赖旧录影「${routeText(bm.recording)}」，此刻没有同一段正式历史可供接回；请先继续新局并封存，或先在旧局里查看。`;
      note.append(el('p','',reason));
      const entries=el('div','adopt-entries');
      const oldBtn=el('button','','查看旧局（旧录影 + 原局拍号）');
      oldBtn.type='button';
      oldBtn.addEventListener('click',()=>update(()=>{model.view={name:'archive',id:bm.id,beat:bm.prefix.length};}));
      const newBtn=el('button','primary','继续新局（当前正式演示）');
      newBtn.type='button';
      newBtn.addEventListener('click',()=>update(()=>{model.view={name:'formal'};}));
      entries.append(oldBtn,newBtn);
      note.append(entries);
    }
    return {ledger,finalRun};
  }

  /* -------------------------- archive view --------------------------- */

  function renderArchive() {
    const panel=byId('archive-panel');
    const bm=model.view?.name==='archive' ? activeBookmark() : null;
    if (!bm) { panel.hidden=true; return null; }
    panel.hidden=false;
    byId('archive-title').textContent=`查看旧局 · ${bm.label}`;
    const frames=originFrames(crossing,bm);
    const max=bm.prefix.length;
    const idx=archiveIndex(bm);
    const f=frames[idx];
    byId('archive-meta').textContent=
      `书签「${bm.label}」绑定旧录影：${routeText(bm.recording)}；书签截于原局第 ${bm.beat} 拍。该书签自己的原局历史共 ${max} 拍，下方逐拍回看为只读，不会推进正式演示或任何练习。`;
    byId('archive-beat-label').textContent=`原局拍号 ${idx} / ${max}`;
    byId('archive-prev').disabled=idx===0;
    byId('archive-next').disabled=idx===max;
    const chips=byId('archive-beats');
    chips.replaceChildren();
    frames.forEach((frame,i)=>{
      const chip=el('button',`beat-chip${i===idx?' active':''}`,String(i));
      chip.type='button';
      chip.setAttribute('aria-label',`回看原局第 ${i} 拍`);
      chip.addEventListener('click',()=>update(()=>{model.view={name:'archive',id:bm.id,beat:i};}));
      chips.append(chip);
    });
    const events=byId('archive-events');
    events.replaceChildren();
    const origin=originLedger(crossing,bm);
    if (!origin.rows.length) events.append(el('p','hint','该书签在第 0 拍（尚未走任何正式键）。'));
    for (const r of origin.rows) {
      const line=el('div',`archive-row${r.collision==='door'?' row-collision':r.enteredDoor?' row-entry':r.won?' row-win':''}`);
      line.textContent=`原局第 ${r.originalBeat} 拍：按「${r.keyLabel}${r.keyArrow}」→ 活人 ${coordText(r.live)}、回声 ${coordText(r.echo)}，门${r.open?'开':'关'}；${plateMoveText(r)}${r.collision==='door'?'；撞门（被关闭的门挡住，仍计一拍）':''}${r.enteredDoor?'；真正进门':''}${r.won?'；到达出口，通关':''}`;
      events.append(line);
    }
    return f;
  }

  /* ------------------------------ render ----------------------------- */

  function render() {
    const view=model.view?.name ? model.view : {name:'formal'};
    const bm=activeBookmark();
    const formalPage=pageModel(model.draft,model.run,banner||notice);

    let boardFrame;
    let moveCanMove=formalPage.canMove;
    let contextText='';

    if (view.name==='practice' && bm) {
      const info=renderPractice();
      boardFrame=info.finalRun.frame;
      moveCanMove=!info.finalRun.frame.won && bm.practice.commands.length<PLAY_LIMIT;
      const k=info.ledger.rows.length;
      contextText=`下面的方向键当前作用于【练习：${bm.label}】：已从书签走 ${k} 步，对应原局第 ${bm.beat+k} 拍。正式演示不会被这些键推进。`;
      byId('phase').textContent=`练习对照 · ${bm.label}`;
      byId('cue').textContent='从书签拍号继续同一串按键；每一步都同时标注练习步数与原局拍号。';
      if (banner) byId('state').textContent=banner;
      else if (notice) byId('state').textContent=notice;
      else if (info.finalRun.frame.won) {
        const w=info.ledger.summary.win;
        byId('state').textContent=`练习赢在练习第 ${w.step} 步（原局第 ${w.originalBeat} 拍）。可切换另一张书签对照，或采用本练习接回正式历史。`;
      } else if (info.ledger.rows.length) {
        const last=info.ledger.rows.at(-1);
        byId('state').textContent=`练习第 ${last.step} 步（原局第 ${last.originalBeat} 拍）：按「${last.keyLabel}」${last.collision==='door'?'——撞门，本步仍计数':last.blocked?'——被挡住，本步仍计数':''}；门${last.open?'开':'关'}。`;
      } else {
        byId('state').textContent=`书签就位：原局第 ${bm.beat} 拍，活人 ${coordText(bm.frame.live)}、回声 ${coordText(bm.frame.echo)}。请按对比串逐拍走。`;
      }
    } else if (view.name==='archive' && bm) {
      const archiveFrame=renderArchive();
      boardFrame=archiveFrame;
      moveCanMove=false;
      const idx=archiveIndex(bm);
      contextText='旧局回看是只读的：方向键暂不作用。要点「在原录影里继续练这个书签」回到练习，或「继续新局」回到当前正式演示。';
      byId('phase').textContent=`查看旧局 · ${bm.label}`;
      byId('cue').textContent='旧录影与该书签自己的原局历史按原拍号回放，用于给教学录像标时间。';
      byId('state').textContent=banner||notice||`正在回看原局第 ${idx} 拍（共 ${bm.prefix.length} 拍）。`;
      byId('practice-panel').hidden=true;
    } else {
      byId('practice-panel').hidden=true;
      byId('archive-panel').hidden=true;
      byId('phase').textContent=formalPage.phase;
      byId('cue').textContent=formalPage.cue;
      byId('state').textContent=formalPage.status;
      boardFrame=model.run?.frame || {live:crossing.starts.live,echo:echoTrace(crossing,model.draft).at(-1),open:false};
      contextText=model.run
        ? `方向键作用于【正式演示】当前第 ${model.run.frame.turn} 拍。书签与两个练习独立保存，练习走键不会推进正式演示。`
        : `方向键作用于【录影录制】：已录 ${model.draft.length}/${RECORD_LIMIT} 拍（被挡住的节拍也保留）。`;
    }

    byId('move-context').textContent=contextText;
    for (const button of moves) button.disabled=!moveCanMove;

    board('live',boardFrame.live,Boolean(boardFrame.open));
    board('echo',boardFrame.echo,Boolean(boardFrame.open));

    byId('seal').hidden=formalPage.crossing;
    byId('seal').disabled=!formalPage.canSeal;
    const undoBtn=byId('undo');
    if (view.name==='practice') {
      undoBtn.textContent='撤销本练习一步';
      undoBtn.disabled=!bm || bm.practice.commands.length===0;
    } else {
      undoBtn.textContent='Undo beat 撤销';
      undoBtn.disabled=!formalPage.canUndo;
    }
    byId('restart').hidden=byId('new').hidden=!formalPage.crossing;

    const trail=byId('trail');
    if (view.name==='practice' && bm) {
      trail.textContent=`练习按键（书签起）：${bm.practice.commands.map(dir=>KEY_LABEL[dir]).join(' · ')||'暂无'}　｜　书签自己的原局历史：${routeText(bm.prefix)}　｜　原录影：${routeText(bm.recording)}`;
    } else if (view.name==='archive' && bm) {
      trail.textContent=`旧录影：${routeText(bm.recording)}　｜　原局历史：${routeText(bm.prefix)}`;
    } else {
      const route=model.run?.record.commands||model.draft;
      trail.textContent=route.length?`Echo route 录影指令: ${route.join(' · ')}`:'No recorded steps.';
    }

    renderShelf();
    if (!(view.name==='practice' && bm)) byId('practice-panel').hidden=true;
    if (!(view.name==='archive' && bm)) byId('archive-panel').hidden=true;
  }

  /* ----------------------------- wiring ------------------------------ */

  for(const button of moves) button.addEventListener('click',()=>pressDirection(button.dataset.move));
  byId('seal').addEventListener('click',()=>update(()=>{
    model.run=startReplay(crossing,seal(crossing,model.draft)); model.draft=[];
    model.view={name:'formal'};
    return '录影已封存，正式交叉开始；现在可以走步并在关键拍记书签。';
  }));
  byId('undo').addEventListener('click',()=>update(()=>{undoActive();return '';}));
  byId('restart').addEventListener('click',()=>update(()=>{
    if(model.run) model.run=startReplay(crossing,model.run.record);
    model.view={name:'formal'};
    return '已用同一段录影重走正式本局（书签与练习不受影响）。';
  }));
  byId('new').addEventListener('click',()=>update(()=>{
    model.run=null;model.draft=[];model.view={name:'formal'};
    return '已开始录制新录影。旧书签仍在书签架上，可在原录影里查看和练习；它们不能接入这段新录影。';
  }));

  byId('add-bookmark').addEventListener('click',()=>update(()=>{
    if(!model.run) throw Error('只有在正式演示已封存录影并开始走步后，才能在当前拍记书签。');
    const label=byId('bookmark-label').value;
    const bm=createBookmark({label,run:model.run});
    model.bookmarks=[...model.bookmarks,bm];
    byId('bookmark-label').value='';
    return `已记下书签「${bm.label}」（原局第 ${bm.beat} 拍）。点卡片「打开练习」，从这一拍开始独立对照。`;
  }));
  byId('bookmark-label').addEventListener('keydown',event=>{
    if(event.key==='Enter') { event.preventDefault(); byId('add-bookmark').click(); }
  });
  byId('load-scenario').addEventListener('click',()=>update(()=>{
    const scenario=teachingScenario(crossing);
    model.draft=[];
    model.run=scenario.formalRun;
    model.bookmarks=[...scenario.bookmarks];
    model.view={name:'formal'};
    return '已载入本课场景：录影 东·东·东·西；正式演示停在「返回同踩」原局第 4 拍，「第一次同踩」（第2拍）与「返回同踩」（第4拍）两张书签已分开保留。';
  }));

  byId('practice-close').addEventListener('click',()=>update(()=>{model.view={name:'formal'};}));
  byId('practice-undo').addEventListener('click',()=>update(()=>{undoActive();return '';}));
  byId('adopt-practice').addEventListener('click',()=>update(()=>{
    const bm=activeBookmark();
    if(!bm) throw Error('没有打开的练习。');
    const mergedRun=adoptPractice(crossing,model.run,bm,bm.practice.commands);
    const steps=bm.practice.commands.length;
    model.run=mergedRun; model.draft=[]; model.view={name:'formal'};
    return `已采用「${bm.label}」：练习的 ${steps} 步接回它自己的原局历史（前 ${bm.prefix.length} 拍）。现在用「Undo beat 撤销」可从最后一拍逐步回走。`;
  }));

  byId('archive-close').addEventListener('click',()=>update(()=>{model.view={name:'formal'};}));
  byId('archive-prev').addEventListener('click',()=>update(()=>{
    const bm=activeBookmark(); if(!bm) return '';
    model.view={name:'archive',id:bm.id,beat:archiveIndex(bm)-1};
    return '';
  }));
  byId('archive-next').addEventListener('click',()=>update(()=>{
    const bm=activeBookmark(); if(!bm) return '';
    model.view={name:'archive',id:bm.id,beat:archiveIndex(bm)+1};
    return '';
  }));
  byId('archive-goto-practice').addEventListener('click',()=>update(()=>{
    const bm=activeBookmark(); if(!bm) return '';
    model.view={name:'practice',id:bm.id};
    return '';
  }));
  byId('archive-goto-new').addEventListener('click',()=>update(()=>{model.view={name:'formal'};return '';}));

  document.addEventListener('keydown',event=>{
    const target=event.target;
    if(target && (target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT'||target.isContentEditable)) return;
    if(event.key===' ' && target?.tagName==='BUTTON') return; // let the focused button click itself
    const keyMap={ArrowUp:'N',ArrowRight:'E',ArrowDown:'S',ArrowLeft:'W',
      w:'N',W:'N',d:'E',D:'E',s:'S',S:'S',a:'W',A:'W',' ':'WAIT','0':'WAIT'};
    const direction=keyMap[event.key];
    if(!direction) return;
    event.preventDefault();
    pressDirection(direction);
  });

  render();
}

if(typeof document!=='undefined') startPage();
