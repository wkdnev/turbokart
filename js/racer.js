'use strict';

// ---------------------------------------------------------------------------
// Racer: arcade kart physics shared by the player and the AI.
// Modern twists on the SNES formula: chargeable drift mini-turbos,
// slipstreaming, boost pads and rocket starts.
// ---------------------------------------------------------------------------
class Racer {
  constructor(charIdx, isPlayer, slot) {
    this.charIdx = charIdx;
    this.ch = CHARS[charIdx];
    this.isPlayer = isPlayer;
    this.slot = slot;
    this.spec = VEHICLE_SPECS[charIdx];
    // Compatibility aliases used by camera, audio and AI. Their source of
    // truth is the benchmarkable VehicleSpec rather than character-screen art.
    this.top = this.spec.topSpeed;
    this.accel = this.spec.engineAccel;
    this.handling = this.spec.steerRate;
    this.reset(0, 0, 0);
  }

  reset(x, y, angle) {
    this.x = x; this.y = y; this.angle = angle;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.yawRate = 0;
    this.slipAngle = 0;
    this.wheelPhase = 0;
    this.svx = 0; this.svy = 0; // slide velocity from collision impulses
    this.idx = -1; this.prevIdx = -1;
    this.prog = 0; this.startProg = 0; this.progTarget = 0;
    this.lap = 1; this.midFlag = false; this.counting = false;
    this.rank = 0;
    this.finished = false; this.finishTime = 0; this.autoPilot = false;
    // status
    this.item = null; this.roulette = 0; this.mushrooms = 0;
    this.boostT = 0; this.starT = 0; this.shrinkT = 0; this.spinT = 0; this.castT = 0;
    this.spinInPlace = false;
    this.invT = 0; this.fallT = 0; this.hopT = 0;
    this.drifting = false; this.driftDir = 0; this.charge = 0; this.driftKeyHeld = false;
    this.airZ = 0; this.steerVis = 0;
    this.steerInput = 0; this.driftQuality = 0; this.driftClean = true;
    this.slipT = 0; this.slipCool = 0;
    this.rocketState = 'none'; // none|rocket|bogged
    this.offroad = false; this.offroadFraction = 0; this.iceFraction = 0;
    this.surface = SURF.ROAD;
    this.aiItemT = U.rand(2, 5);
    this.aiPhase = Math.random() * Math.PI * 2;
    this.lapTimes = []; this.lapStart = 0; this.bestLap = null;
    this.nextCheckpoint = 0;
    this.sectorTimes = []; this.lapSectors = []; this.currentLapSectors = [];
    this.nextSector = 0; this.sectorStart = 0; this.lastSector = null;
    this.wrongWay = false; this._wwT = 0; this._wwProg = 0;
  }

  placeOnGrid(track, slot) {
    const gp = track.grid[slot];
    this.reset(gp.x, gp.y, gp.angle);
    this.idx = track.nearestIdx(this.x, this.y, -1);
    this.prevIdx = this.idx;
    // start behind the line: offset prog so prog==3*n exactly at the finish line
    this.prog = this.idx - track.n;
    this.startProg = this.prog;
    this.progTarget = track.n * 3;
  }

