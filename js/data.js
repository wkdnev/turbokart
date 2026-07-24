'use strict';

// ---------------------------------------------------------------------------
// Roster: 18 original characters. Stats are 1..8 (speed / acceleration / handling).
// ---------------------------------------------------------------------------
const CHARS = [
  // Every racer has the same 15-point performance budget.  That keeps each
  // profile unique and prevents one character from being a strict upgrade over
  // another; the measured bars are generated from these ratings in vehicle.js.
  { name: 'CHERKY', kart: '#2a3a8f', suit: '#1c2460', helmet: '#2a3a8f', skin: '#ffcf9e', style: 'star', accent: '#f8c828', detail: true, sp: 5, ac: 5, hn: 5 },
  { name: 'CALLIE', kart: '#ed2878', suit: '#282832', helmet: '#f5f2ec', skin: '#f5f2ec', style: 'fluff', sp: 6, ac: 5, hn: 4 },
  { name: 'NOVA',  kart: '#30206f', suit: '#25145f', helmet: '#7040d8', skin: '#78efff', style: 'fin',    sp: 7, ac: 4, hn: 4 },
  { name: 'TRIX',  kart: '#b76a28', suit: '#252a31', helmet: '#6f7478', skin: '#b8b5ad', style: 'round',  sp: 4, ac: 5, hn: 6 },
  { name: 'GROM',  kart: '#345828', suit: '#20251c', helmet: '#4b8a30', skin: '#a6b85c', style: 'spike',  sp: 7, ac: 3, hn: 5 },
  { name: 'PENNY', kart: '#b98218', suit: '#8e211c', helmet: '#e8ad28', skin: '#efb72f', style: 'round',  sp: 4, ac: 6, hn: 5 },
  { name: 'ZED',   kart: '#6a238f', suit: '#24122e', helmet: '#8e36d8', skin: '#d99562', style: 'spike',  sp: 5, ac: 4, hn: 6 },
  { name: 'MOCHI', kart: '#e8e8e8', suit: '#f0f0f2', helmet: '#c4c6ca', skin: '#aeb1b7', style: 'fluff',  sp: 3, ac: 7, hn: 5 },
  { name: 'BOLT',  kart: '#f8d028', suit: '#3a1768', helmet: '#241342', skin: '#d9c7b0', style: 'bolt',   sp: 6, ac: 6, hn: 3 },
  { name: 'FANG',  kart: '#7b101c', suit: '#0d4b42', helmet: '#12594e', skin: '#a9c85c', style: 'spike',  sp: 6, ac: 3, hn: 6 },
  { name: 'LUNA',  kart: '#a8c8f8', suit: '#8a78c8', helmet: '#c8dcf8', skin: '#bbc1cc', style: 'fluff',  sp: 4, ac: 4, hn: 7 },
  { name: 'REX',   kart: '#8f251d', suit: '#a92d20', helmet: '#d86720', skin: '#ef9628', style: 'spike',  sp: 7, ac: 5, hn: 3 },
  { name: 'JAZZ',  kart: '#4d1838', suit: '#17213d', helmet: '#7c285c', skin: '#9b5a38', style: 'round',  sp: 4, ac: 7, hn: 4 },
  { name: 'ORBIT', kart: '#183a63', suit: '#f2f5f6', helmet: '#e8edf0', skin: '#a96840', style: 'round',  sp: 6, ac: 4, hn: 5 },
  { name: 'PIP',   kart: '#f0b718', suit: '#72ccef', helmet: '#1d4f99', skin: '#b9e9fa', style: 'fluff',  sp: 3, ac: 6, hn: 6 },
  { name: 'VEX',   kart: '#2b183c', suit: '#171322', helmet: '#542a75', skin: '#a050d0', style: 'spike',  sp: 7, ac: 2, hn: 6 },
  { name: 'FROST', kart: '#8fd5ed', suit: '#f3f6f8', helmet: '#243a5a', skin: '#f7fbff', style: 'band',   sp: 5, ac: 3, hn: 7 },
  { name: 'PERCY', kart: '#1680e8', suit: '#124f9c', helmet: '#202838', skin: '#f5f5f2', style: 'fin',    sp: 5, ac: 6, hn: 4 },
];

