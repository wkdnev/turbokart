'use strict';

// ---------------------------------------------------------------------------
// Boot, integer-scale resize, fixed-timestep main loop.
// URL params for automated screenshots: ?shot=title|chars|track|race&track=N&t=SECONDS
// ---------------------------------------------------------------------------
(function () {
  const canvas = document.getElementById('game');
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';

  // fit a 16:9 canvas into the window; render in device pixels (DPR-aware,
  // capped at 2560 wide for fill-rate safety on very large displays)
  function resize() {
    const ww = window.innerWidth, wh = window.innerHeight;
    const fit = Math.min(ww / 16, wh / 9);
    const cssW = Math.max(1, Math.floor(fit * 16)), cssH = Math.max(1, Math.floor(fit * 9));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let devW = Math.round(cssW * dpr);
    devW = Math.min(devW, 2560);
    devW = Math.max(devW, 640);
    const devH = Math.round(devW * 9 / 16);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    if (canvas.width !== devW || canvas.height !== devH) {
      canvas.width = devW;
      canvas.height = devH;
    }
    MODE7.setSize(devW, devH);
  }
  window.addEventListener('resize', resize);
  resize();

  SPR.build();
  // ?nogl=1 forces the software renderer (for testing); otherwise WebGL is
  // preferred and the 2D fallback kicks in automatically if unavailable
  const earlyParams = new URLSearchParams(location.search);
  MODE7.init(earlyParams.get('nogl') === '1');
  INPUT.init();
  Game.boot();

  // Standalone Course Designer test-drive handoff. The editor stores a
  // validated local package, then opens this URL with its stable course ID.
  const testCourseId = earlyParams.get('testCourse');
  if (testCourseId && typeof COURSE_CATALOG !== 'undefined') {
    const launchTestCourse = () => {
      const testTrackIdx = COURSE_CATALOG.entries.findIndex(e => e.id === testCourseId);
      if (testTrackIdx >= 0) { Game.charIdx = 0; Game.startRace('tt', testTrackIdx); }
      else { Game.muteMsg = 'TEST COURSE NOT FOUND'; Game.muteMsgT = 4; }
    };
    Promise.resolve(COURSE_CATALOG.ready).then(launchTestCourse);
  }

  // ---- screenshot automation hooks ------------------------------------------
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot === 'selftest') {
    const out = selftest();
    console.log('[SELFTEST] ' + out.join(' | '));
    document.title = out.every(s => s.startsWith('PASS')) ? 'SELFTEST-PASS' : 'SELFTEST-FAIL';
    Game.state = 'title';
    requestAnimationFrame(function l() { Game.render(g); requestAnimationFrame(l); });
    return;
  }
  if (shot) {
    const ti = parseInt(params.get('track') || '0', 10) || 0;
    const t = Math.min(60, parseFloat(params.get('t') || '6') || 6);
    if (shot === 'chars') { Game.state = 'chars'; }
    else if (shot === 'track') {
      Game.state = 'track';
      Game.mode = 'vs';
      Game.trackIdx = Math.min(TRACKS.length - 1, ti);
    }
    else if (shot === 'race') {
      Game.charIdx = parseInt(params.get('char') || '0', 10) || 0;
      Game.startRace('vs', ti);
      // fast-forward deterministically: countdown + t seconds of racing
      const step = 1 / 60;
      const total = 3.7 + t;
      const dummyInp = { up: true, down: false, left: false, right: false, item: false, drift: false };
      for (let i = 0; i < total * 60; i++) {
        Game.race.step(step, Game.race.demo ? { up: false, down: false, left: false, right: false, item: false, drift: false } : dummyInp);
        Game.race.player.autoPilot = true; // AI drives for the shot
      }
    }
    // render a few frames so everything settles, then leave the loop running
    let frames = 0;
    const shotLoop = () => {
      Game.render(g);
      if (shot === 'race') Game.race.step(1 / 60, { up: false, down: false, left: false, right: false, item: false, drift: false });
      if (++frames < 240) requestAnimationFrame(shotLoop);
    };
    requestAnimationFrame(shotLoop);
    window.__shotReady = true;
    return;
  }

  // ---- normal loop -----------------------------------------------------------
  let last = performance.now(), acc = 0;
  const STEP = 1 / 60;
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25; // tab-back clamp
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 4) {
      Game.update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === 4) acc = 0;
    Game.render(g);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // auto-pause when the tab loses focus mid-race
  window.addEventListener('blur', () => {
    if (Game.state === 'race') { Game.state = 'pause'; Game.pauseIdx = 0; }
  });

  // ---- scripted end-to-end logic test (?shot=selftest) -----------------------
  function selftest() {
    const out = [];
    const ok = (name, cond) => out.push((cond ? 'PASS' : 'FAIL') + ' ' + name);
    const idle = { up: false, down: false, left: false, right: false, item: false, drift: false };
    try {
      // 0. vehicle data is measurable, unique and Pareto-balanced
      ok('vehicle-spec-count', VEHICLE_SPECS.length === CHARS.length && VEHICLE_BENCHMARKS.length === CHARS.length);
      ok('vehicle-metrics-finite', VEHICLE_BENCHMARKS.every(m => m.topSpeed > 0 && m.zeroToNinety > 0 && m.cornerRadius > 0));
      ok('vehicle-equal-budget', CHARS.every(c => c.sp + c.ac + c.hn === 15));
      ok('vehicle-unique-profiles', new Set(CHARS.map(c => c.sp + '/' + c.ac + '/' + c.hn)).size === CHARS.length);
      ok('vehicle-no-dominated-profile', CHARS.every((a, ai) => !CHARS.some((b, bi) => bi !== ai
        && b.sp >= a.sp && b.ac >= a.ac && b.hn >= a.hn)));
      ok('graphics-landmark-sprites', ['windmill', 'lighthouse', 'observatory', 'temple', 'portal', 'farmstead', 'farmWindmill', 'farmStart'].every(k => !!SPR.landmarks[k]));
      // 1. all tracks construct with content
      for (let i = 0; i < TRACKS.length; i++) {
        const t = new Track(i);
        ok('track' + i + '-build', t.n > 64 && t.boxes.length > 0 && !!t.map && !!t.sky && t.grid.length === 18 && t.landmarks.length >= 1 && t.decos.length > 46);
      }
      // 1b. alignment: centerline, item boxes and grid slots sit on drivable surface
      const drivable = (s) => s === SURF.ROAD || s === SURF.ICE || s === SURF.BOOST;
      for (let i = 0; i < TRACKS.length; i++) {
        const t = new Track(i);
        let centerOk = true, boxOk = true, gridOk = true;
        for (let k = 0; k < t.n; k++) {
          if (!drivable(t.surfAt(t.xs[k], t.ys[k]))) { centerOk = false; break; }
        }
        for (const b of t.boxes) if (!drivable(t.surfAt(b.x, b.y))) boxOk = false;
        for (const gs of t.grid) if (!drivable(t.surfAt(gs.x, gs.y))) gridOk = false;
        ok('track' + i + '-centerline-on-road', centerOk);
        ok('track' + i + '-boxes-on-road', boxOk);
        ok('track' + i + '-grid-on-road', gridOk);
      }
      // 1c. physics: offroad is strictly slower than road
      {
        Game.startRace('vs', 0);
        const r = Game.race;
        for (let i = 0; i < 240; i++) r.step(1 / 60, idle); // past countdown
        const p = r.player;
        // find a spot of deep grass (>130px from the centerline)
        let gx = -1, gy = -1;
        outer: for (let yy = 80; yy < 1000; yy += 40) {
          for (let xx = 80; xx < 1000; xx += 40) {
            if (r.track.surfAt(xx, yy) !== SURF.OFF) continue;
            let md = 1e9;
            for (let k = 0; k < r.track.n; k += 6) {
              const d = (r.track.xs[k] - xx) * (r.track.xs[k] - xx) + (r.track.ys[k] - yy) * (r.track.ys[k] - yy);
              if (d < md) md = d;
            }
            if (md > 130 * 130) { gx = xx; gy = yy; break outer; }
          }
        }
        const up = { up: true, down: false, left: false, right: false, item: false, drift: false };
        let grassMax = 0;
        if (gx > 0) {
          // drive AWAY from the road (direction from nearest centerline point to the spot)
          let ni = 0, nd = 1e9;
          for (let k = 0; k < r.track.n; k += 3) {
            const d = (r.track.xs[k] - gx) * (r.track.xs[k] - gx) + (r.track.ys[k] - gy) * (r.track.ys[k] - gy);
            if (d < nd) { nd = d; ni = k; }
          }
          const away = Math.atan2(gy - r.track.ys[ni], gx - r.track.xs[ni]);
          p.x = gx; p.y = gy; p.idx = -1; p.speed = 0; p.angle = away; p.fallT = 0; p.spinT = 0; p.boostT = 0;
          for (let i = 0; i < 108; i++) { r.step(1 / 60, up); grassMax = Math.max(grassMax, p.speed); }
        }
        // road top speed: autopilot on a clear stretch, away from the pack
        const [rx, ry] = r.track.pt(Math.floor(r.track.n * 0.5));
        p.x = rx; p.y = ry; p.idx = -1; p.speed = 0; p.angle = r.track.tangent(Math.floor(r.track.n * 0.5));
        p.fallT = 0; p.spinT = 0; p.boostT = 0; p.autoPilot = true;
        for (let i = 0; i < 180; i++) r.step(1 / 60, idle);
        p.autoPilot = false;
        const roadSpeed = p.speed;
        ok('offroad-slower', gx > 0 && grassMax < p.top * 0.55 && roadSpeed > p.top * 0.85);
      }
      // 2. a full VS race driven by AI to completion
      Game.charIdx = 0;
      Game.startRace('vs', 0);
      let r = Game.race;
      r.player.autoPilot = true;
      let steps = 0;
      while (!r.done && steps < 60 * 300) { r.step(1 / 60, idle); steps++; }
      ok('vs-completes', r.done);
      ok('vs-player-finished', r.player.finished);
      ok('vs-ranks', r.racers.length === 18 && r.racers.every(x => x.rank >= 0 && x.rank < 18));
      ok('vs-results-18', r.resultsList().length === 18);
      ok('vs-laps', r.player.lap >= 3 && r.player.lapTimes.length >= 3);
      // nobody stuck: the whole field is well past 1 lap when the race ends
      const progSpread = r.racers.map(x => x.prog);
      ok('vs-progress-monotonic', progSpread.every(p => p > r.track.n * 1.5));
      Game.onRaceEnd();
      ok('vs-results-state', Game.state === 'results');
      // 3. GP flow: points accumulate over two races
      Game.mode = 'gp';
      Game.gp = { pts: {}, raceIdx: 0 };
      CHARS.forEach((c, i) => { Game.gp.pts[i] = 0; });
      for (let raceN = 0; raceN < 2; raceN++) {
        Game.startRace('gp', raceN);
        r = Game.race;
        r.player.autoPilot = true;
        steps = 0;
        while (!r.done && steps < 60 * 300) { r.step(1 / 60, idle); steps++; }
        ok('gp-race' + raceN + '-completes', r.done);
        Game.onRaceEnd();
      }
      const totalPts = Object.values(Game.gp.pts).reduce((a, b) => a + b, 0);
      ok('gp-points', totalPts === GP_POINTS.reduce((a, b) => a + b, 0) * 2);
      ok('gp-raceIdx', Game.gp.raceIdx === 2);
      // 3b. Championship uses honest vehicle speed and its reduced item pool
      Game.startRace('champ', 0);
      r = Game.race;
      const rival = r.racers.find(x => !x.isPlayer);
      r.player.prog = 1000; rival.prog = 0;
      r.aiInput(rival, 1 / 60);
      ok('champ-no-rubber-band', rival.aiBoostMul === 1);
      const compItems = new Set(Array.from({ length: 200 }, () => rollCompetitiveItem(17, 18)));
      ok('champ-reduced-items', [...compItems].every(x => ['banana', 'green', 'mush', 'red'].includes(x)));
      // 4. time trial with mushroom stock
      Game.startRace('tt', 2);
      r = Game.race;
      ok('tt-solo', r.racers.length === 1 && r.player.item === 'mush');
      r.player.autoPilot = true;
      steps = 0;
      while (!r.done && steps < 60 * 300) { r.step(1 / 60, idle); steps++; }
      ok('tt-completes', r.done);
      ok('tt-sectors', r.player.sectorTimes.length >= 9 && r.player.lapSectors.length >= 3);
      ok('tt-ghost-captured', r.ghostSamples.length > 20);
      Game.onRaceEnd();
      ok('tt-result', !!Game.ttResult && Game.ttResult.total > 0);
      // 5. collision physics: rear-end crash bounces/slides and costs momentum
      {
        Game.startRace('vs', 0);
        r = Game.race;
        for (let i = 0; i < 240; i++) r.step(1 / 60, idle); // past countdown
        const a = r.racers[1], b = r.racers[2]; // both AI, away from the pack
        const [bx, by] = r.track.pt(60);
        const ang = r.track.tangent(60);
        b.x = bx; b.y = by; b.angle = ang; b.speed = 20; b.idx = -1; b.svx = b.svy = 0;
        a.x = bx - Math.cos(ang) * 16; a.y = by - Math.sin(ang) * 16;
        a.angle = ang; a.speed = 120; a.idx = -1; a.svx = a.svy = 0;
        const spA = a.speed;
        for (let i = 0; i < 10; i++) r.step(1 / 60, idle);
        const slid = Math.hypot(a.svx, a.svy) + Math.hypot(b.svx, b.svy);
        ok('collision-impulse', slid > 5 && a.speed < spA);
        for (let i = 0; i < 40; i++) r.step(1 / 60, idle);
        ok('collision-separate', U.dist(a.x, a.y, b.x, b.y) > 10);
      }
      // 6. item smoke test: force-fire every item type
      Game.startRace('vs', 1);
      r = Game.race;
      for (let i = 0; i < 240; i++) r.step(1 / 60, idle); // past countdown
      for (const it of ITEM_TYPES) {
        r.player.item = it;
        r.player.useItem(r);
        r.step(1 / 60, idle);
      }
      for (let i = 0; i < 600; i++) r.step(1 / 60, idle);
      ok('items-no-crash', true);
      // 7. gamepad mapping (face buttons cannot accidentally pause)
      {
        const fake = {
          connected: true, id: 'stub-pad',
          axes: [0.8, 0, 0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 || i === 15, value: i === 0 ? 1 : 0 }))
        };
        let swapped = false;
        try {
          Object.defineProperty(navigator, 'getGamepads', { value: () => [fake], configurable: true });
          swapped = true;
          const st = INPUT.poll();
          ok('pad-steer-analog', typeof st.steer === 'number' && st.steer > 0.5 && st.right === true);
          ok('pad-buttons', st.up === true && INPUT.pressed('confirm') && !INPUT.pressed('pause'));
          INPUT.clear();
          fake.buttons[0].pressed = false; // release A: edge must not refire
          INPUT.poll();
          ok('pad-edge-off', !INPUT.pressed('confirm'));
          INPUT.clear();
          fake.buttons[9].pressed = true;
          INPUT.poll();
          ok('pad-pause-dedicated', INPUT.pressed('start') && !INPUT.pressed('pause'));
          INPUT.clear();
          fake.buttons[9].pressed = false;
          INPUT.poll();
          INPUT.clear();
          fake.buttons[2].pressed = true;
          INPUT.poll();
          ok('pad-item-isolated', INPUT.pressed('item') && !INPUT.pressed('pause') && !INPUT.pressed('confirm'));
          INPUT.clear();
          INPUT.rumble(50, 0.5, 0.5); // must be a safe no-op without an actuator
          ok('pad-rumble-guard', true);
        } catch (e) {
          out.push('FAIL pad-stub: ' + (e && e.message));
        } finally {
          if (swapped) delete navigator.getGamepads;
        }
      }
      // 8. music file hooks: mp3 on title, course mp3 on Petal Plains, chiptune elsewhere
      {
        INPUT.clear();
        Game.state = 'title';
        Game._prevState = null;
        Game.update(1 / 60);
        ok('menu-music-hook', AUDIO._fileSrc === 'music/title.mp3');
        Game.startRace('vs', 0);
        ok('track-music-file', AUDIO._fileSrc === 'music/petal-plains.mp3');
        Game.startRace('vs', 1);
        ok('track-music-chiptune', AUDIO._fileSrc === null && AUDIO.seq === null);
        AUDIO.stopMusic();
      }
    } catch (e) {
      out.push('FAIL exception: ' + (e && e.message));
    }
    return out;
  }
})();
