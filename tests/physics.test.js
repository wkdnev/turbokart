'use strict';

// Headless balance/physics checks. No DOM, WebGL or third-party packages.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const context = vm.createContext({
  console,
  Math,
  U: {
    clamp: (v, a, b) => v < a ? a : (v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    wrapPI(a) {
      a = (a + Math.PI) % (2 * Math.PI);
      if (a < 0) a += 2 * Math.PI;
      return a - Math.PI;
    },
    rand: (a, b) => a + Math.random() * (b - a),
    dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1)
  },
  SURF: { ROAD: 0, OFF: 1, ICE: 2, WATER: 3, BOOST: 4, VOID: 5, WALL: 6 },
  AUDIO: { sfx() {} },
  INPUT: { rumble() {} }
});

for (const file of ['js/data.js', 'js/vehicle.js', 'js/racer.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}
vm.runInContext(`this.API = {
  CHARS, VEHICLE_SPECS, VEHICLE_BENCHMARKS, VEHICLE_BARS,
  VEHICLE_TUNING, buildVehicleSpec, benchmarkVehicle, Racer
};`, context);

const { CHARS, VEHICLE_SPECS, VEHICLE_BENCHMARKS, VEHICLE_BARS, buildVehicleSpec, benchmarkVehicle, Racer } = context.API;
const S = context.SURF;

function test(name, fn) {
  fn();
  console.log('PASS ' + name);
}

function makeTrack(surface) {
  return {
    n: 1000, size: 10000, checkpointIdx: [180, 380, 580, 780], sectorIdx: [333, 666],
    surfAt() { return surface; },
    sampleKartSurfaces() {
      return {
        primary: surface,
        offroad: surface === S.OFF ? 1 : 0,
        ice: surface === S.ICE ? 1 : 0,
        boost: surface === S.BOOST,
        tyres: [surface, surface, surface, surface]
      };
    },
    nearestIdx(x) { return Math.max(0, Math.min(999, Math.floor(x / 8))); },
    crossedForward(previous, current, target) { return previous < target && current >= target; },
    pt(i) { return [i * 8, 100]; },
    tangent() { return 0; }
  };
}

function makeRace(surface) {
  return {
    track: makeTrack(surface), running: true, time: 1, competitive: true,
    racers: [], aiInput() { return { up: true, down: false, left: false, right: false, item: false, drift: false }; },
    burst() {}, burstAt() {}, spark() {}, splash() {}, nearCam() { return false; }
  };
}

function run(racer, race, seconds, input) {
  const dt = 1 / 60;
  for (let i = 0; i < seconds / dt; i++) {
    race.time += dt;
    racer.step(dt, race, input);
  }
}

test('18 finite measured vehicle profiles', () => {
  assert.strictEqual(VEHICLE_SPECS.length, 18);
  assert(VEHICLE_BENCHMARKS.every(m => m.topSpeed > 0 && m.zeroToNinety > 0 && m.cornerRadius > 0));
  assert(VEHICLE_BARS.every(b => [b.speed, b.accel, b.handling].every(v => v >= 2.5 && v <= 7.5)));
});

test('roster has unique equal-budget profiles with no dominated racer', () => {
  assert(CHARS.every(c => c.sp + c.ac + c.hn === 15));
  assert.strictEqual(new Set(CHARS.map(c => `${c.sp}/${c.ac}/${c.hn}`)).size, CHARS.length);
  for (const a of CHARS) {
    const dominator = CHARS.find(b => b !== a && b.sp >= a.sp && b.ac >= a.ac && b.hn >= a.hn);
    assert.strictEqual(dominator, undefined, `${a.name} dominated by ${dominator && dominator.name}`);
  }
  for (let i = 0; i < VEHICLE_BENCHMARKS.length; i++) {
    const a = VEHICLE_BENCHMARKS[i];
    const dominator = VEHICLE_BENCHMARKS.find((b, j) => j !== i
      && b.topSpeed >= a.topSpeed
      && b.zeroToNinety <= a.zeroToNinety
      && b.cornerRadius <= a.cornerRadius);
    assert.strictEqual(dominator, undefined, `${CHARS[i].name} is dominated in measured outcomes`);
  }
});

test('visible ratings monotonically change measured outcomes', () => {
  const lowSpeed = benchmarkVehicle(buildVehicleSpec({ sp: 2, ac: 5, hn: 5 }));
  const highSpeed = benchmarkVehicle(buildVehicleSpec({ sp: 7, ac: 5, hn: 5 }));
  const lowAccel = benchmarkVehicle(buildVehicleSpec({ sp: 5, ac: 2, hn: 5 }));
  const highAccel = benchmarkVehicle(buildVehicleSpec({ sp: 5, ac: 7, hn: 5 }));
  const lowHandling = benchmarkVehicle(buildVehicleSpec({ sp: 5, ac: 5, hn: 2 }));
  const highHandling = benchmarkVehicle(buildVehicleSpec({ sp: 5, ac: 5, hn: 7 }));
  assert(highSpeed.topSpeed > lowSpeed.topSpeed);
  assert(highAccel.zeroToNinety < lowAccel.zeroToNinety);
  assert(highHandling.cornerRadius < lowHandling.cornerRadius);
});

test('straight-line acceleration approaches the measured top speed', () => {
  const racer = new Racer(0, true, 0), race = makeRace(S.ROAD);
  racer.reset(100, 100, 0); racer.idx = 0;
  run(racer, race, 8, { up: true, down: false, left: false, right: false, item: false, drift: false });
  assert(racer.speed > racer.top * 0.9 && racer.speed <= racer.top * 1.01);
});

test('wheel animation phase follows forward and reverse travel', () => {
  const racer = new Racer(0, true, 0), race = makeRace(S.ROAD);
  racer.reset(100, 100, 0); racer.idx = 0; racer.speed = 80;
  run(racer, race, 0.2, { up: false, down: false, left: false, right: false, item: false, drift: false });
  assert(racer.wheelPhase > 0);
  racer.wheelPhase = 0; racer.speed = -30;
  run(racer, race, 0.1, { up: false, down: false, left: false, right: false, item: false, drift: false });
  assert(racer.wheelPhase < 0);
});

test('cornering scrubs more speed than coasting straight', () => {
  const straight = new Racer(0, true, 0), turning = new Racer(0, true, 0);
  const raceA = makeRace(S.ROAD), raceB = makeRace(S.ROAD);
  for (const r of [straight, turning]) { r.reset(100, 100, 0); r.idx = 0; r.speed = r.top * 0.9; }
  run(straight, raceA, 1, { up: false, down: false, left: false, right: false, item: false, drift: false });
  run(turning, raceB, 1, { up: false, down: false, left: false, right: true, item: false, drift: false });
  assert(turning.speed < straight.speed - 1, `${turning.speed} vs ${straight.speed}`);
});

test('boost does not cancel the off-road penalty', () => {
  const road = new Racer(0, true, 0), grass = new Racer(0, true, 0);
  const raceA = makeRace(S.ROAD), raceB = makeRace(S.OFF);
  for (const r of [road, grass]) { r.reset(100, 100, 0); r.idx = 0; r.boostT = 10; }
  const up = { up: true, down: false, left: false, right: false, item: false, drift: false };
  run(road, raceA, 4, up); run(grass, raceB, 4, up);
  assert(grass.speed < road.speed * 0.65, `${grass.speed} vs ${road.speed}`);
});

test('lightning spins in place without changing the racing-line heading', () => {
  const racer = new Racer(0, true, 0), race = makeRace(S.ROAD);
  racer.reset(100, 100, 0.42);
  racer.idx = 0;
  racer.speed = 150;
  racer.lateralSpeed = 35;
  racer.svx = 80;
  racer.svy = -40;
  const x = racer.x, y = racer.y, angle = racer.angle;
  assert(racer.lightningHit());
  assert.strictEqual(racer.speed, 87, 'lightning should retain 58% of forward speed');
  run(racer, race, 0.65, { up: true, down: false, left: false, right: true, item: false, drift: false });
  assert.strictEqual(racer.x, x, 'lightning spin must not push the kart sideways');
  assert.strictEqual(racer.y, y, 'lightning spin must not move the kart off its line');
  assert.strictEqual(racer.angle, angle, 'lightning spin must preserve the physical heading');
  assert.strictEqual(racer.lateralSpeed, 0);
  assert.strictEqual(racer.svx, 0);
  assert.strictEqual(racer.svy, 0);
});

test('dirty drift cannot award a mini-turbo', () => {
  const racer = new Racer(0, true, 0), race = makeRace(S.OFF);
  racer.drifting = true; racer.driftClean = false; racer.charge = 2; racer.boostT = 0;
  racer.endDrift(race);
  assert.strictEqual(racer.boostT, 0);
});

test('clean countersteered drift can earn a mini-turbo', () => {
  const racer = new Racer(0, true, 0), race = makeRace(S.ROAD);
  racer.reset(100, 100, 0); racer.idx = 0; racer.speed = racer.top * 0.9;
  racer.drifting = true; racer.driftDir = 1; racer.driftKeyHeld = true; racer.driftClean = true;
  run(racer, race, 2.2, { up: true, down: false, left: true, right: false, item: false, drift: true });
  assert(racer.charge >= 0.65, `charge ${racer.charge}, quality ${racer.driftQuality}`);
  racer.endDrift(race);
  assert(racer.boostT > 0);
});

console.log('All physics tests passed.');