  // main step; `inp` = {up,down,left,right,item,drift} (already AI-filled for CPU)
  step(dt, race, inp) {
    const track = race.track;
    if (this.fallT > 0) { this.stepFall(dt, race); return; }
    if (this.finished) inp = race.aiInput(this, dt); // auto-pilot after finish

    const t = this;
    // timers
    t.boostT = Math.max(0, t.boostT - dt);
    t.starT = Math.max(0, t.starT - dt);
    t.shrinkT = Math.max(0, t.shrinkT - dt);
    t.invT = Math.max(0, t.invT - dt);
    t.castT = Math.max(0, t.castT - dt);
    t.slipCool = Math.max(0, t.slipCool - dt);
    if (t.roulette > 0) {
      t.roulette -= dt;
      if (t.roulette <= 0 && t.isPlayer) {
        t.item = race.competitive
          ? rollCompetitiveItem(t.rank, race.racers.length)
          : rollItem(t.rank, race.racers.length);
        AUDIO.sfx('itemget');
      }
    }

    const spinning = t.spinT > 0;
    if (spinning) {
      t.spinT = Math.max(0, t.spinT - dt);
      // Lightning uses a visual spin only. Keeping the world position and
      // heading fixed prevents a global item from throwing accurate drivers
      // across the verge while still imposing a clear control/time penalty.
      if (t.spinInPlace) {
        t.lateralSpeed = 0;
        t.svx = 0; t.svy = 0;
        t.yawRate = 0;
        if (t.spinT <= 0) t.spinInPlace = false;
        return;
      }
      t.angle += 9 * dt;
      t.speed = U.lerp(t.speed, 0, dt * 6);
      t.drifting = false;
      this.integrate(dt, race);
      return;
    }

    // --- surface ---
    const contact = track.sampleKartSurfaces
      ? track.sampleKartSurfaces(t.x, t.y, t.angle)
      : { primary: track.surfAt(t.x, t.y), offroad: track.surfAt(t.x, t.y) === SURF.OFF ? 1 : 0, ice: track.surfAt(t.x, t.y) === SURF.ICE ? 1 : 0, boost: track.surfAt(t.x, t.y) === SURF.BOOST };
    const surf = contact.primary;
    t.surface = surf;
    t.offroadFraction = contact.offroad;
    t.iceFraction = contact.ice;
    t.offroad = contact.offroad > 0.25;
    if (surf === SURF.VOID || surf === SURF.WATER) {
      if (t.starT <= 0 || surf === SURF.VOID) { this.startFall(race, surf); return; }
    }
    if (contact.boost && t.boostT < 0.85) {
      t.boostT = 0.85;
      if (t.isPlayer) AUDIO.sfx('boost');
      race.burst(t, '#ffb028', 8);
    }

    const boosting = t.boostT > 0 || t.starT > 0;
    const shrunk = t.shrinkT > 0;

    // --- target speed ---
    // Terrain remains authoritative even during a boost: a mushroom can help
    // recover from grass, but it no longer turns grass into a shortcut.
    const offTop = U.lerp(1, VEHICLE_TUNING.offroadTop, contact.offroad);
    const offAccel = U.lerp(1, VEHICLE_TUNING.offroadAccel, contact.offroad);
    let topMul = offTop;
    if (boosting) topMul *= VEHICLE_TUNING.boostTop;
    if (shrunk) topMul *= 0.74;
    if (t.starT > 0) topMul *= 1.05;
    if (t.rocketState === 'bogged') topMul *= 0.7;
    if (!t.isPlayer) topMul *= (t.aiBoostMul || 1); // AI rubber-banding
    const topEff = t.top * topMul;
    const accelMul = (boosting ? VEHICLE_TUNING.boostAccel : 1) * offAccel;

    const throttle = typeof inp.throttle === 'number' ? U.clamp(inp.throttle, 0, 1) : (inp.up ? 1 : 0);
    const brakeInput = typeof inp.brake === 'number' ? U.clamp(inp.brake, 0, 1) : (inp.down ? 1 : 0);
    if (throttle > 0 && race.running) {
      t.speed += vehicleDriveAccel(t.spec, t.speed, topEff, accelMul) * throttle * dt;
    } else if (brakeInput > 0 && race.running) {
      if (t.speed > 4) t.speed -= t.spec.brakeDecel * brakeInput * dt;
      else t.speed = Math.max(t.speed - 60 * brakeInput * dt, -42); // reverse
    } else {
      // coasting drag
      const drag = t.spec.coastDrag + contact.offroad * 70;
      if (t.speed > 0) t.speed = Math.max(0, t.speed - drag * dt);
      else t.speed = Math.min(0, t.speed + drag * dt);
    }
    if (t.speed > topEff) t.speed = Math.max(topEff, t.speed - 130 * dt);
    t.speed = Math.min(t.speed, t.top * 1.55);

    // --- steering ---
    const sliding = Math.hypot(t.svx, t.svy) > 40; // knocked loose: less authority
    const surfaceGrip = U.lerp(1, VEHICLE_TUNING.offroadGrip, contact.offroad)
      * U.lerp(1, VEHICLE_TUNING.iceGrip, contact.ice);
    const grip = t.spec.lateralGrip * surfaceGrip * (sliding ? 0.45 : 1);
    const spdFac = U.clamp(Math.abs(t.speed) / 60, 0, 1) * (1 - 0.18 * U.clamp(Math.abs(t.speed) / t.top, 0, 1));
    let steer = (typeof inp.steer === 'number') ? inp.steer
      : ((inp.right ? 1 : 0) - (inp.left ? 1 : 0));
    steer = U.clamp(steer, -1, 1);
    t.steerInput = U.lerp(t.steerInput, steer, U.clamp(dt * t.spec.steerResponse, 0, 1));
    t.steerVis = U.lerp(t.steerVis, t.steerInput, dt * 10);

    let desiredYaw = 0;
    let activeGrip = grip;

    // --- hop & drift (player-driven; AI never drifts) ---
    if (race.running) {
      if (inp.drift && !t.driftKeyHeld && t.hopT <= 0 && !t.drifting && Math.abs(t.speed) > 34) {
        t.hopT = 0.24;
        t.pendingDrift = steer !== 0 ? steer : 0;
        if (t.isPlayer) AUDIO.sfx('hop');
      }
      if (!inp.drift && t.drifting) this.endDrift(race);
      if (t.drifting) {
        // steering while drifting: same direction tightens, opposite widens
        const same = Math.sign(t.steerInput) === t.driftDir ? 1.24
          : (Math.sign(t.steerInput) === -t.driftDir ? 0.66 : 0.88);
        desiredYaw = t.driftDir * t.handling * 0.96 * same * spdFac * (t.speed >= 0 ? 1 : -1);
        activeGrip *= VEHICLE_TUNING.driftGrip;
        if (Math.random() < dt * 30) race.spark(t);
      } else if (t.hopT <= 0) {
        desiredYaw = t.steerInput * t.handling * spdFac * (t.speed >= 0 ? 1 : -1);
        const maxGripYaw = grip / Math.max(42, Math.abs(t.speed));
        desiredYaw = U.clamp(desiredYaw, -maxGripYaw, maxGripYaw);
      }
      if (t.hopT > 0) {
        t.hopT -= dt;
        if (t.hopT <= 0 && t.pendingDrift && inp.drift) {
          t.drifting = true;
          t.driftDir = t.pendingDrift;
          t.charge = 0;
          t.driftClean = true;
        }
        t.pendingDrift = 0;
      }
    }
    t.driftKeyHeld = !!inp.drift;
    t.airZ = t.hopT > 0 ? Math.sin((1 - t.hopT / 0.24) * Math.PI) * 4.5 : 0;

    // Rotate the chassis without rotating momentum for free. Decomposing the
    // existing velocity into the new heading creates lateral slip; tyre grip
    // then removes that slip and its energy, so imprecise/high-load turns cost
    // exit speed while a smooth racing line preserves it.
    const yawBlend = U.clamp(dt * t.spec.steerResponse, 0, 1);
    t.yawRate = U.lerp(t.yawRate, desiredYaw, yawBlend);
    const da = t.yawRate * dt;
    if (Math.abs(da) > 1e-6) {
      const c = Math.cos(da), s = Math.sin(da);
      const forward = t.speed * c + t.lateralSpeed * s;
      const lateral = -t.speed * s + t.lateralSpeed * c;
      t.speed = forward;
      t.lateralSpeed = lateral;
      t.angle += da;
    }
    const lateralDecel = activeGrip * dt;
    if (t.lateralSpeed > 0) t.lateralSpeed = Math.max(0, t.lateralSpeed - lateralDecel);
    else t.lateralSpeed = Math.min(0, t.lateralSpeed + lateralDecel);
    t.slipAngle = Math.atan2(t.lateralSpeed, Math.max(12, Math.abs(t.speed)));

    if (t.drifting) {
      const slip = Math.abs(t.slipAngle);
      const angleQuality = U.clamp(1 - Math.abs(slip - 0.22) / 0.22, 0, 1);
      const speedQuality = U.clamp((Math.abs(t.speed) / t.top - 0.42) / 0.45, 0, 1);
      const counter = Math.sign(t.steerInput) === -t.driftDir ? 1
        : (Math.abs(t.steerInput) < 0.15 ? 0.68 : 0.35);
      const clean = contact.offroad < 0.12 && contact.ice < 0.6;
      t.driftClean = t.driftClean && clean;
      t.driftQuality = angleQuality * speedQuality * counter * (clean ? 1 : 0);
      if (t.driftQuality > 0.16) t.charge += dt * (0.3 + t.driftQuality * 1.25);
      else t.charge = Math.max(0, t.charge - dt * 0.4);
    } else {
      t.driftQuality = 0;
    }

    this.integrate(dt, race);
    // slipstream charging is handled by Race.stepSlipstream()
  }

