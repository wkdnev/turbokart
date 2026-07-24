'use strict';

// Exercises every procedural sprite, landmark and track texture drawing path
// without requiring a browser or WebGL implementation.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

function gradient() { return { addColorStop() {} }; }
function context2d() {
  return new Proxy({}, {
    get(target, key) {
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient;
      if (key === 'measureText') return () => ({ width: 10 });
      if (!(key in target)) target[key] = function () {};
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}
function canvas() { return { width: 1, height: 1, getContext: () => context2d() }; }
class FakeImage { constructor() { this.complete = false; this.naturalWidth = 0; } }

const context = vm.createContext({
  console, Math, Image: FakeImage,
  document: { createElement: () => canvas() },
  MODE7: { W: 640, HORIZON: 144 }
});
for (const file of ['js/util.js', 'js/data.js', 'js/kart-modules.js', 'js/vehicle.js', 'js/sprites.js', 'js/track.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}
vm.runInContext('SPR.build(); this.API = { SPR, Track, TRACKS, CHARS, DRIVER_MODULES, KART_MODULES, RACER_VISUALS };', context);
const { SPR, Track, TRACKS, CHARS, DRIVER_MODULES, KART_MODULES, RACER_VISUALS } = context.API;

assert.strictEqual(SPR.karts.length, 18);
assert(SPR.karts.every(k => k.frames.length === 4 && k.white.length === 4));
assert(['tree','palm','pine','cactus','pillar','flowerbed','coral','crystal','skull','beacon',
  'farmTree','farmFence','hay','farmCrate','farmFlowers','farmBush','farmPicnic','cow'].every(k => SPR.decos[k]));
assert(['windmill','lighthouse','observatory','temple','portal','farmstead','farmWindmill','farmStart'].every(k => SPR.landmarks[k]));
assert(SPR.external.petalWindmill, 'authored Petal Plains asset was not registered');
assert(SPR.external.mooMooFarmstead, 'authored farmstead asset was not registered');
assert(SPR.external.mooMooCow, 'authored cow asset was not registered');
assert.strictEqual(CHARS[1].name, 'CALLIE');
assert(!CHARS.some(ch => ch.name === 'BLAZE'), 'Blaze should be replaced by Callie');
assert.strictEqual(CHARS[17].name, 'PERCY');
assert(!CHARS.some(ch => ch.name === 'SLATE'), 'Slate should be replaced by Percy');
assert.strictEqual(CHARS[2].name, 'NOVA');
assert.strictEqual(CHARS[3].name, 'TRIX');
assert.strictEqual(CHARS[4].name, 'GROM');
assert.strictEqual(CHARS[5].name, 'PENNY');
assert.strictEqual(CHARS[6].name, 'ZED');
assert.strictEqual(CHARS[7].name, 'MOCHI');
assert.strictEqual(CHARS[8].name, 'BOLT');
assert.strictEqual(CHARS[9].name, 'FANG');
assert.strictEqual(CHARS[10].name, 'LUNA');
assert.strictEqual(CHARS[11].name, 'REX');
assert.strictEqual(CHARS[12].name, 'JAZZ');
assert.strictEqual(CHARS[13].name, 'ORBIT');
assert.strictEqual(CHARS[14].name, 'PIP');
assert.strictEqual(CHARS[15].name, 'VEX');
assert.strictEqual(CHARS[16].name, 'FROST');
for (const racer of [
  { name: 'Cherky', charIndex: 0, root: 'assets/karts/cherky/modular-v5', alias: SPR.external.cherkyFrames },
  { name: 'Callie', charIndex: 1, root: 'assets/karts/callie/modular-v3', alias: SPR.external.callieFrames },
  { name: 'NOVA', charIndex: 2, root: 'assets/karts/nova/modular-v1', alias: SPR.external.novaFrames },
  { name: 'TRIX', charIndex: 3, root: 'assets/karts/trix/modular-v1', alias: SPR.external.trixFrames },
  { name: 'GROM', charIndex: 4, root: 'assets/karts/grom/modular-v1', alias: SPR.external.gromFrames },
  { name: 'PENNY', charIndex: 5, root: 'assets/karts/penny/modular-v1', alias: SPR.external.pennyFrames },
  { name: 'ZED', charIndex: 6, root: 'assets/karts/zed/modular-v1', alias: SPR.external.zedFrames },
  { name: 'MOCHI', charIndex: 7, root: 'assets/karts/mochi/modular-v1', alias: SPR.external.mochiFrames },
  { name: 'BOLT', charIndex: 8, root: 'assets/karts/bolt/modular-v1', alias: SPR.external.boltFrames },
  { name: 'FANG', charIndex: 9, root: 'assets/karts/fang/modular-v1', alias: SPR.external.fangFrames },
  { name: 'LUNA', charIndex: 10, root: 'assets/karts/luna/modular-v1', alias: SPR.external.lunaFrames },
  { name: 'REX', charIndex: 11, root: 'assets/karts/rex/modular-v1', alias: SPR.external.rexFrames },
  { name: 'JAZZ', charIndex: 12, root: 'assets/karts/jazz/modular-v1', alias: SPR.external.jazzFrames },
  { name: 'ORBIT', charIndex: 13, root: 'assets/karts/orbit/modular-v1', alias: SPR.external.orbitFrames },
  { name: 'PIP', charIndex: 14, root: 'assets/karts/pip/modular-v1', alias: SPR.external.pipFrames },
  { name: 'VEX', charIndex: 15, root: 'assets/karts/vex/modular-v1', alias: SPR.external.vexFrames },
  { name: 'FROST', charIndex: 16, root: 'assets/karts/frost/modular-v1', alias: SPR.external.frostFrames },
  { name: 'Percy', charIndex: 17, root: 'assets/karts/percy/modular-v2/frames', alias: SPR.external.percyFrames }
]) {
  const modular = SPR.external.modularRacers[racer.charIndex];
  const visual = RACER_VISUALS[racer.charIndex];
  const percySteering = RACER_VISUALS[17];
  assert(modular, `${racer.name} modular visual was not registered`);
  assert.strictEqual(visual.directions, 16);
  if (racer.charIndex !== 17) {
    assert.strictEqual(visual.renderCombined, true, `${racer.name} must preserve the authored Percy-matched silhouette`);
  }
  for (const key of ['playerFrameStart', 'playerTurnFrames', 'playerDriftFrames']) {
    assert.strictEqual(visual[key], percySteering[key], `${racer.name} must use Percy's ${key}`);
  }
  assert.strictEqual(racer.alias, modular.combined, `${racer.name} named frame alias must remain stable`);
  assert.strictEqual(DRIVER_MODULES[visual.driver].headCrop.length, 4);
  for (const [layer, frames] of [
    ['combined', modular.combined], ['kart', modular.kart], ['driver', modular.driver]
  ]) {
    assert.strictEqual(frames.length, 9, `${racer.name} ${layer} must register nine half-turn views`);
    for (let i = 0; i < 9; i++) {
      const path = `${racer.root}/${layer}/frame-${i}.png`;
      assert(fs.existsSync(path), `missing ${racer.name} ${layer} frame ${i}`);
      const png = fs.readFileSync(path);
      assert.strictEqual(png.readUInt32BE(16), 104, `${racer.name} ${layer} frame ${i} must match default kart width`);
      assert.strictEqual(png.readUInt32BE(20), 88, `${racer.name} ${layer} frame ${i} must match default kart height`);
    }
  }
  const kart = KART_MODULES[visual.kart];
  const percyGround = KART_MODULES.percyBlue.sockets.map(frame => frame.ground);
  assert.strictEqual(kart.sockets.length, 9);
  assert(kart.sockets.every(frame => frame.ground > 0.6 && frame.ground < 0.95));
  assert.deepStrictEqual(Array.from(kart.sockets, frame => frame.ground), Array.from(percyGround),
    `${racer.name} must use Percy's proven tyre-contact anchors`);
  assert.strictEqual(kart.sockets[0].wheels.length, 2);
  assert(kart.sockets.some(frame => frame.exhaust.length > 0));
}

for (let i = 0; i < TRACKS.length; i++) {
  const track = new Track(i);
  assert(track.landmarks.length >= 1);
  assert(track.decos.length > 46, `${TRACKS[i].name} lacks secondary props`);
  if (TRACKS[i].deco === 'farm') {
    assert(track.size > 1024, 'farm course must use the long-map architecture');
    assert(track.roadW > 96, 'farm course needs a wider passing surface for moving cattle');
    assert(track.totalLen > 3300, 'farm course must be substantially longer than the original courses');
    assert.strictEqual(track.boxes.length, 20, 'farm course must space item rows across its longer lap');
    assert.strictEqual(track.def.roadAreas.length, 2, 'farm course must preserve both widened yellow road regions');
    assert.strictEqual(track.def.roadIslands.length, 5,
      'farm course must preserve the western island plus the four lower-right green elements');
    assert.strictEqual(track.def.roadIslands.filter(island => island.merged).length, 1,
      'one lower-right green element must merge into the outside verge');
    assert(track.def.roadIslands.every(island => track.surfAt(island.x, island.y) === 1),
      'green road islands must be physical off-road surfaces');
    assert([[800,1325],[800,1135],[880,1260],[998,1104],[970,1020],[945,1160],[1080,1300],[1100,1180]]
      .every(([x, y]) => track.surfAt(x, y) === 0),
      'the lower-right roundabouts must retain multiple driveable branches');
    assert(track.surfAt(965, 1360) === 1,
      'the merged lower peninsula must prevent an invalid route underneath it');
    assert(track.landmarks.length >= 2, 'farm course is missing mapped landmarks');
    assert(track.animals.length >= 10, 'farm course is missing cattle groups');
    assert(track.animals.some(cow => cow.interactive), 'farm course needs moving cattle hazards');
    assert(track.decos.every(deco => track.surfAt(deco.x, deco.y) === 1),
      'farm scenery must stay behind the fence and off the racing surface');
  }
  assert(track.map && track.sky);
  console.log(`PASS ${TRACKS[i].name} graphics`);
}
console.log('All graphics smoke tests passed.');