// Grand Prix points per finishing position (18 racers).
const GP_POINTS = [15, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0];

// ---------------------------------------------------------------------------
// Original courses. `pts` are control points on a square world map (closed
// loop); `size` and `roadW` optionally override the 1024 / 96 defaults.
// items/boosts/ice are fractions (0..1) along the path. water = [x,y,r] circles.
// ---------------------------------------------------------------------------
const TRACKS = [
  {
    name: 'PETAL PLAINS', sub: 'MUSHROOM CUP 1', deco: 'tree', music: 'music/petal-plains.mp3',
    pts: [[512,880],[280,850],[160,710],[170,500],[280,330],[460,250],[660,260],[800,360],[855,540],[770,710],[650,810]],
    road: '#8f8f9c', edge: '#f2e15a', ground: '#3fa83f', speck: '#359035',
    sky: { top: '#3f9fe0', bot: '#bfe6f8', kind: 'day' },
    fog: [0.72, 0.88, 0.96], voidC: [0.25, 0.66, 0.25],
    items: [0.18, 0.5, 0.78], boosts: [0.62], ice: [], water: []
  },
  {
    name: 'CORAL COVE', sub: 'MUSHROOM CUP 2', deco: 'palm',
    pts: [[512,880],[250,860],[130,700],[150,480],[290,330],[430,380],[520,290],[690,270],[840,400],[865,600],[760,760],[610,830]],
    road: '#9a8f7a', edge: '#ffffff', ground: '#e0c98a', speck: '#d8b878',
    sky: { top: '#ff8a50', bot: '#ffe8b0', kind: 'sunset' },
    fog: [1.0, 0.85, 0.6], voidC: [0.17, 0.5, 0.83],
    items: [0.2, 0.55, 0.8], boosts: [0.36], ice: [],
    water: [[512,540,125],[330,640,78],[690,620,58]]
  },
  {
    name: 'FROSTBYTE FIELDS', sub: 'STAR CUP 1', deco: 'pine',
    pts: [[512,900],[240,870],[140,720],[270,600],[170,450],[330,320],[512,430],[700,320],[850,450],[750,600],[880,720],[790,880]],
    road: '#7f8fa8', edge: '#e84d4d', ground: '#eef4fb', speck: '#d8e4f0',
    sky: { top: '#8fa8c8', bot: '#e8f0f8', kind: 'snow' },
    fog: [0.85, 0.9, 0.95], voidC: [0.93, 0.96, 0.98],
    items: [0.2, 0.5, 0.78], boosts: [], ice: [0.14, 0.33, 0.58, 0.84], water: []
  },
  {
    name: 'DUST DEVIL DUNES', sub: 'STAR CUP 2', deco: 'cactus',
    pts: [[512,910],[230,890],[105,710],[175,520],[115,340],[290,215],[512,175],[730,215],[905,340],[845,520],[915,710],[790,890]],
    road: '#7a6a58', edge: '#f0e8d8', ground: '#e0c98a', speck: '#d0b070',
    sky: { top: '#ff9a40', bot: '#fff0c8', kind: 'desert' },
    fog: [1.0, 0.9, 0.7], voidC: [0.88, 0.79, 0.54],
    items: [0.22, 0.52, 0.8], boosts: [0.5], ice: [], water: []
  },
  {
    name: 'NEON NEBULA WAY', sub: 'STAR CUP 3', deco: 'pillar', voidFall: true,
    pts: [[512,905],[255,875],[145,725],[225,560],[155,385],[315,240],[512,195],[705,240],[865,385],[795,560],[875,725],[765,875]],
    road: '#1c1c30', edge: '#27e6ff', ground: '#07071a', speck: '#101030',
    sky: { top: '#030312', bot: '#1a2a5a', kind: 'space' },
    fog: [0.03, 0.03, 0.1], voidC: [0.03, 0.03, 0.1],
    items: [0.25, 0.6, 0.85], boosts: [0.1, 0.3, 0.5, 0.7, 0.88], ice: [], water: []
  },
  {
    name: 'MOO MOO MEADOWS', sub: 'PASTURE CUP', deco: 'farm', size: 1536, roadW: 108,
    // Clockwise tracing of the supplied yellow route: lower start straight,
    // widened tree-island paddock, long near-vertical eastern lane, rounded top
    // hairpin, westbound central lane, asymmetric island hairpin and the long
    // lower-left return. The extra world scale keeps its lap substantially
    // longer than the original 1024-unit circuits.
    pts: [
      [420,1320],[520,1328],[650,1326],[760,1325],[850,1315],[895,1270],
      [885,1190],[875,1110],[920,1035],[1000,1020],[1095,1030],[1140,990],
      [1140,900],[1137,760],[1135,620],
      [1130,480],[1115,350],[1085,265],[1020,205],[930,175],[820,180],
      [745,215],[700,280],[680,370],[660,470],[625,550],[560,610],
      [480,640],[390,650],[310,640],[250,665],[220,715],[225,775],
      [260,830],[315,870],[350,930],[365,1010],[365,1090],[370,1180],
      [390,1260]
    ],
    // These two authored yellow polygons reproduce the broad, irregular road
    // sections that cannot be represented by a constant-width centreline.
    roadAreas: [
      { points: [[630,1345],[650,1288],[690,1225],[735,1160],[805,1098],[875,1038],[930,985],[995,958],[1068,968],[1130,1008],[1160,1075],[1160,1175],[1130,1255],[1065,1325],[970,1365],[835,1372],[730,1362]] },
      { points: [[215,610],[300,565],[400,555],[500,560],[610,515],[670,540],[650,610],[560,655],[470,700],[410,770],[335,850],[265,840],[220,785],[200,710]] }
    ],
    // Grass is stamped back over the enlarged yellow sections so these are
    // real off-road islands in both the renderer and the vehicle physics.
    roadIslands: [
      { x: 350, y: 720, points: [[276,695],[292,663],[326,647],[370,651],[405,676],[420,713],[409,750],[380,780],[338,790],[302,770],[281,738]] },
      { x: 800, y: 1214, rx: 61, ry: 58, rot: 0.12 },
      { x: 945, y: 1100, rx: 39, ry: 42, rot: -0.08 },
      { x: 1050, y: 1108, rx: 36, ry: 39, rot: 0.1 },
      // Unlike the three roundabouts above, this lower element continues into
      // the outside grass and therefore blocks any route beneath it.
      { x: 965, y: 1305, merged: true, points: [[905,1368],[906,1310],[918,1268],[944,1242],[973,1235],[1002,1248],[1020,1275],[1028,1320],[1028,1370]] }
    ],
    road: '#d9a43a', edge: '#7d4c23', ground: '#25a43a', speck: '#17862d',
    sky: { top: '#1689db', bot: '#c9efff', kind: 'farm' },
    fog: [0.72, 0.91, 0.99], voidC: [0.16, 0.64, 0.24],
    items: [0.105, 0.285, 0.475, 0.665, 0.855], boosts: [], ice: [],
    water: [[205,245,66]],
    mudPens: [[930,1432,176,76]],
    landmarks: [
      { x: 420, y: 1320, kind: 'farmStart', h: 1.0 },
      { x: 1240, y: 175, kind: 'farmstead', h: 1.42 },
      { x: 325, y: 1450, kind: 'farmWindmill', h: 0.86 }
    ],
    // Road cattle move laterally, giving the broad dirt road readable hazards;
    // pasture cattle reproduce the clustered groups shown around the map.
    cows: [
      { f: 0.205, offset: -12, range: 38, speed: 0.58, phase: 0.3, interactive: true, h: 1.0 },
      { f: 0.225, offset: 22, range: 26, speed: 0.47, phase: 2.4, interactive: true, h: 0.92 },
      { f: 0.650, offset: -8, range: 42, speed: 0.52, phase: 4.1, interactive: true, h: 1.04 },
      { f: 0.685, offset: 18, range: 28, speed: 0.43, phase: 1.2, interactive: true, h: 0.9 },
      { f: 0.825, offset: -16, range: 36, speed: 0.49, phase: 3.2, interactive: true, h: 1.0 },
      { x: 860, y: 1424, phase: 0.8, interactive: false, h: 0.88 },
      { x: 925, y: 1450, phase: 2.1, interactive: false, h: 0.95 },
      { x: 995, y: 1416, phase: 4.5, interactive: false, h: 0.9 },
      { x: 1045, y: 1460, phase: 5.4, interactive: false, h: 0.84 },
      { x: 510, y: 445, phase: 1.7, interactive: false, h: 0.9 },
      { x: 565, y: 470, phase: 3.6, interactive: false, h: 0.84 }
    ]
  },
];

