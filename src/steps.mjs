import {DIRECTIONS,command,mapCell,same} from './map.mjs';

export function moveActor(map, layer, current, direction, doorOpen) {
  const [dx,dy] = DIRECTIONS[command(direction)];
  const target = [current[0]+dx,current[1]+dy];
  if (!dx && !dy) return {at:current,blocked:false};
  if (mapCell(map,layer,target) === '#' || (layer === 'live' && same(target,map.door) && !doorOpen)) {
    return {at:current,blocked:true};
  }
  return {at:Object.freeze(target),blocked:false};
}

export function doorAfter(map, first, second) {
  return same(first,map.plates.live) && same(second,map.plates.echo);
}

export function initialStep(map) {
  return Object.freeze({turn:0,live:map.starts.live,echo:map.starts.echo,open:false,won:false,
    firstOpenedAt:null,blocked:false,enteredAt:null});
}

export function step(map, state, liveCommand, echoCommand) {
  if (state.won) throw Error('This crossing has ended.');
  const live = moveActor(map,'live',state.live,liveCommand,state.open);
  const echo = moveActor(map,'echo',state.echo,echoCommand,true);
  const nextTurn = state.turn + 1;
  const open = doorAfter(map,live.at,echo.at);
  const firstOpenedAt = state.firstOpenedAt ?? (open ? nextTurn : null);
  const enteredAt = state.enteredAt ?? (same(live.at,map.door) && !same(state.live,map.door) ? nextTurn : null);
  return Object.freeze({turn:nextTurn,live:live.at,echo:echo.at,open,firstOpenedAt,enteredAt,
    won:same(live.at,map.goal) && enteredAt !== null,blocked:live.blocked});
}
