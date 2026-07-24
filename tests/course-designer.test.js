'use strict';

const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const Core = require('../course-format/course-core.js');

const course = Core.newCourse({ title: 'ROUNDABOUT TEST', size: 1024, theme: 'pasture' });
course.route.defaultWidth = 108;
course.areas.push(
  { id: 'area.plaza', operation: 'add', surface: 'road', shape: { type: 'polygon', points: [[370,420],[650,420],[670,650],[350,650]] } },
  { id: 'area.island.a', operation: 'replace', surface: 'offroad', shape: { type: 'ellipse', x: 450, y: 520, rx: 42, ry: 36, rotation: 0 } },
  { id: 'area.island.b', operation: 'replace', surface: 'offroad', shape: { type: 'ellipse', x: 565, y: 530, rx: 36, ry: 34, rotation: 0 } },
  { id: 'area.water', operation: 'replace', surface: 'water', shape: { type: 'ellipse', x: 200, y: 200, rx: 25, ry: 25, rotation: 0 } }
);
course.assets.push({
  id: 'asset.test-tree', label: 'Test Tree', kind: 'custom',
  dataUrl: 'data:image/png;base64,iVBORw0KGgo=', bytes: 8,
  pixelSize: { width: 16, height: 16 }, worldSize: { width: 22, height: 31 }, anchor: { x: 0.5, y: 1 }
});
course.placements.push(
  { id: 'placement.builtin', assetId: 'builtin.tree', x: 100, y: 100, scale: 1, rotation: 0, layer: 'scenery' },
  { id: 'placement.custom', assetId: 'asset.test-tree', x: 140, y: 110, scale: 1.2, rotation: 0, layer: 'scenery' }
);

const report = Core.validate(course);
assert(report.valid, report.issues.map(x => x.message).join(' '));
const obstructed = Core.clone(course);
const start = obstructed.route.nodes[0];
obstructed.areas.push({ id: 'area.bad-island', operation: 'replace', surface: 'offroad', shape: { type: 'ellipse', x: start.x, y: start.y, rx: 40, ry: 40, rotation: 0 } });
const obstructedReport = Core.validate(obstructed);
assert(!obstructedReport.valid && obstructedReport.issues.some(x => x.code === 'route.surface-obstruction'),
  'validation must reject an island crossing the canonical racing line');
const pkg = Core.createPackage(course);
assert.strictEqual(Core.safeParse(JSON.stringify(pkg)).courseId, course.id);
const runtime = Core.toRuntimeDefinition(pkg);
assert.strictEqual(runtime.roadAreas.length, 1);
assert.strictEqual(runtime.roadIslands.length, 2);
assert.strictEqual(runtime.surfaceAreas.length, 1);
assert.strictEqual(runtime.decorations.length, 2);
assert.strictEqual(runtime.customAssets.length, 1);
console.log('PASS course format, obstruction validation, package round-trip and runtime conversion');

const storage = new Map([[Core.STORAGE_KEY, JSON.stringify([pkg])]]);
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
class FakeImage { constructor() { this.complete = true; this.naturalWidth = 16; this.naturalHeight = 16; } }

const context = vm.createContext({
  console, Math, Image: FakeImage, BroadcastChannel: undefined,
  document: { createElement: () => canvas(), getElementById: () => null },
  localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, String(v)) },
  SPR: { shade: hex => hex, decos: { tree: {} } },
  MODE7: { W: 640, H: 360, HORIZON: 144, FOCAL: 168, setMap() {} },
  AUDIO: { engineStart() {}, engineSet() {}, sfx() {} }, INPUT: { rumble() {} }
});

for (const file of [
  'js/util.js', 'course-format/course-core.js', 'js/data.js', 'js/custom-courses.js',
  'js/kart-modules.js', 'js/vehicle.js', 'js/track.js', 'js/racer.js', 'js/race.js'
]) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });

vm.runInContext('this.API = { CourseCore, COURSE_CATALOG, Track, Race, CHARS, SURF };', context);
const API = context.API;
assert.strictEqual(API.COURSE_CATALOG.count(), 7);
assert.strictEqual(API.COURSE_CATALOG.get(6).source, 'local');
const track = new API.Track(6);
assert.strictEqual(track.identity, course.id);
assert.strictEqual(track.decos.length, 2);
assert.strictEqual(track.surfAt(450, 520), API.SURF.OFF);
assert.strictEqual(track.surfAt(565, 530), API.SURF.OFF);
assert.strictEqual(track.surfAt(510, 620), API.SURF.ROAD);
assert.strictEqual(track.surfAt(200, 200), API.SURF.WATER);
assert(track.assetDescriptors['asset.test-tree']);
console.log('PASS custom catalogue, surface compilation and 2D asset registry');

const order = API.CHARS.map((_, i) => i);
const race = new API.Race({ startPressed: false }, { mode: 'champ', trackIdx: 6, playerChar: 0, gridOrder: order });
race.player.autoPilot = true;
const idle = { up: false, down: false, left: false, right: false, item: false, drift: false };
let steps = 0;
while (!race.done && steps < 60 * 300) { race.step(1 / 60, idle); steps++; }
assert(race.done, 'custom-course AI race did not finish');
assert(race.player.finished, 'custom-course player did not finish');
assert(race.player.lapTimes.length >= 3, 'custom course did not record three laps');
console.log(`PASS custom-course three-lap race ${race.player.finishTime.toFixed(2)}s`);
console.log('All Course Designer integration tests passed.');