  integrate(dt, race) {
    const t = this, track = race.track;
    // Approximate tyre rotation from travelled distance. Keeping phase on the
    // vehicle makes the visual accelerate, coast and reverse with the physics.
    t.wheelPhase = (t.wheelPhase + t.speed * dt / 3) % (Math.PI * 2);
    // collision slide velocity: decays fast, throws dust while strong
    const sm = Math.hypot(t.svx, t.svy);
    if (sm > 0.01) {
      t.x += t.svx * dt;
      t.y += t.svy * dt;
      const dec = Math.max(0, sm - 240 * dt) / sm;
      t.svx *= dec; t.svy *= dec;
      if (sm > 60 && Math.random() < dt * 18) race.burstAt(t.x, t.y, '#c8c8b8', 1);
    }
    t.x += (Math.cos(t.angle) * t.speed - Math.sin(t.angle) * t.lateralSpeed) * dt;
    t.y += (Math.sin(t.angle) * t.speed + Math.cos(t.angle) * t.lateralSpeed) * dt;
    // keep on the map
    t.x = U.clamp(t.x, 4, track.size - 4);
    t.y = U.clamp(t.y, 4, track.size - 4);

    // progress tracking
    const ni = track.nearestIdx(t.x, t.y, t.idx);
    if (ni >= 0 && t.idx >= 0) {
      let d = ni - t.idx;
      if (d > track.n / 2) d -= track.n;
      if (d < -track.n / 2) d += track.n;
      t.prog += d;
    }
    t.prevIdx = t.idx;
    if (ni >= 0) t.idx = ni;

    // lap logic
    if (race.running && t.counting && t.nextCheckpoint < track.checkpointIdx.length
        && track.crossedForward(t.prevIdx, t.idx, track.checkpointIdx[t.nextCheckpoint])) {
      t.nextCheckpoint++;
    }
    if (race.running && t.counting && t.nextSector < track.sectorIdx.length
        && track.crossedForward(t.prevIdx, t.idx, track.sectorIdx[t.nextSector])) {
      const sector = race.time - t.sectorStart;
      t.currentLapSectors.push(sector);
      t.sectorTimes.push(sector);
      t.lastSector = sector;
      t.sectorStart = race.time;
      t.nextSector++;
    }
    const crossed = t.prevIdx > track.n * 0.8 && t.idx < track.n * 0.2;
    const crossedBack = t.prevIdx < track.n * 0.2 && t.idx > track.n * 0.8;
    if (crossed && race.running) {
      if (!t.counting) {
        t.counting = true;
        t.lapStart = race.time;
        t.sectorStart = race.time;
        t.nextCheckpoint = 0;
        t.nextSector = 0;
        t.currentLapSectors = [];
      } else if (t.nextCheckpoint >= track.checkpointIdx.length) {
        const sector = race.time - t.sectorStart;
        t.currentLapSectors.push(sector);
        t.sectorTimes.push(sector);
        t.lastSector = sector;
        const lt = race.time - t.lapStart;
        t.lapTimes.push(lt);
        t.lapSectors.push(t.currentLapSectors.slice());
        t.lapStart = race.time;
        if (t.bestLap == null || lt < t.bestLap) t.bestLap = lt;
        t.lap++;
        t.nextCheckpoint = 0;
        t.nextSector = 0;
        t.sectorStart = race.time;
        t.currentLapSectors = [];
        if (t.isPlayer && !t.finished && t.lap <= 3) AUDIO.sfx('lap');
      }
    }
    if (crossedBack && race.running && t.counting) {
      // reversed over the line: undo
      if (t.lap > 1) { t.lap--; t.lapTimes.pop(); }
      else t.counting = false;
      t.nextCheckpoint = 0;
      t.nextSector = 0;
      t.currentLapSectors = [];
    }

    // finish?
    if (!t.finished && race.running && t.lap > 3 && t.counting) {
      t.finished = true;
      t.finishTime = race.time;
      t.item = null;
      if (t.isPlayer) AUDIO.sfx('finish');
    }

    // wrong-way detection for the player HUD
    if (t.isPlayer && race.running) {
      t._wwT += dt;
      if (t._wwT > 1.2) {
        t.wrongWay = (t.prog - t._wwProg) < -18;
        t._wwProg = t.prog;
        t._wwT = 0;
      }
    }
  }