// Item probability tables by race position (0 = leader ... 8 = last).
const ITEM_TYPES = ['mush', 'green', 'red', 'banana', 'star', 'zap'];
const ITEM_TABLE = [
  [['banana',35],['green',30],['mush',20],['red',10],['star',5]],
  [['banana',30],['green',30],['mush',20],['red',15],['star',5]],
  [['banana',22],['green',28],['mush',22],['red',18],['star',8],['zap',2]],
  [['banana',16],['green',24],['mush',24],['red',20],['star',11],['zap',5]],
  [['banana',12],['green',20],['mush',26],['red',20],['star',14],['zap',8]],
  [['banana',8],['green',14],['mush',26],['red',22],['star',18],['zap',12]],
  [['banana',5],['green',10],['mush',26],['red',22],['star',21],['zap',16]],
  [['banana',4],['green',7],['mush',25],['red',22],['star',23],['zap',19]],
  [['banana',3],['green',5],['mush',24],['red',22],['star',24],['zap',22]],
];

// rank is 0-based among `total` racers; scaled across the 9 table rows so the
// table works for any field size
function rollItem(rank, total) {
  const rows = ITEM_TABLE.length - 1;
  const idx = (total && total > 1) ? Math.round(rank * rows / (total - 1)) : 0;
  const table = ITEM_TABLE[U.clamp(idx, 0, rows)];
  let sum = 0;
  for (const e of table) sum += e[1];
  let r = Math.random() * sum;
  for (const e of table) { r -= e[1]; if (r <= 0) return e[0]; }
  return table[0][0];
}

