'use strict';

// ---------------------------------------------------------------------------
// Race: owns the track, racers, projectiles, hazards, particles, camera and
// the whole race-frame render (sky, MODE7 ground, billboards, HUD, minimap).
// ---------------------------------------------------------------------------
class Race {
  constructor(game, opts) {
    this.game = game;
    this.mode = opts.mode;                 // 'gp' | 'champ' | 'vs' | 'tt'
    this.competitive = this.mode === 'champ' || this.mode === 'tt';
    this.demo = !!opts.demo;
    this.trackIdx = opts.trackIdx;
    this.track = new Track(opts.trackIdx);
    MODE7.setMap(this.track.map, this.track.size);

    // grid order: array of charIdx, pole first
    const order = opts.gridOrder;
    this.racers = order.map((ci, slot) => {
      const r = new Racer(ci, ci === opts.playerChar, slot);
      r.placeOnGrid(this.track, slot);
      r.bogT = 0; r.slipCharge = 0; r.aiBoostMul = 1;
      return r;
    });
    this.player = this.racers.find(r => r.isPlayer);
    this.racers.forEach((r, i) => { r.rank = i; });
    this.prevItemKey = false;
    if (this.mode === 'tt') {
      this.racers = [this.player];
      this.player.item = 'mush';
      this.player.mushrooms = 3;
    }
    if (this.demo) this.player.autoPilot = true;

    this.state = 'countdown';
    this.cdTotal = 3.6;
    this.cdT = this.cdTotal;
    this.cdShown = 4;
    this.time = 0;
    this.running = false;
    this.pressAt = null;
    this.prevUp = false;
    this.playerFinishAt = 0;
    this.done = false;
    this.flashT = 0;

    this.projectiles = [];
    this.hazards = [];
    this.particles = [];

    const p = this.player;
    this.cam = {
      x: p.x - Math.cos(p.angle) * 40,
      y: p.y - Math.sin(p.angle) * 40,
      angle: p.angle, focal: MODE7.FOCAL, shake: 0, horizonOff: 0
    };
    this.results = null;
    this.ghostRecord = null;
    this.ghostSamples = [];
    this.ghostSampleAt = 0;
    this.ghostCursor = 0;
    if (this.mode === 'tt') {
      try {
        this.ghostRecord = JSON.parse(localStorage.getItem(timeTrialKey(this.trackIdx, this.player.charIdx)) || 'null');
      } catch (e) { this.ghostRecord = null; }
    }
    AUDIO.engineStart();
  }

  // ---- input from Game → player input struct -------------------------------
  playerInput(inp) {
    if (this.demo || this.player.finished || !this.running && this.state !== 'countdown') {
      return { up: false, down: false, left: false, right: false, item: false, drift: false };
    }
    return inp;
  }

  step(dt, rawInp) {
    const p = this.player;

    // rocket-start bookkeeping during the countdown
    if (this.state === 'countdown') {
      if (rawInp.up && !this.prevUp) this.pressAt = this.cdTotal - this.cdT;
      this.prevUp = rawInp.up;
      this.cdT -= dt;
      const n = Math.ceil(this.cdT - 0.6);
      if (n !== this.cdShown && n >= 0) {
        this.cdShown = n;
        AUDIO.sfx(n === 0 ? 'go' : 'beep');
      }
      if (this.cdT <= 0) {
        this.state = 'race';
        this.running = true;
        if (this.pressAt != null && rawInp.up) {
          const held = this.cdTotal - this.pressAt;
          if (held <= 1.0) { p.boostT = 1.3; AUDIO.sfx('boost'); this.burst(p, '#ffe028', 10); }
          else { p.rocketState = 'bogged'; p.bogT = 1.6; }
        }
      }
    }

    if (this.running) this.time += dt;

    // racers
    for (const r of this.racers) {
      if (r.bogT > 0) { r.bogT -= dt; if (r.bogT <= 0) r.rocketState = 'none'; }
      let inp;
      if (r.isPlayer && !this.demo && !r.finished && !r.autoPilot) {
        inp = this.running ? rawInp : { up: false, down: false, left: false, right: false, item: false, drift: false };
        if (inp.item && !this.prevItemKey) r.useItem(this); // rising edge only
        this.prevItemKey = inp.item;
      } else {
        inp = this.aiInput(r, dt);
      }
      r.step(dt, this, inp);
    }

    if (this.running) {
      this.collisions(dt);
      this.stepCourseHazards(dt);
      this.stepProjectiles(dt);
      this.stepHazards(dt);
      this.stepBoxes(dt);
      this.stepRanks();
      this.stepSlipstream(dt);
      this.stepTimeTrialTelemetry();
    }

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      if (pt.grav) pt.air = Math.max(0, pt.air + pt.va * dt), pt.va -= 60 * dt * pt.grav;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // camera
    const targ = p;
    this.cam.angle = U.angleLerp(this.cam.angle, targ.angle + (targ.drifting ? -targ.driftDir * 0.18 : 0), dt * 5.5);
    const back = 40;
    this.cam.x = targ.x - Math.cos(this.cam.angle) * back;
    this.cam.y = targ.y - Math.sin(this.cam.angle) * back;
    const spdRatio = U.clamp(Math.abs(targ.speed) / targ.top, 0, 1.5);
    this.cam.focal = MODE7.FOCAL * (1 + 0.05 * spdRatio + (targ.boostT > 0 ? 0.07 : 0));
    this.cam.shake = Math.max(0, this.cam.shake - dt * 14);
    this.cam.horizonOff = this.cam.shake > 0 ? U.rand(-this.cam.shake, this.cam.shake) : 0;
    this.flashT = Math.max(0, this.flashT - dt);

    AUDIO.engineSet(U.clamp(Math.abs(p.speed) / p.top, 0, 1.4), this.running && !p.finished);

    // end of race flow
    if (this.state === 'race' && p.finished) {
      this.state = 'finished';
      this.playerFinishAt = this.time;
    }
    if (this.state === 'finished') {
      const allDone = this.racers.every(r => r.finished);
      if (this.time > this.playerFinishAt + 8 || allDone || (this.running && this.game.startPressed)) {
        this.done = true;
      }
    }
  }

  stepTimeTrialTelemetry() {
    if (this.mode !== 'tt' || this.player.finished) return;
    if (this.time + 1e-6 >= this.ghostSampleAt) {
      const p = this.player;
      this.ghostSamples.push({
        t: Math.round(this.time * 1000) / 1000,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        a: Math.round(p.angle * 1000) / 1000
      });
      this.ghostSampleAt += 0.1;
    }
  }