  endDrift(race) {
    const t = this;
    t.drifting = false;
    const L1 = 0.65, L2 = 1.5;
    if (t.driftClean && t.charge >= L2) t.boostT = Math.max(t.boostT, 1.15);
    else if (t.driftClean && t.charge >= L1) t.boostT = Math.max(t.boostT, 0.55);
    if (t.driftClean && t.charge >= L1) {
      if (t.isPlayer) {
        AUDIO.sfx('boost');
        INPUT.rumble(140, 0.35, 0.6);
      }
      race.burst(t, t.charge >= L2 ? '#f868f8' : '#68c8f8', 10);
    }
    t.charge = 0;
    t.driftQuality = 0;
  }

  startFall(race, surf) {
    this.fallT = 1.15;
    this.drifting = false;
    this.spinT = 0;
    this.spinInPlace = false;
    this.speed = 0;
    this.lateralSpeed = 0;
    if (this.isPlayer) {
      INPUT.rumble(300, 0.6, 1);
      AUDIO.sfx(surf === SURF.WATER ? 'splash' : 'spin');
    }
    race.splash(this);
  }

  stepFall(dt, race) {
    this.fallT -= dt;
    if (this.fallT <= 0) {
      const track = race.track;
      const [x, y] = track.pt(this.idx);
      this.x = x; this.y = y;
      this.angle = track.tangent(this.idx);
      this.speed = 0;
      this.lateralSpeed = 0;
      this.invT = 2;
      if (this.isPlayer) AUDIO.sfx('rescue');
    }
  }

