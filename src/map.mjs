export const DIRECTIONS = Object.freeze({N:[0,-1], S:[0,1], E:[1,0], W:[-1,0], WAIT:[0,0]});
export const point = (x,y) => [x,y];
export const same = (a,b) => a[0] === b[0] && a[1] === b[1];
export const key = ([x,y]) => `${x},${y}`;
const layers = ['live','echo'];

export function command(input) {
  if (typeof input !== 'string' || !Object.hasOwn(DIRECTIONS,input)) throw new Error('Unknown direction.');
  return input;
}

export function mapCell(map, layer, at) {
  if (!layers.includes(layer)) throw new Error('Unknown board layer.');
  if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isInteger)) return '#';
  return map.layers[layer][at[1]]?.[at[0]] ?? '#';
}

export function createMap({version, rows, starts, plates, door, goal}) {
  if (typeof version !== 'string' || !/^[a-z0-9-]+$/.test(version)) throw Error('Map version is invalid.');
  const [width,height] = [rows?.live?.[0]?.length,rows?.live?.length];
  if (!(width > 1 && height > 1 && width <= 20 && height <= 16) || layers.some(layer =>
    !Array.isArray(rows[layer]) || rows[layer].length !== height || rows[layer].some(row =>
      typeof row !== 'string' || row.length !== width || !/^[#.]+$/.test(row)))) {
    throw Error('Layer grids must be rectangular and share a size.');
  }
  const map = {version,width,height,layers:Object.freeze(Object.fromEntries(layers.map(layer=>[layer,Object.freeze([...rows[layer]])])))};
  const valid = (layer,value,label) => {
    if (mapCell(map,layer,value) === '#') throw Error(`${label} lies outside its open layer.`);
    return Object.freeze([...value]);
  };
  map.starts=Object.freeze(Object.fromEntries(layers.map(layer=>[layer,valid(layer,starts?.[layer],`${layer} start`)])));
  map.plates=Object.freeze(Object.fromEntries(layers.map(layer=>[layer,valid(layer,plates?.[layer],`${layer} plate`)])));
  map.door=valid('live',door,'Door');
  map.goal=valid('live',goal,'Exit');
  const markings=[map.starts.live,map.plates.live,map.door,map.goal];
  if (new Set(markings.map(key)).size !== markings.length || same(map.starts.echo,map.plates.echo)) {
    throw Error('Unique floor marks are required within each layer.');
  }
  return Object.freeze(map);
}

export const crossing = createMap({version:'crossing-v1',rows:{
  live:['########','########','#......#','###.#..#','###....#','########'],
  echo:['########','#.....##','#####.##','####...#','########','########'],
},starts:{live:[1,2],echo:[1,1]},plates:{live:[3,2],echo:[3,1]},door:[4,2],goal:[6,2]});
