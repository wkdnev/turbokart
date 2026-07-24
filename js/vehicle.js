'use strict';

// Vehicle tuning is kept separate from characters, race rules and rendering so
// every number can be benchmarked without constructing a Race or a canvas.
const VEHICLE_TUNING = Object.freeze({
  topBase: 132,
  topPerPoint: 6,
  accelBase: 65,
  accelPerPoint: 8,
  steerBase: 1.55,
  steerPerPoint: 0.17,
  gripBase: 240,
  gripPerPoint: 22,
  responseBase: 6,
  responsePerPoint: 0.65,
  brakeDecel: 220,
  coastDrag: 27,
  offroadTop: 0.44,
  offroadAccel: 0.54,
  offroadGrip: 0.58,
  iceGrip: 0.48,
  boostTop: 1.34,
  boostAccel: 2.45,
  driftGrip: 0.43
});

function buildVehicleSpec(ch) {
  return Object.freeze({
    topSpeed: VEHICLE_TUNING.topBase + ch.sp * VEHICLE_TUNING.topPerPoint,
    engineAccel: VEHICLE_TUNING.accelBase + ch.ac * VEHICLE_TUNING.accelPerPoint,
    steerRate: VEHICLE_TUNING.steerBase + ch.hn * VEHICLE_TUNING.steerPerPoint,
    lateralGrip: VEHICLE_TUNING.gripBase + ch.hn * VEHICLE_TUNING.gripPerPoint,
    steerResponse: VEHICLE_TUNING.responseBase + ch.hn * VEHICLE_TUNING.responsePerPoint,
    brakeDecel: VEHICLE_TUNING.brakeDecel,
    coastDrag: VEHICLE_TUNING.coastDrag,
    // Fast, low-handling karts are slightly harder to shove; this is derived
    // from the visible ratings rather than being an undisclosed fourth stat.
    mass: 1 + (ch.sp - ch.hn) * 0.045
  });
}

// Engine force tapers near terminal speed instead of accelerating at a constant
// rate into a hard cap.  The same helper powers gameplay and benchmarks.
function vehicleDriveAccel(spec, speed, topSpeed, accelMul) {
  const ratio = Math.abs(speed) / Math.max(1, topSpeed);
  const curve = Math.max(0.16, 1 - ratio * ratio);
  return spec.engineAccel * (accelMul || 1) * curve;
}

function benchmarkVehicle(spec) {
  const dt = 1 / 240;
  let speed = 0, time = 0;
  const target = spec.topSpeed * 0.9;
  while (speed < target && time < 20) {
    speed = Math.min(spec.topSpeed, speed + vehicleDriveAccel(spec, speed, spec.topSpeed, 1) * dt);
    time += dt;
  }
  const cornerSpeed = spec.topSpeed * 0.8;
  const gripRadius = cornerSpeed * cornerSpeed / spec.lateralGrip;
  const steerRadius = cornerSpeed / (spec.steerRate * 0.88);
  return Object.freeze({
    topSpeed: spec.topSpeed,
    zeroToNinety: time,
    cornerRadius: Math.max(gripRadius, steerRadius)
  });
}

function measuredBars(metrics) {
  const values = (key, invert) => metrics.map(m => invert ? -m[key] : m[key]);
  const normalize = (arr, value) => {
    const lo = Math.min(...arr), hi = Math.max(...arr);
    return hi <= lo ? 5 : 2.5 + (value - lo) / (hi - lo) * 5;
  };
  const tops = values('topSpeed', false);
  const accs = values('zeroToNinety', true);
  const turns = values('cornerRadius', true);
  return metrics.map(m => Object.freeze({
    speed: normalize(tops, m.topSpeed),
    accel: normalize(accs, -m.zeroToNinety),
    handling: normalize(turns, -m.cornerRadius)
  }));
}

const VEHICLE_SPECS = CHARS.map(buildVehicleSpec);
const VEHICLE_BENCHMARKS = VEHICLE_SPECS.map(benchmarkVehicle);
const VEHICLE_BARS = measuredBars(VEHICLE_BENCHMARKS);
