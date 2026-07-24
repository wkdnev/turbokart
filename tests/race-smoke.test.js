'use strict';

// Runs complete races through the real generated tracks and AI using a no-op
// canvas. This catches checkpoint, recovery and handling regressions in Node.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

function fakeGradient() { return { addColorStop() {} }; }
function fakeContext() {
  return new Proxy({}, {
    get(target, key) {
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return fakeGradient;
      if (!(key in target)) target[key] = function () {};
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; }
  });
}
function fakeCanvas() {
  return { width: 1, height: 1, getContext: () => fakeContext() };
}

const storage = new Map();
let randomSeed = 0xC0FFEE;
const seededMath = Object.create(Math);
seededMath.random = () => {
  randomSeed += 0x6D2B79F5;
  let t = randomSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const context = vm.createContext({
  console, Math: seededMath,
  document: { createElement: () => fakeCanvas() },
  localStorage: {
    getItem: k => storage.has(k) ? storage.get(k) : null,
    setItem: (k, v) => storage.set(k, String(v))
  },
  SPR: { shade: hex => hex, decos: { tree: {}, palm: {}, pine: {}, cactus: {}, pillar: {} } },
  MODE7: { FOCAL: 100, setMap() {} },
  AUDIO: { engineStart() {}, engineSet() {}, sfx() {} },
  INPUT: { rumble() {} }
});

for (const file of ['js/util.js', 'js/data.js', 'js/kart-modules.js', 'js/vehicle.js', 'js/track.js', 'js/racer.js', 'js/race.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}
vm.runInContext('this.API = { Race, CHARS, TRACKS, timeTrialKey };', context);
const { Race, CHARS, TRACKS, timeTrialKey } = context.API;
const idle = { up: false, down: false, left: false, right: false, item: false, drift: false };

// Install loaded-image stand-ins so the authored modular draw path can run in
// Node without a browser image decoder.
const imageStub = { complete: true, naturalWidth: 104, naturalHeight: 88, width: 104, height: 88 };
context.SPR.shadow = imageStub;
context.SPR.KART_DIRS = [[0,0],[1,0],[2,0],[3,0],[0,0],[3,1],[2,1],[1,1]];
context.SPR.karts = CHARS.map(() => ({ frames: [imageStub,imageStub,imageStub,imageStub], white: [imageStub,imageStub,imageStub,imageStub] }));
const modularCharacters = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
context.SPR.modularSpec = charIndex => modularCharacters.has(charIndex)
  ? { directions: 16, playerFrameStart: 0.38, playerTurnFrames: 1.15, playerDriftFrames: 2 }
  : null;
context.SPR.authoredKartFrame = charIndex => modularCharacters.has(charIndex) ? imageStub : null;
context.SPR.authoredRacerLayers = (charIndex, frameIndex) => modularCharacters.has(charIndex) ? {
  combined: imageStub, kart: imageStub, driver: imageStub, frameIndex,
  visual: { driver: ({ 0: 'cherky', 1: 'callie', 2: 'nova', 3: 'trix', 4: 'grom', 5: 'penny', 6: 'zed', 7: 'mochi', 8: 'bolt', 9: 'fang', 10: 'luna', 11: 'rex', 12: 'jazz', 13: 'orbit', 14: 'pip', 15: 'vex', 16: 'frost', 17: 'percy' })[charIndex], renderCombined: charIndex !== 17 },
  driverSpec: { headCrop: [0.3, 0, 0.4, 0.48], headShift: 0.014 },
  sockets: {
    ground: 0.84,
    exhaust: [[0.43,0.82,0,0.11],[0.56,0.82,0,0.11]],
    wheels: [[0.17,0.70,0.16,0.34],[0.83,0.70,0.16,0.34]],
    power: [0.5,0.38]
  }
} : null;

for (let trackIdx = 0; trackIdx < TRACKS.length; trackIdx++) {
  const order = CHARS.map((_, i) => i);
  const race = new Race({ startPressed: false }, { mode: 'champ', trackIdx, playerChar: 0, gridOrder: order });
  race.player.autoPilot = true;
  let steps = 0;
  while (!race.done && steps < 60 * 360) {
    race.step(1 / 60, idle);
    steps++;
  }
  assert(race.done, `${TRACKS[trackIdx].name} did not finish`);
  assert(race.player.finished, `${TRACKS[trackIdx].name} player did not finish`);
  assert(race.player.lapTimes.length >= 3, `${TRACKS[trackIdx].name} missing laps`);
  assert(race.player.sectorTimes.length >= 9, `${TRACKS[trackIdx].name} missing sectors`);
  console.log(`PASS ${TRACKS[trackIdx].name} ${race.player.finishTime.toFixed(2)}s`);
}

console.log('All generated-track race smoke tests passed.');

// The farm's moving cattle are readable, recoverable obstacles: contact slows
// and spins the kart without adding a sideways impulse or changing its heading.
{
  const farmIdx = TRACKS.findIndex(track => track.deco === 'farm');
  const cowRace = new Race({ startPressed: false }, { mode: 'vs', trackIdx: farmIdx, playerChar: 0, gridOrder: [0] });
  cowRace.running = true;
  const cow = cowRace.track.animals.find(animal => animal.interactive);
  cowRace.stepCourseHazards(1 / 60);
  cowRace.player.x = cow.x;
  cowRace.player.y = cow.y;
  cowRace.player.speed = 100;
  cowRace.player.lateralSpeed = 12;
  cowRace.player.svx = 18;
  cowRace.player.svy = -8;
  const angle = cowRace.player.angle;
  cowRace.stepCourseHazards(0);
  assert(cowRace.player.spinT > 0, 'cattle contact must trigger a short spin');
  assert(cowRace.player.speed < 60, 'cattle contact must noticeably slow the kart');
  assert(cowRace.player.lateralSpeed < 5, 'cattle contact must sharply damp lateral sliding');
  assert.strictEqual(cowRace.player.svx, 18, 'cattle contact must not add a sideways impulse');
  assert.strictEqual(cowRace.player.svy, -8, 'cattle contact must not add a sideways impulse');
  assert.strictEqual(cowRace.player.angle, angle, 'cattle contact must preserve the road-facing heading');
  assert(cow.startleT > 0, 'hit cattle should visibly react');
  console.log('PASS controlled cattle contact');
}

// Storm Bolt is a controlled global slowdown: victims spin visually in place,
// keep their physical heading, then recover under the existing shrink penalty.
{
  const zapRace = new Race({ startPressed: false }, { mode: 'vs', trackIdx: 0, playerChar: 0, gridOrder: [0, 1] });
  zapRace.running = true;
  const victim = zapRace.racers[1];
  victim.speed = 100;
  victim.lateralSpeed = 20;
  victim.svx = 60; victim.svy = -30;
  const before = { x: victim.x, y: victim.y, angle: victim.angle };
  zapRace.zap(zapRace.player);
  assert.strictEqual(victim.spinInPlace, true);
  assert.strictEqual(victim.shrinkT, 7);
  assert(Math.abs(victim.speed - 58) < 1e-9);
  for (let i = 0; i < 40; i++) victim.step(1 / 60, zapRace, idle);
  assert.strictEqual(victim.x, before.x, 'Storm Bolt must not throw victims sideways');
  assert.strictEqual(victim.y, before.y, 'Storm Bolt must not move victims off the road');
  assert.strictEqual(victim.angle, before.angle, 'Storm Bolt must preserve victims\' racing-line heading');
  console.log('PASS controlled Storm Bolt slowdown');
}

// BOLT's wand animation is a visual treatment of the existing Storm Bolt
// item; it must trigger the normal global effect rather than a free power.
{
  const wizardRace = new Race({ startPressed: false }, { mode: 'vs', trackIdx: 0, playerChar: 8, gridOrder: [8, 0] });
  wizardRace.running = true;
  const bolt = wizardRace.player, victim = wizardRace.racers[1];
  bolt.item = 'zap';
  victim.speed = 100;
  bolt.useItem(wizardRace);
  assert.strictEqual(bolt.item, null);
  assert.strictEqual(bolt.castT, 0.55, 'BOLT must visibly cast the Storm Bolt from his wand');
  assert.strictEqual(victim.shrinkT, 7, 'BOLT must use the balanced shared Storm Bolt effect');
  console.log('PASS BOLT wand-cast Storm Bolt');
}

for (const charIndex of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]) {
  const modularRace = new Race({ startPressed: false }, { mode: 'vs', trackIdx: 0, playerChar: charIndex, gridOrder: [charIndex] });
  modularRace.player.boostT = 1;
  modularRace.player.starT = 1;
  if (charIndex === 8) modularRace.player.castT = 0.4;
  modularRace.player.steerVis = 0.6;
  const modularContext = fakeContext();
  let modularDraws = 0;
  const modularTranslations = [];
  const modularScales = [];
  modularContext.drawImage = () => { modularDraws++; };
  modularContext.translate = (x, y) => { modularTranslations.push([x, y]); };
  modularContext.scale = (x, y) => { modularScales.push([x, y]); };
  assert.doesNotThrow(() => modularRace.drawKartSprite(modularContext, modularRace.player, { sx: 320, sy: 260, scale: 2 }));
  assert(modularDraws >= (charIndex === 17 ? 7 : 4), `${CHARS[charIndex].name} steering should crossfade adjacent modular views`);
  assert(modularTranslations[0][1] > 252, `${CHARS[charIndex].name} should use its tyre-contact ground anchor`);
  assert(!modularScales.some(([x]) => x < 0), 'positive chase-view steering must show the right-turn frames');
  modularRace.player.steerVis = -0.6;
  assert.doesNotThrow(() => modularRace.drawKartSprite(modularContext, modularRace.player, { sx: 320, sy: 260, scale: 2 }));
  assert(modularScales.some(([x]) => x < 0), 'negative chase-view steering must mirror to the left-turn frames');

  modularRace.player.starT = 0;
  modularRace.player.boostT = 0;
  modularRace.player.steerVis = 0.2;
  const minorContext = fakeContext();
  let minorDraws = 0, minorRotations = 0, minorMirrors = 0;
  minorContext.drawImage = () => { minorDraws++; };
  minorContext.rotate = () => { minorRotations++; };
  minorContext.scale = x => { if (x < 0) minorMirrors++; };
  assert.doesNotThrow(() => modularRace.drawKartSprite(minorContext, modularRace.player, { sx: 320, sy: 260, scale: 2 }));
  assert(minorDraws >= 6, `minor steering should redraw ${CHARS[charIndex].name}'s separated head region`);
  assert.strictEqual(minorRotations, 0, 'minor steering must not roll the kart body');
  assert.strictEqual(minorMirrors, 0, 'minor steering must keep the rear kart frame fixed');
  console.log(`PASS ${CHARS[charIndex].name} modular steering/boost/star render`);
}

// The live speed display sits immediately to the right of the item window and
// reports total ground speed, including lateral movement during a drift.
{
  const hudRace = new Race({ startPressed: false }, { mode: 'tt', trackIdx: 0, playerChar: 0, gridOrder: [0] });
  hudRace.player.item = null;
  hudRace.player.speed = 120;
  hudRace.player.lateralSpeed = 50;
  const labels = [];
  context.SPR.txt = (g, value, x, y, options) => labels.push({ value, x, y, options });
  assert.doesNotThrow(() => hudRace.renderHUD(fakeContext()));
  const speedLabel = labels.find(label => label.value === 'SPEED');
  const speedValue = labels.find(label => label.value === '130');
  assert(speedLabel && speedLabel.x > 46, 'speed label must be positioned to the right of the item box');
  assert(speedValue && speedValue.x > speedLabel.x, 'speed readout must use the kart ground-velocity magnitude');
  console.log('PASS live HUD speed readout');
}

// Time Trial captures a compact replay and loads it as the next run's ghost.
const tt = new Race({ startPressed: false }, { mode: 'tt', trackIdx: 0, playerChar: 0, gridOrder: [0] });
tt.player.autoPilot = true;
let ttSteps = 0;
while (!tt.done && ttSteps < 60 * 360) { tt.step(1 / 60, idle); ttSteps++; }
assert(tt.player.finished && tt.ghostSamples.length > 20, 'time-trial replay was not captured');
storage.set(timeTrialKey(0, 0), JSON.stringify({ total: tt.player.finishTime, ghost: tt.ghostSamples }));
const replay = new Race({ startPressed: false }, { mode: 'tt', trackIdx: 0, playerChar: 0, gridOrder: [0] });
replay.time = 1; replay.running = true;
assert(replay.ghostPose(), 'saved ghost did not load');
console.log('PASS TIME TRIAL ghost capture/load');