// Championship deliberately removes the high-variance catch-up items. Passing
// still has tactical tools, but a precise driver is not erased by a global zap
// or long invincibility roll.
function rollCompetitiveItem(rank, total) {
  const ratio = total > 1 ? rank / (total - 1) : 0;
  const table = ratio < 0.25
    ? [['banana', 45], ['green', 35], ['mush', 20]]
    : ratio < 0.7
      ? [['banana', 25], ['green', 30], ['mush', 35], ['red', 10]]
      : [['banana', 15], ['green', 25], ['mush', 45], ['red', 15]];
  let r = Math.random() * table.reduce((sum, e) => sum + e[1], 0);
  for (const e of table) { r -= e[1]; if (r <= 0) return e[0]; }
  return 'mush';
}

const ITEM_NAMES = {
  mush: 'TURBO SHROOM', green: 'STRAIGHT SHELL', red: 'HOMING SHELL',
  banana: 'SLIP PEEL', star: 'POWER STAR', zap: 'STORM BOLT'
};

function timeTrialKey(trackIdx, charIdx) {
  const identity = typeof COURSE_CATALOG !== 'undefined'
    ? COURSE_CATALOG.identity(trackIdx) : 'builtin.' + trackIdx;
  return 'tkgp_tt_v2_' + identity + '_char_' + charIdx;
}