  spinOut(race, dur) {
    if (this.invT > 0 || this.starT > 0 || this.fallT > 0) return false;
    this.spinT = dur || 1.0;
    this.spinInPlace = false;
    this.boostT = 0;
    this.drifting = false;
    this.lateralSpeed *= 0.35;
    if (this.isPlayer) INPUT.rumble(220, 0.5, 1);
    if (this.isPlayer || race.nearCam(this)) AUDIO.sfx('spin');
    return true;
  }

  lightningHit() {
    if (this.invT > 0 || this.starT > 0 || this.fallT > 0) return false;
    this.spinT = 0.7;
    this.spinInPlace = true;
    this.boostT = 0;
    this.drifting = false;
    this.pendingDrift = 0;
    // Retain enough forward momentum to avoid a near-total stop. Lateral and
    // collision impulses are cleared so recovery follows the pre-hit line.
    this.speed *= 0.58;
    this.lateralSpeed = 0;
    this.svx = 0; this.svy = 0;
    this.yawRate = 0;
    this.steerInput = 0;
    this.steerVis = 0;
    if (this.isPlayer) INPUT.rumble(180, 0.45, 0.8);
    return true;
  }

  useItem(race) {
    const t = this;
    if (!t.item || t.roulette > 0) return;
    const it = t.item;
    t.item = null;
    switch (it) {
      case 'mush':
        t.boostT = Math.max(t.boostT, 1.25);
        AUDIO.sfx('boost');
        race.burst(t, '#ffe028', 8);
        if (t.mushrooms > 0) { // time-trial stock
          t.mushrooms--;
          if (t.mushrooms > 0) t.item = 'mush';
        }
        break;
      case 'green':
        race.spawnShell(t, false);
        AUDIO.sfx('throw');
        break;
      case 'red':
        race.spawnShell(t, true);
        AUDIO.sfx('throw');
        break;
      case 'banana':
        race.spawnBanana(t);
        AUDIO.sfx('throw');
        break;
      case 'star':
        t.starT = 6.5;
        t.invT = Math.max(t.invT, 6.5);
        AUDIO.sfx('star');
        break;
      case 'zap':
        if (t.charIdx === 8) {
          t.castT = 0.55;
          race.burst(t, '#9cecff', 10);
        }
        race.zap(t);
        break;
    }
  }
}