  ghostPose() {
    const samples = this.ghostRecord && this.ghostRecord.ghost;
    if (!samples || samples.length < 2) return null;
    while (this.ghostCursor < samples.length - 2 && samples[this.ghostCursor + 1].t < this.time) {
      this.ghostCursor++;
    }
    const a = samples[this.ghostCursor], b = samples[Math.min(samples.length - 1, this.ghostCursor + 1)];
    if (!a || this.time < a.t || this.time > samples[samples.length - 1].t) return null;
    const f = U.clamp((this.time - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
    return {
      x: U.lerp(a.x, b.x, f), y: U.lerp(a.y, b.y, f),
      angle: U.angleLerp(a.a, b.a, f), charIdx: this.player.charIdx
    };
  }

  // ---- AI -------------------------------------------------------------------
  aiInput(r, dt) {
    const track = this.track;
    const look = Math.min(16, 6 + Math.abs(r.speed) * 0.055);
    const ti = (r.idx + Math.ceil(look)) % track.n;
    const ang = track.tangent(ti) + Math.PI / 2;
    let lat = Math.sin(r.aiPhase + this.time * 0.13 + r.slot * 1.7) * 24;

    // stay on tarmac: if the offset target or our near-future position is
    // off-road, aim back at the centerline instead
    const surfOk = (s) => s === SURF.ROAD || s === SURF.ICE || s === SURF.BOOST;
    let tx = track.xs[ti] + Math.cos(ang) * lat;
    let ty = track.ys[ti] + Math.sin(ang) * lat;
    const futX = r.x + Math.cos(r.angle) * 42, futY = r.y + Math.sin(r.angle) * 42;
    if (!surfOk(track.surfAt(tx, ty)) || !surfOk(track.surfAt(futX, futY))) {
      lat = 0;
      tx = track.xs[ti]; ty = track.ys[ti];
    }

    const diff = U.wrapPI(Math.atan2(ty - r.y, tx - r.x) - r.angle);
    let steer = U.clamp(diff * 2.4, -1, 1);

    // banana avoidance
    for (const h of this.hazards) {
      const dx = h.x - r.x, dy = h.y - r.y;
      const fwd = dx * Math.cos(r.angle) + dy * Math.sin(r.angle);
      const side = -dx * Math.sin(r.angle) + dy * Math.cos(r.angle);
      if (fwd > 8 && fwd < 55 && Math.abs(side) < 14 && Math.random() < 0.7) {
        steer = side > 0 ? -1 : 1;
      }
    }
    // Farm cattle are broad, persistent obstacles. AI sees the same moving
    // positions as the player and changes lane early rather than cheating
    // through them.
    for (const cow of track.animals || []) {
      if (!cow.interactive) continue;
      const dx = cow.x - r.x, dy = cow.y - r.y;
      const fwd = dx * Math.cos(r.angle) + dy * Math.sin(r.angle);
      const side = -dx * Math.sin(r.angle) + dy * Math.cos(r.angle);
      if (fwd > 10 && fwd < 78 && Math.abs(side) < 24) steer = side > 0 ? -1 : 1;
    }

    // rubber-band relative to the player
    if (!r.isPlayer && !this.competitive) {
      const d = this.player.prog - r.prog;
      r.aiBoostMul = d > 450 ? 1.085 : (d < -450 ? 0.93 : 1);
    } else if (this.demo) {
      r.aiBoostMul = 1;
    }

    // items
    if (r.item && r.roulette <= 0) {
      r.aiItemT -= dt;
      if (r.aiItemT <= 0) {
        r.useItem(this);
        r.aiItemT = U.rand(2.5, 6);
      }
    }

    // Brake from the same grip envelope used by player physics. Faster, less
    // agile karts therefore need genuinely earlier braking points; AI does not
    // receive a separate cornering model.
    const radius = track.cornerRadiusAhead(r.idx, 32);
    const safeCornerSpeed = Math.sqrt(r.spec.lateralGrip * radius) * 0.92;
    const brake = (Math.abs(diff) > 0.85 && r.speed > r.top * 0.72)
      || r.speed > Math.min(r.top * 1.02, safeCornerSpeed);
    return {
      up: !brake, down: brake,
      throttle: brake ? 0 : 1, brake: brake ? 1 : 0,
      steer,
      left: steer < -0.25, right: steer > 0.25,
      item: false, drift: false
    };
  }

  // ---- interactions -----------------------------------------------------------
  // Kart-kart crashes use an impulse model: the pair separates immediately,
  // both get a decaying slide velocity (bounce), and both pay a forward speed
  // penalty. Only *approaching* contacts cost speed — resting contact is just
  // gentle separation, so packs no longer grind together.
  collisions(dt) {
    const rs = this.racers;
    const MIN = 12; // contact distance (karts are 75% size)
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i], b = rs[j];
        if (a.fallT > 0 || b.fallT > 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= MIN) continue;
        let nx, ny;
        if (d > 0.01) { nx = dx / d; ny = dy / d; }
        else { nx = Math.cos(i * 2.4 + j); ny = Math.sin(i * 2.4 + j); d = 0.01; }

        // positional separation (immediate, capped per frame)
        const corr = Math.min((MIN - d) / 2 + 0.4, 3.5);
        a.x -= nx * corr; a.y -= ny * corr;
        b.x += nx * corr; b.y += ny * corr;

        // star power: victim spins and gets shoved hard
        if (a.starT > 0 && b.spinT <= 0) {
          if (b.spinOut(this, 1.0)) { this.hitBurst(b); b.svx += nx * 130; b.svy += ny * 130; }
          continue;
        }
        if (b.starT > 0 && a.spinT <= 0) {
          if (a.spinOut(this, 1.0)) { this.hitBurst(a); a.svx -= nx * 130; a.svy -= ny * 130; }
          continue;
        }
        if (a.spinT > 0 || b.spinT > 0) continue; // already crashing

        // closing speed along the contact normal
        const avx = Math.cos(a.angle) * a.speed + a.svx, avy = Math.sin(a.angle) * a.speed + a.svy;
        const bvx = Math.cos(b.angle) * b.speed + b.svx, bvy = Math.sin(b.angle) * b.speed + b.svy;
        const closing = (avx - bvx) * nx + (avy - bvy) * ny;
        if (closing <= 5) continue; // resting contact: no speed tax

        // crash impulse: bounce apart (lighter karts get knocked harder)
        const massA = a.spec.mass * (a.shrinkT > 0 ? 0.6 : 1);
        const massB = b.spec.mass * (b.shrinkT > 0 ? 0.6 : 1);
        const J = Math.min(closing * 0.7 + 10, 140);
        a.svx -= nx * J * (massB / (massA + massB));
        a.svy -= ny * J * (massB / (massA + massB));
        b.svx += nx * J * (massA / (massA + massB));
        b.svy += ny * J * (massA / (massA + massB));

        // forward speed penalty — crashing costs momentum
        const loss = Math.min(closing * 0.22, 42);
        a.speed = Math.max(0, a.speed - loss * 0.75);
        b.speed = Math.max(0, b.speed - loss * 0.75);

        if (closing > 25) {
          this.burstAt((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffd868', 4);
          if (a.isPlayer || b.isPlayer) {
            this.cam.shake = Math.min(4, closing / 45);
            INPUT.rumble(120, 0.4, 0.8);
          }
          if (a.isPlayer || b.isPlayer || this.nearCam(a)) AUDIO.sfx('bump');
        }
      }
    }
  }

  stepCourseHazards(dt) {
    for (const cow of this.track.animals || []) {
      cow.bob += dt * (cow.speed || 0.32);
      cow.startleT = Math.max(0, (cow.startleT || 0) - dt);
      if (cow.idx != null) {
        const lateral = (cow.offset || 0) + Math.sin(cow.bob) * (cow.range || 0);
        cow.x = cow.baseX + cow.nx * lateral;
        cow.y = cow.baseY + cow.ny * lateral;
      }
      if (!cow.interactive) continue;
      for (const r of this.racers) {
        if (r.fallT > 0 || r.airZ > 3 || r.invT > 0 || r.starT > 0) continue;
        if (U.dist(r.x, r.y, cow.x, cow.y) >= 13) continue;
        if (r.spinOut(this, 0.68)) {
          r.speed *= 0.56;
          r.invT = Math.max(r.invT, 0.8);
          cow.startleT = 0.7;
          this.burstAt(r.x, r.y, '#d8b878', 5);
          if (r.isPlayer) this.cam.shake = 3.2;
        }
      }
    }
  }

  spawnShell(owner, homing) {
    let target = null;
    if (homing) {
      const ahead = this.racers.filter(r => r !== owner && !r.finished)
        .sort((a, b) => a.rank - b.rank);
      target = ahead.find(r => r.rank < owner.rank) || null;
    }
    this.projectiles.push({
      type: homing ? 'red' : 'green',
      x: owner.x + Math.cos(owner.angle) * 14,
      y: owner.y + Math.sin(owner.angle) * 14,
      angle: owner.angle,
      speed: homing ? 195 : 215,
      owner, target, life: 7, age: 0
    });
  }

  spawnBanana(owner) {
    this.hazards.push({
      x: owner.x - Math.cos(owner.angle) * 14,
      y: owner.y - Math.sin(owner.angle) * 14,
      bob: Math.random() * 6
    });
  }

  zap(user) {
    AUDIO.sfx('zap');
    this.flashT = 0.3;
    for (const r of this.racers) {
      if (r === user) continue;
      if (r.lightningHit()) this.hitBurst(r);
      r.shrinkT = 7;
      r.boostT = 0;
    }
  }

  stepProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const s = this.projectiles[i];
      s.age += dt; s.life -= dt;
      if (s.life <= 0) { this.projectiles.splice(i, 1); continue; }
      if (s.type === 'red') {
        if (!s.target || s.target.finished || s.target.fallT > 0) {
          s.target = this.racers.filter(r => r !== s.owner && !r.finished)
            .sort((a, b) => a.rank - b.rank).find(r => r.rank < s.owner.rank) || null;
        }
        if (s.target) {
          const want = Math.atan2(s.target.y - s.y, s.target.x - s.x);
          s.angle = U.angleLerp(s.angle, want, dt * 3.6);
        }
      }
      s.x += Math.cos(s.angle) * s.speed * dt;
      s.y += Math.sin(s.angle) * s.speed * dt;
      const surf = this.track.surfAt(s.x, s.y);
      if (surf === SURF.VOID || surf === SURF.WATER) {
        this.burstAt(s.x, s.y, '#6fc4f0', 5);
        this.projectiles.splice(i, 1);
        continue;
      }
      let hit = false;
      for (const r of this.racers) {
        if (r === s.owner && s.age < 0.5) continue;
        if (r.fallT > 0) continue;
        if (U.dist(r.x, r.y, s.x, s.y) < 9) {
          if (r.starT > 0 || r.invT > 0) { /* destroyed harmlessly */ }
          else { r.spinOut(this, 1.0); this.hitBurst(r); if (r.isPlayer) this.cam.shake = 4; }
          hit = true;
          break;
        }
      }
      if (hit) this.projectiles.splice(i, 1);
    }
  }

  stepHazards(dt) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.bob += dt;
      for (const r of this.racers) {
        if (r.fallT > 0 || r.airZ > 2) continue;
        if (U.dist(r.x, r.y, h.x, h.y) < 8) {
          if (r.starT > 0 || r.invT > 0) { /* plows through */ }
          else { r.spinOut(this, 0.9); if (r.isPlayer) this.cam.shake = 3; }
          this.hazards.splice(i, 1);
          break;
        }
      }
    }
  }

  stepBoxes(dt) {
    if (this.mode === 'tt') return;
    for (const b of this.track.boxes) {
      if (!b.on) {
        b.t -= dt;
        if (b.t <= 0) b.on = true;
        continue;
      }
      for (const r of this.racers) {
        if (r.fallT > 0) continue;
        if (U.dist(r.x, r.y, b.x, b.y) < 9) {
          b.on = false; b.t = 4;
          if (r.item == null && r.roulette <= 0) {
            if (r.isPlayer && !this.demo) { r.roulette = 1.3; }
            else r.item = this.competitive
              ? rollCompetitiveItem(r.rank, this.racers.length)
              : rollItem(r.rank, this.racers.length);
          }
          break;
        }
      }
    }
  }

  stepRanks() {
    const sorted = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.prog - a.prog;
    });
    sorted.forEach((r, i) => { r.rank = i; });
    this.rankOrder = sorted;
  }

  stepSlipstream(dt) {
    for (const r of this.racers) {
      if (r.slipCool > 0 || r.boostT > 0 || r.starT > 0 || r.fallT > 0 || Math.abs(r.speed) < r.top * 0.8) {
        r.slipCharge = 0;
        continue;
      }
      let inSlip = false;
      for (const o of this.racers) {
        if (o === r || o.fallT > 0) continue;
        const dx = o.x - r.x, dy = o.y - r.y;
        const fwd = dx * Math.cos(r.angle) + dy * Math.sin(r.angle);
        const side = -dx * Math.sin(r.angle) + dy * Math.cos(r.angle);
        if (fwd > 12 && fwd < 48 && Math.abs(side) < 9) { inSlip = true; break; }
      }
      if (inSlip) {
        r.slipCharge += dt;
        if (Math.random() < dt * 7) {
          this.particles.push({
            x: r.x + U.rand(-5, 5), y: r.y + U.rand(-5, 5),
            vx: U.rand(-8, 8), vy: U.rand(-8, 8),
            life: U.rand(0.15, 0.28), max: 0.28, col: '#eaf4ff', size: U.rand(0.8, 1.4), air: 0, va: 0, grav: 0
          });
        }
        if (r.slipCharge > 1.3) {
          r.slipCharge = 0;
          r.slipCool = 4;
          r.boostT = Math.max(r.boostT, 0.75);
          if (r.isPlayer) AUDIO.sfx('boost');
          this.burst(r, '#ffffff', 6);
        }
      } else {
        r.slipCharge = Math.max(0, r.slipCharge - dt * 2);
      }
    }
  }

  resultsList() {
    if (this.results) return this.results;
    const list = this.racers.map(r => {
      let t = r.finishTime;
      if (!r.finished) {
        const remaining = Math.max(0, r.progTarget - r.prog) * 8; // px
        t = this.time + remaining / (r.top * 1.1);
      }
      return { racer: r, time: t };
    });
    list.sort((a, b) => a.time - b.time);
    this.results = list;
    return list;
  }

  // ---- particles --------------------------------------------------------------
  burst(r, col, n) { this.burstAt(r.x, r.y, col, n); }
  burstAt(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = U.rand(0, Math.PI * 2), sp = U.rand(15, 60);
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: U.rand(0.3, 0.6), max: 0.6, col, size: U.rand(1.5, 3), air: 0, va: 0, grav: 0 });
    }
  }
  spark(r) {
    const lvl = r.charge >= 1.5 ? '#f868f8' : (r.charge >= 0.65 ? '#68c8f8' : '#ffa028');
    const bx = r.x - Math.cos(r.angle) * 8, by = r.y - Math.sin(r.angle) * 8;
    this.particles.push({
      x: bx + U.rand(-4, 4), y: by + U.rand(-4, 4),
      vx: U.rand(-20, 20), vy: U.rand(-20, 20),
      life: 0.28, max: 0.28, col: lvl, size: 2, air: 0, va: 0, grav: 0
    });
  }
  splash(r) {
    for (let i = 0; i < 10; i++) {
      const a = U.rand(0, Math.PI * 2), sp = U.rand(20, 70);
      this.particles.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: U.rand(0.3, 0.6), max: 0.6, col: U.pick(['#6fc4f0', '#ffffff']), size: 2.5, air: 6, va: 30, grav: 1 });
    }
  }
  hitBurst(r) { this.burstAt(r.x, r.y, '#ffe028', 8); }
  nearCam(r) { return U.dist(r.x, r.y, this.cam.x, this.cam.y) < 380; }

  // ---- rendering ---------------------------------------------------------------
  project(x, y) {
    const cam = this.cam;
    const dx = x - cam.x, dy = y - cam.y;
    const c = Math.cos(cam.angle), s = Math.sin(cam.angle);
    const z = dx * c + dy * s;
    if (z < 6) return null;
    const xc = -dx * s + dy * c;
    const F = cam.focal;
    return {
      sx: MODE7.W / 2 + xc * F / z,
      sy: MODE7.HORIZON + (cam.horizonOff || 0) + MODE7.CAMH * F / z,
      scale: F / z, z
    };
  }

  render(g) {
    const cam = this.cam, track = this.track, def = track.def;

    // sky (parallax with camera angle); rebuild if display size changed
    if (track.sky.height !== MODE7.HORIZON || track.sky.width !== MODE7.W * 2) {
      track.sky = track.buildSky(def.sky);
    }
    const tileW = track.sky.width;
    let off = Math.floor(((cam.angle % (Math.PI * 2)) / (Math.PI * 2)) * tileW);
    if (off < 0) off += tileW;
    g.drawImage(track.sky, -off, 0);
    g.drawImage(track.sky, tileW - off, 0);
    if (off > tileW - MODE7.W) g.drawImage(track.sky, -off - tileW, 0); // ultra-wide edge

    // MODE7 ground (GL canvas is device-sized; software canvas is 640x360 and
    // gets upscaled here — same call covers both)
    MODE7.render(cam, def);
    g.drawImage(MODE7.canvas, 0, 0, MODE7.W, MODE7.H);

    // collect billboards
    const margin = MODE7.W / 8;
    const draws = [];
    const push = (x, y, fn) => {
      const p = this.project(x, y);
      if (!p || p.sx < -margin || p.sx > MODE7.W + margin) return;
      draws.push({ z: p.z, p, fn });
    };

    for (const lm of track.landmarks || []) {
      push(lm.x, lm.y, (p) => {
        let authored = null;
        if (lm.kind === 'windmill' && SPR.external.petalWindmill
            && SPR.external.petalWindmill.complete && SPR.external.petalWindmill.naturalWidth > 0) {
          authored = SPR.external.petalWindmill;
        } else if (lm.kind === 'farmstead' && SPR.external.mooMooFarmstead
            && SPR.external.mooMooFarmstead.complete && SPR.external.mooMooFarmstead.naturalWidth > 0) {
          authored = SPR.external.mooMooFarmstead;
        }
        const img = authored || SPR.landmarks[lm.kind];
        if (!img) return;
        const dims = {
          windmill: [74, 92], lighthouse: [54, 76], observatory: [72, 65],
          temple: [76, 69], portal: [68, 76], farmstead: [178, 84],
          farmWindmill: [70, 90], farmStart: [118, 52]
        }[lm.kind];
        const w = dims[0] * lm.h * p.scale, h = dims[1] * lm.h * p.scale;
        const shW = w * 0.72;
        g.globalAlpha = 0.48;
        g.drawImage(SPR.shadow, p.sx - shW / 2, p.sy - 4 * p.scale, shW, 8 * p.scale);
        g.globalAlpha = 1;
        g.drawImage(img, p.sx - w / 2, p.sy - h, w, h);
      });
    }

    for (const d of track.decos) {
      push(d.x, d.y, (p) => {
        const descriptor = d.assetId && track.assetDescriptors
          ? track.assetDescriptors[d.assetId] : null;
        const img = descriptor
          ? track.assetImages[d.assetId]
          : SPR.decos[d.kind];
        if (!img) return;
        const fallbackDims = {
          farmTree: [22, 30], farmFence: [31, 18], hay: [23, 18],
          farmCrate: [18, 18], farmFlowers: [23, 15], farmBush: [23, 18],
          farmPicnic: [30, 20]
        }[d.kind] || [20, 26];
        const dims = descriptor && descriptor.worldSize
          ? [descriptor.worldSize.width || 20, descriptor.worldSize.height || 26]
          : fallbackDims;
        const w = dims[0] * d.h * (d.w || 1) * p.scale, h = dims[1] * d.h * p.scale;
        g.globalAlpha = 0.75;
        g.drawImage(SPR.shadow, p.sx - w * 0.35, p.sy - 2.5 * p.scale, w * 0.7, 3.5 * p.scale);
        g.globalAlpha = 1;
        g.drawImage(img, p.sx - w / 2, p.sy - h, w, h);
      });
    }
    for (const cow of track.animals || []) {
      push(cow.x, cow.y, (p) => {
        const authored = SPR.external.mooMooCow && SPR.external.mooMooCow.complete
          && SPR.external.mooMooCow.naturalWidth > 0 ? SPR.external.mooMooCow : null;
        const img = authored || SPR.decos.cow;
        if (!img) return;
        const bounce = cow.startleT > 0 ? Math.sin(cow.startleT * 24) * 2.2 : Math.sin(cow.bob * 3) * 0.45;
        const w = 30 * (cow.h || 1) * p.scale, h = 21 * (cow.h || 1) * p.scale;
        g.globalAlpha = 0.54;
        g.drawImage(SPR.shadow, p.sx - w * 0.42, p.sy - 2.2 * p.scale, w * 0.84, 3.4 * p.scale);
        g.globalAlpha = 1;
        g.drawImage(img, p.sx - w / 2, p.sy - h - bounce * p.scale, w, h);
      });
    }
    if (this.mode !== 'tt') {
      for (const b of track.boxes) {
        if (!b.on) continue;
        push(b.x, b.y, (p) => {
          const fr = Math.floor(this.time * 6 + b.x) % 4;
          const w = 9 * p.scale;
          const bobY = Math.sin(this.time * 3 + b.y) * 1.5 * p.scale;
          g.globalAlpha = 0.5;
          g.drawImage(SPR.shadow, p.sx - w * 0.4, p.sy - w * 0.14, w * 0.8, w * 0.28);
          g.globalAlpha = 1;
          g.drawImage(SPR.items.boxFrames[fr], p.sx - w / 2, p.sy - w - bobY, w, w);
        });
      }
    }
    for (const h of this.hazards) {
      push(h.x, h.y, (p) => {
        const w = 8 * p.scale;
        g.globalAlpha = 0.5;
        g.drawImage(SPR.shadow, p.sx - w * 0.45, p.sy - w * 0.16, w * 0.9, w * 0.32);
        g.globalAlpha = 1;
        g.drawImage(SPR.items.banana, p.sx - w / 2, p.sy - w * 0.9 - Math.sin(h.bob * 4) * p.scale, w, w);
      });
    }
    for (const s of this.projectiles) {
      push(s.x, s.y, (p) => {
        const w = 9 * p.scale;
        g.globalAlpha = 0.5;
        g.drawImage(SPR.shadow, p.sx - w * 0.45, p.sy - w * 0.14, w * 0.9, w * 0.28);
        g.globalAlpha = 1;
        g.drawImage(SPR.items[s.type], p.sx - w / 2, p.sy - w * 0.8, w, w * 0.8);
      });
    }
    for (const pt of this.particles) {
      push(pt.x, pt.y, (p) => {
        g.globalAlpha = U.clamp(pt.life / pt.max, 0, 1);
        g.fillStyle = pt.col;
        const w = Math.max(1, pt.size * p.scale);
        g.fillRect(p.sx - w / 2, p.sy - w / 2 - pt.air * p.scale, w, w);
        g.globalAlpha = 1;
      });
    }
    const ghost = this.ghostPose();
    if (ghost) push(ghost.x, ghost.y, (p) => this.drawGhostSprite(g, ghost, p));
    for (const r of this.racers) {
      if (r.fallT > 0 && r.fallT < 0.25) continue; // invisible during rescue
      push(r.x, r.y, (p) => this.drawKartSprite(g, r, p));
    }

    draws.sort((a, b) => b.z - a.z);
    for (const d of draws) d.fn(d.p);

    // boost speed lines (device pixels)
    const pl = this.player;
    if (pl.boostT > 0 && pl.speed > pl.top * 0.5) {
      g.fillStyle = 'rgba(255,255,255,0.5)';
      const W = MODE7.W, H = MODE7.H, th = Math.max(1, H / 240);
      for (let i = 0; i < 8; i++) {
        const y = U.rand(H * 0.15, H * 0.95), len = U.rand(W * 0.06, W * 0.18);
        if (i % 2) g.fillRect(W - len - U.rand(0, W * 0.1), y, len, th);
        else g.fillRect(U.rand(0, W * 0.1), y, len, th);
      }
    }

    // zap flash (device pixels)
    if (this.flashT > 0) {
      g.globalAlpha = this.flashT * 2.4;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, MODE7.W, MODE7.H);
      g.globalAlpha = 1;
    }

    // HUD in 640x360 virtual units
    g.save();
    const vs = MODE7.H / 360;
    g.setTransform(vs, 0, 0, vs, 0, 0);
    this.renderHUD(g);
    g.restore();
  }

  drawGhostSprite(g, ghost, p) {
    const rel = U.wrapPI(ghost.angle - this.cam.angle);
    const visual = SPR.modularSpec(ghost.charIdx);
    let fi, mir, img = null;
    if (visual) {
      const dir = ((Math.round(rel / (Math.PI / 8)) % 16) + 16) % 16;
      [fi, mir] = MODULAR_DIRS_16[dir];
      img = SPR.authoredKartFrame(ghost.charIdx, fi);
    }
    if (!img) {
      const dir = ((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8;
      [fi, mir] = SPR.KART_DIRS[dir];
      img = SPR.karts[ghost.charIdx].white[fi];
    }
    const w = 12.75 * p.scale, h = w * (22 / 26);
    g.save();
    g.globalAlpha = visual ? 0.28 : 0.34;
    g.translate(p.sx, p.sy - (20.5 / 22 - 0.5) * h);
    if (mir) g.scale(-1, 1);
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
    g.globalAlpha = 1;

  }

  drawKartSprite(g, r, p) {
    const isTarget = r === this.player;
    let fi, mir, rot = 0, viewDir = 0;
    const modular = SPR.modularSpec(r.charIdx);
    if (isTarget) {
      let lean = Math.round(r.steerVis * 1.6) + (r.drifting ? r.driftDir : 0);
      lean = U.clamp(lean, -3, 3);
      fi = Math.abs(lean); mir = lean < 0 ? 1 : 0;
    } else {
      const rel = U.wrapPI(r.angle - this.cam.angle);
      const step = modular ? Math.PI / 8 : Math.PI / 4;
      const count = modular ? 16 : 8;
      const dir = ((Math.round(rel / step) % count) + count) % count;
      viewDir = dir;
      [fi, mir] = modular ? MODULAR_DIRS_16[dir] : SPR.KART_DIRS[dir];
    }
    let procFi = fi, procMir = mir;
    if (modular && !isTarget) {
      const legacyDir = Math.round(viewDir / 2) % 8;
      [procFi, procMir] = SPR.KART_DIRS[legacyDir];
    }
    let playerView = null;
    if (modular && isTarget) {
      const turn = U.clamp(r.steerVis + (r.drifting ? r.driftDir * 0.18 : 0), -1, 1);
      const turnMagnitude = Math.abs(turn);
      const frameStart = modular.playerFrameStart;
      const viewStrength = U.clamp((turnMagnitude - frameStart) / (1 - frameStart), 0, 1);
      const maxFrames = r.drifting ? modular.playerDriftFrames : modular.playerTurnFrames;
      const frameFloat = viewStrength * maxFrames;
      const frameA = Math.floor(frameFloat), frameB = Math.min(8, Math.ceil(frameFloat));
      const fraction = frameFloat - frameA;
      const mix = fraction * fraction * (3 - 2 * fraction);
      const headStrength = U.clamp(turnMagnitude / frameStart, 0, 1) * (1 - viewStrength);
      playerView = {
        frameA, frameB, mix, viewStrength,
        headLean: Math.sign(turn) * headStrength,
        nearest: mix < 0.5 ? frameA : frameB
      };
      fi = playerView.nearest;
      // Match the game's screen-space steering convention in the chase view.
      mir = viewStrength > 0 && turn < 0 ? 1 : 0;
    }
    if (r.spinT > 0) rot = r.spinT * 16;
    const kartSpr = SPR.karts[r.charIdx];
    // Modular players blend across the first few 22.5-degree views while the
    // chase camera turns; modular opponents use all 16 world-space directions.
    const authoredFi = isTarget ? (playerView ? playerView.nearest : 0) : (modular ? fi : (viewDir === 4 ? 3 : fi));
    const modularLayers = SPR.authoredRacerLayers(r.charIdx, authoredFi);
    if (playerView) {
      playerView.layersA = SPR.authoredRacerLayers(r.charIdx, playerView.frameA);
      playerView.layersB = SPR.authoredRacerLayers(r.charIdx, playerView.frameB);
    }
    const authored = modularLayers
      ? modularLayers.combined
      : (r.starT <= 0 ? SPR.authoredKartFrame(r.charIdx, authoredFi) : null);
    if (!authored) { fi = procFi; mir = procMir; }
    if (authored && isTarget) {
      if (!modular) mir = 0;
      if (r.spinT <= 0) {
        const subtleLean = U.clamp(r.steerVis + (r.drifting ? r.driftDir * 0.22 : 0), -1, 1);
        rot = subtleLean * (modular ? 0.014 * playerView.viewStrength : 0.028);
      }
    }
    let img = authored || kartSpr.frames[fi];
    if (!authored && r.starT > 0 && Math.floor(this.time * 12) % 2 === 0) img = kartSpr.white[fi];

    let scale = p.scale * (r.shrinkT > 0 ? 0.62 : 1);
    let alpha = 1;
    if (r.fallT > 0) { scale *= U.clamp(r.fallT / 1.15, 0.15, 1); }
    else if (r.invT > 0 && r.starT <= 0 && Math.floor(this.time * 10) % 2 === 0) alpha = 0.45;

    // Authored racer frames are normalized to the same 104x88 canvas and
    // physical silhouette as every procedural kart, so no special scale-up.
    const w = 12.75 * scale;
    const h = 12.75 * scale * (22 / 26);
    const sy = p.sy - r.airZ * p.scale;
    // the wheels' bottoms sit at logical y=20.5 of the 22px canvas — anchor
    // THAT point to the ground, not the canvas bottom (was causing float)
    let ART_BOTTOM = modularLayers && modularLayers.sockets.ground != null
      ? modularLayers.sockets.ground
      : 20.5 / 22;
    if (playerView && playerView.layersA && playerView.layersB) {
      const groundA = playerView.layersA.sockets.ground;
      const groundB = playerView.layersB.sockets.ground;
      if (groundA != null && groundB != null) ART_BOTTOM = U.lerp(groundA, groundB, playerView.mix);
    }

    // soft contact shadow (fades while airborne)
    const shW = w * 1.05, shH = Math.max(2, 3.4 * p.scale);
    g.globalAlpha = alpha * (r.airZ > 0.5 ? 0.45 : 0.85);
    g.drawImage(SPR.shadow, p.sx - shW / 2, p.sy - shH / 2, shW, shH);
    g.globalAlpha = alpha;

    g.save();
    g.translate(p.sx, sy - (ART_BOTTOM - 0.5) * h);
    if (rot) g.rotate(rot);
    if (mir) g.scale(-1, 1);
    if (modularLayers) {
      this.drawModularUnderlay(g, r, modularLayers, w, h);
      const layerSets = playerView && playerView.layersA && playerView.layersB
        ? [[playerView.layersA, 1 - playerView.mix], [playerView.layersB, playerView.mix]]
        : [[modularLayers, 1]];
      for (const [layers, weight] of layerSets) {
        if (weight <= 0) continue;
        g.save();
        g.globalAlpha *= weight;
        const headLean = playerView && layers.frameIndex === 0
          ? (mir ? -playerView.headLean : playerView.headLean)
          : 0;
        if (layers.visual.renderCombined) {
          this.drawModularDriver(g, layers, w, h, headLean, layers.combined);
        } else {
          g.drawImage(layers.kart, -w / 2, -h / 2, w, h);
          this.drawModularDriver(g, layers, w, h, headLean);
        }
        g.restore();
      }
      this.drawModularOverlay(g, r, modularLayers, w, h);
      if (r.charIdx === 8 && r.castT > 0) this.drawWizardCast(g, r, w, h);
    } else g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
    g.globalAlpha = 1;

    // The legacy tread-line overlay is intentionally disabled while authored
    // wheel animation is being redesigned for the modular sprite sets.

    // drift charge sparks glow under kart handled by particles; star aura:
    if (r.starT > 0 && !modularLayers) {
      g.globalAlpha = 0.5 + Math.sin(this.time * 20) * 0.3;
      g.drawImage(kartSpr.white[fi], p.sx - w / 2 - 1, sy - ART_BOTTOM * h - 1, w + 2, h + 2);
      g.globalAlpha = 1;
    }
  }

  drawModularDriver(g, layers, w, h, headLean, imageOverride = null) {
    const headCrop = layers.driverSpec && layers.driverSpec.headCrop;
    const img = imageOverride || layers.driver;
    if (!headCrop || Math.abs(headLean) < 0.015) {
      g.drawImage(img, -w / 2, -h / 2, w, h);
      return;
    }
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const headX = sw * headCrop[0], headY = sh * headCrop[1];
    const headW = sw * headCrop[2], headH = sh * headCrop[3];
    const dx = -w / 2, dy = -h / 2;
    const sx = w / sw, sy = h / sh;

    // Keep the torso fixed and redraw only the registered head region with a
    // sub-pixel horizontal offset. A small overlap hides the collar join.
    g.drawImage(img, 0, 0, sw, headY, dx, dy, w, headY * sy);
    g.drawImage(img, 0, headY, headX, headH,
      dx, dy + headY * sy, headX * sx, headH * sy);
    g.drawImage(img, headX + headW, headY, sw - headX - headW, headH,
      dx + (headX + headW) * sx, dy + headY * sy,
      (sw - headX - headW) * sx, headH * sy);
    g.drawImage(img, 0, headY + headH, sw, sh - headY - headH,
      dx, dy + (headY + headH) * sy, w, (sh - headY - headH) * sy);
    const headShift = headLean * w * (layers.driverSpec.headShift || 0.014);
    g.drawImage(img, headX, headY, headW, headH,
      dx + headX * sx + headShift, dy + headY * sy, headW * sx, headH * sy);
  }

  drawModularUnderlay(g, r, layers, w, h) {
    const sockets = layers.sockets || {};
    if (r.starT > 0 && sockets.power) {
      const x = (sockets.power[0] - 0.5) * w;
      const y = (sockets.power[1] - 0.5) * h;
      const radius = w * (0.5 + Math.sin(this.time * 12) * 0.035);
      const glow = g.createRadialGradient(x, y, 1, x, y, radius);
      glow.addColorStop(0, 'rgba(255,255,255,0.42)');
      glow.addColorStop(0.48, 'rgba(104,216,255,0.22)');
      glow.addColorStop(1, 'rgba(248,104,248,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2); g.fill();
    }
    if (r.boostT <= 0 || !sockets.exhaust) return;
    const pulse = 0.85 + Math.sin(this.time * 34) * 0.15;
    g.save();
    g.lineCap = 'round';
    for (const [nx, ny, ndx, ndy] of sockets.exhaust) {
      const x = (nx - 0.5) * w, y = (ny - 0.5) * h;
      const ex = x + ndx * w * pulse, ey = y + ndy * h * pulse;
      g.globalAlpha = 0.7;
      g.strokeStyle = '#38c8ff';
      g.lineWidth = Math.max(1.5, h * 0.11);
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      g.globalAlpha = 0.95;
      g.strokeStyle = '#fff0a0';
      g.lineWidth = Math.max(0.7, h * 0.045);
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    }
    g.restore();
  }

  drawModularOverlay(g, r, layers, w, h) {
    if (r.starT <= 0) return;
    g.save();
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.16 + Math.sin(this.time * 18) * 0.06;
    if (layers.visual.renderCombined) {
      g.drawImage(layers.combined, -w / 2, -h / 2, w, h);
    } else {
      g.drawImage(layers.kart, -w / 2, -h / 2, w, h);
      g.drawImage(layers.driver, -w / 2, -h / 2, w, h);
    }
    g.restore();
  }

  drawWizardCast(g, r, w, h) {
    // A short, purely visual discharge from BOLT's compact crystal wand. It
    // is tied to the normal Storm Bolt item and grants no character advantage.
    const life = U.clamp(r.castT / 0.55, 0, 1);
    const pulse = 0.72 + Math.sin(this.time * 42) * 0.18;
    const x = w * 0.31, y = -h * 0.20;
    g.save();
    g.globalCompositeOperation = 'screen';
    g.globalAlpha *= life;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? '#ffffff' : '#51cfff';
      g.lineWidth = Math.max(pass ? 0.7 : 1.6, h * (pass ? 0.025 : 0.065));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w * 0.10, y - h * 0.14 * pulse);
      g.lineTo(x + w * 0.05, y - h * 0.25 * pulse);
      g.lineTo(x + w * 0.20, y - h * 0.40 * pulse);
      g.stroke();
    }
    const glow = g.createRadialGradient(x, y, 0, x, y, w * 0.23);
    glow.addColorStop(0, 'rgba(255,255,255,0.88)');
    glow.addColorStop(0.35, 'rgba(81,207,255,0.48)');
    glow.addColorStop(1, 'rgba(81,207,255,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(x, y, w * 0.23, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  drawWheelMotion(g, r, sx, sy, w, h, artBottom, authored, rot, mirrored, sockets) {
    const speedAlpha = U.clamp(Math.abs(r.speed) / (r.top * 0.32), 0, 1);
    if (speedAlpha < 0.08 || r.fallT > 0) return;
    // Authored rear tyres sit further inboard and are taller than the compact
    // procedural sprite tyres. Keep separate measured tread regions.
    const tyre = authored
      ? { x: 0.31, y: 0.70, w: 0.15, h: 0.35 }
      : { x: 0.345, y: 0.75, w: 0.13, h: 0.29 };
    const regions = sockets && sockets.wheels
      ? sockets.wheels
      : [[0.5 - tyre.x, tyre.y, tyre.w, tyre.h], [0.5 + tyre.x, tyre.y, tyre.w, tyre.h]];
    const spacing = Math.max(2, h * 0.075);
    let phase = (r.wheelPhase / (Math.PI * 2)) * spacing;
    if (phase < 0) phase += spacing;

    g.save();
    g.translate(sx, sy - (artBottom - 0.5) * h);
    if (rot) g.rotate(rot);
    if (mirrored) g.scale(-1, 1);
    g.globalAlpha = 0.16 + speedAlpha * 0.2;
    g.lineWidth = Math.max(0.7, h * 0.014);
    for (const [nx, ny, nw, nh] of regions) {
      const tyreX = (nx - 0.5) * w, tyreY = -h / 2 + h * ny;
      const tyreW = w * nw, tyreH = h * nh;
      g.save();
      g.beginPath();
      g.rect(tyreX - tyreW / 2, tyreY - tyreH / 2, tyreW, tyreH);
      g.clip();
      for (let y = tyreY - tyreH / 2 - spacing + phase; y < tyreY + tyreH / 2 + spacing; y += spacing) {
        g.strokeStyle = '#d8deea';
        g.beginPath();
        g.moveTo(tyreX - tyreW * 0.42, y - spacing * 0.14);
        g.lineTo(tyreX + tyreW * 0.42, y + spacing * 0.14);
        g.stroke();
      }
      g.restore();
    }
    g.restore();
    g.globalAlpha = 1;
  }

  // draws in 640x360 virtual units (transform already applied by render())
  renderHUD(g) {
    const p = this.player;
    // item window
    if (this.mode !== 'tt' || p.item) {
      g.fillStyle = 'rgba(8,8,20,0.6)';
      g.beginPath();
      if (g.roundRect) g.roundRect(8, 8, 38, 38, 7); else g.rect(8, 8, 38, 38);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 2;
      g.stroke();
      if (p.roulette > 0) {
        const fr = Math.floor(this.time * 14) % ITEM_TYPES.length;
        g.drawImage(SPR.items.icons[ITEM_TYPES[fr]], 12, 12, 30, 30);
      } else if (p.item) {
        g.drawImage(SPR.items.icons[p.item], 12, 12, 30, 30);
      }
    }

    // Live ground-speed readout. Include lateral velocity so a drifting kart's
    // display describes its real movement rather than only its forward speed.
    const speed = Math.round(Math.hypot(p.speed, p.lateralSpeed));
    g.fillStyle = 'rgba(8,8,20,0.6)';
    g.beginPath();
    if (g.roundRect) g.roundRect(52, 8, 72, 38, 7); else g.rect(52, 8, 72, 38);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2;
    g.stroke();
    SPR.txt(g, 'SPEED', 58, 11, { size: 7, color: '#8ff4ff' });
    SPR.txt(g, String(speed), 118, 20, { size: 17, color: '#fff', align: 'right' });
    g.textAlign = 'left';

    // position (vs modes)
    if (this.mode !== 'tt') {
      const rank = p.rank + 1;
      const ord = ['st', 'nd', 'rd'][rank - 1] || 'th';
      const cols = ['#ffe028', '#d8d8d8', '#f0a028'];
      SPR.txt(g, rank + '', 16, 288, { size: 40, color: cols[rank - 1] || '#fff' });
      SPR.txt(g, ord, 16 + (rank > 9 ? 48 : 27), 310, { size: 14, color: cols[rank - 1] || '#fff' });
    }

    // lap & times
    if (this.mode !== 'tt') {
      SPR.txt(g, 'LAP ' + Math.min(p.lap, 3) + '/3', 640 - 16, 12, { size: 14, color: '#fff', align: 'right' });
      g.textAlign = 'left';
    }
    SPR.txt(g, U.fmtTime(this.time), 640 - 16, 32, { size: 14, color: '#ffe028', align: 'right' });
    g.textAlign = 'left';
    if (p.bestLap != null) {
      SPR.txt(g, 'BEST ' + U.fmtTime(p.bestLap), 640 - 16, 52, { size: 10, color: '#8ff4ff', align: 'right' });
      g.textAlign = 'left';
    }
    if (this.mode === 'tt' && p.lastSector != null) {
      SPR.txt(g, 'SECTOR ' + U.fmtTime(p.lastSector), 640 - 16, 70, { size: 10, color: '#f8a8ff', align: 'right' });
      g.textAlign = 'left';
    }

    // Immediate technique feedback: charge is only useful while the drift is
    // clean, and the quality bar reflects speed, slip angle and countersteer.
    if (p.drifting) {
      const x = 246, y = 330, w = 148;
      g.fillStyle = 'rgba(8,8,20,0.72)';
      g.fillRect(x, y, w, 20);
      g.fillStyle = '#303048';
      g.fillRect(x + 5, y + 12, w - 10, 4);
      g.fillStyle = p.driftClean ? (p.driftQuality > 0.65 ? '#f868f8' : '#68c8f8') : '#f84848';
      g.fillRect(x + 5, y + 12, (w - 10) * U.clamp(p.driftQuality, 0, 1), 4);
      SPR.txt(g, p.driftClean ? 'DRIFT ' + Math.round(p.driftQuality * 100) + '%' : 'DRIFT DIRTY', 320, y + 1, { size: 8, color: p.driftClean ? '#fff' : '#f86868', align: 'center' });
      g.textAlign = 'left';
    }

    // minimap
    if (this.mode !== 'tt') {
      const mx = 640 - 152, my = 360 - 152, ms = 140;
      g.globalAlpha = 0.85;
      // Sample the entire texture; long courses use a larger world/map pair.
      g.drawImage(this.track.map, 0, 0, this.track.map.width, this.track.map.height, mx, my, ms, ms);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1.5;
      g.strokeRect(mx - 1, my - 1, ms + 2, ms + 2);
      for (const r of this.racers) {
        const dx = mx + r.x / this.track.size * ms, dy = my + r.y / this.track.size * ms;
        if (r.isPlayer) {
          if (Math.floor(this.time * 4) % 2 === 0) {
            g.fillStyle = '#fff';
            g.fillRect(dx - 2.5, dy - 2.5, 5, 5);
          }
        } else {
          g.fillStyle = r.ch.kart;
          g.fillRect(dx - 1.5, dy - 1.5, 3, 3);
        }
      }
    }

    // countdown / finish banners
    if (this.state === 'countdown') {
      const n = Math.ceil(this.cdT - 0.6);
      if (n >= 1 && n <= 3) {
        SPR.txt(g, n + '', 320, 110, { size: 56, color: '#ffe028', align: 'center' });
        g.textAlign = 'left';
      }
      SPR.txt(g, this.track.def.name, 320, 40, { size: 18, color: '#fff', align: 'center' });
      g.textAlign = 'left';
    }
    if (this.state === 'race' && this.time < 1.2) {
      SPR.txt(g, 'GO!', 320, 116, { size: 48, color: '#68f868', align: 'center' });
      g.textAlign = 'left';
    }
    if (this.state === 'finished') {
      SPR.txt(g, 'FINISH!', 320, 100, { size: 38, color: '#ffe028', align: 'center' });
      g.textAlign = 'left';
    }
    if (p.wrongWay && !this.demo && !p.finished) {
      if (Math.floor(this.time * 3) % 2 === 0) {
        SPR.txt(g, 'WRONG WAY!', 320, 170, { size: 18, color: '#f84848', align: 'center' });
        g.textAlign = 'left';
      }
    }
    if (this.demo) {
      SPR.txt(g, 'DEMO - PRESS ANY KEY', 320, 340, { size: 10, color: '#fff', align: 'center' });
      g.textAlign = 'left';
    }
  }
}
