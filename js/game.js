'use strict';

// ---------------------------------------------------------------------------
// Game: top-level state machine (title / menus / select / race / results /
// standings / podium) plus input handling shared by keyboard and gamepad.
// ---------------------------------------------------------------------------
const INPUT = {
  keys: {},
  pressedSet: new Set(),
  state: { up: false, down: false, left: false, right: false, item: false, drift: false, start: false, steer: null, throttle: 0, brake: 0 },
  pad: null,            // first connected gamepad (refreshed every poll)
  padPrev: [],
  padNavDir: null,
  padNavT: 0,
  padEvent: null,       // {on:true|false} set by (dis)connect events, consumed by Game

  unlockAudio() {
    AUDIO.init();
    AUDIO.resume();
  },

  init() {
    const map = {
      ArrowUp: 'up', KeyW: 'up',
      ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      Space: 'item', KeyX: 'item',
      ShiftLeft: 'drift', ShiftRight: 'drift', KeyZ: 'drift',
      Enter: 'confirm', NumpadEnter: 'confirm',
      Escape: 'pause', KeyP: 'pause',
      KeyM: 'mute'
    };
    window.addEventListener('keydown', (e) => {
      if (map[e.code] || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true;
      const k = map[e.code];
      if (k) this.pressedSet.add(k);
      this.pressedSet.add('any');
      this.unlockAudio();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('pointerdown', () => { this.unlockAudio(); this.pressedSet.add('any'); });
    window.addEventListener('gamepadconnected', () => { this.padEvent = { on: true }; this.pressedSet.add('any'); this.unlockAudio(); });
    window.addEventListener('gamepaddisconnected', () => { this.padEvent = { on: false }; });
  },

  // dual-rumble helper (no-op without a capable pad)
  rumble(ms, weak, strong) {
    const gp = this.pad;
    if (!gp || !gp.vibrationActuator || !gp.vibrationActuator.playEffect) return;
    try {
      gp.vibrationActuator.playEffect('dual-rumble', {
        duration: ms, weakMagnitude: weak, strongMagnitude: strong
      }).catch(() => {});
    } catch (e) { /* unsupported */ }
  },

  poll() {
    const s = this.state;
    s.up = !!(this.keys.ArrowUp || this.keys.KeyW);
    s.down = !!(this.keys.ArrowDown || this.keys.KeyS);
    s.left = !!(this.keys.ArrowLeft || this.keys.KeyA);
    s.right = !!(this.keys.ArrowRight || this.keys.KeyD);
    s.item = !!(this.keys.Space || this.keys.KeyX);
    s.drift = !!(this.keys.ShiftLeft || this.keys.ShiftRight || this.keys.KeyZ);
    s.start = !!(this.keys.Enter || this.keys.NumpadEnter);
    s.steer = null;
    s.throttle = s.up ? 1 : 0;
    s.brake = s.down ? 1 : 0;

    // ---- gamepad (standard mapping) ----
    this.pad = null;
    if (navigator.getGamepads) {
      for (const gp of navigator.getGamepads()) {
        if (gp && gp.connected) { this.pad = gp; break; }
      }
    }
    const gp = this.pad;
    if (gp) {
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const bv = (i) => gp.buttons[i] ? (gp.buttons[i].value || 0) : 0;
      // Polling is the only browser API available for most controllers, so
      // treat every fresh button edge as the user's audio-unlock gesture too.
      let padActivated = gp.buttons.some((button, index) =>
        !!(button && button.pressed) && !this.padPrev[index]);
      const edge = (i, name) => {
        if (b(i) && !this.padPrev[i]) {
          this.pressedSet.add(name);
          this.pressedSet.add('any');
          padActivated = true;
        }
      };
      // left stick: analog steering (with deadzone)
      const axX = gp.axes[0] || 0, axY = gp.axes[1] || 0;
      const DZ = 0.22;
      if (Math.abs(axX) > DZ) {
        s.steer = U.clamp(Math.sign(axX) * (Math.abs(axX) - DZ) / (1 - DZ), -1, 1);
      }
      if (axX < -0.55) s.left = true;
      if (axX > 0.55) s.right = true;
      // d-pad (menu navigation; steering stays on the stick)
      if (b(14)) s.left = true;
      if (b(15)) s.right = true;
      // Driving controls stay distinct from menu actions. In particular, the
      // primary face button may accelerate and confirm, but can never pause.
      if (b(0) || b(7)) s.up = true;
      if (b(1) || b(6)) s.down = true;
      s.throttle = Math.max(s.throttle, b(0) ? 1 : bv(7));
      s.brake = Math.max(s.brake, b(1) ? 1 : bv(6));
      if (b(2) || b(3)) s.item = true;
      if (b(4) || b(5)) s.drift = true;
      if (b(9)) s.start = true;
      // Standard mapping: A confirms, X/Y use items, and Back/Start (-/+ on
      // Nintendo-style pads) are the only gamepad buttons that pause a race.
      edge(0, 'confirm');
      edge(9, 'start');
      edge(8, 'pause');
      edge(12, 'up'); edge(13, 'down'); edge(14, 'left'); edge(15, 'right');
      edge(2, 'item'); edge(3, 'item');
      // stick menu navigation with auto-repeat
      const navDir = axY < -0.55 ? 'up' : axY > 0.55 ? 'down' : axX < -0.55 ? 'left' : axX > 0.55 ? 'right' : null;
      if (navDir !== this.padNavDir) {
        this.padNavDir = navDir;
        this.padNavT = performance.now() + 400;
        if (navDir) { this.pressedSet.add(navDir); this.pressedSet.add('any'); padActivated = true; }
      } else if (navDir && performance.now() >= this.padNavT) {
        this.pressedSet.add(navDir);
        this.padNavT = performance.now() + 150;
      }
      if (padActivated) this.unlockAudio();
      this.padPrev = gp.buttons.map(x => !!(x && x.pressed));
    } else {
      this.padNavDir = null;
    }
    return s;
  },

  pressed(k) { return this.pressedSet.has(k); },
  clear() { this.pressedSet.clear(); }
};

// ---------------------------------------------------------------------------
const Game = {
  state: 'title',      // title | menu | chars | track | race | results | standings | podium | pause
  race: null,
  menuIdx: 0,
  charIdx: 0,
  trackIdx: 0,
  mode: 'gp',
  gp: null,            // { pts: {charIdx->points}, raceIdx }
  attractT: 0,
  startPressed: false,
  pauseIdx: 0,
  blinkT: 0,

  MENU_ITEMS: ['GRAND PRIX', 'CHAMPIONSHIP', 'VS RACE', 'TIME TRIAL', 'IMPORT COURSE', 'COURSE DESIGNER'],

  boot() {
    this.state = 'title';
    this.attractT = 0;
    if (typeof COURSE_CATALOG !== 'undefined') COURSE_CATALOG.initImportUI();
  },

  startRace(mode, trackIdx) {
    this.mode = mode;
    // grid order: pole first
    let order;
    if ((mode === 'gp' || mode === 'champ') && this.gp && this.gp.raceIdx > 0) {
      order = Object.keys(this.gp.pts).map(Number)
        .sort((a, b) => this.gp.pts[b] - this.gp.pts[a]);
    } else if (mode === 'tt') {
      order = [this.charIdx];
    } else {
      order = CHARS.map((c, i) => i).filter(i => i !== this.charIdx);
      // player starts mid-pack (9th of 18) in race 1 / VS
      order.splice(8, 0, this.charIdx);
    }
    this.race = new Race(this, {
      mode, trackIdx, playerChar: this.charIdx, gridOrder: order
    });
    this.state = 'race';
    AUDIO.stopMusic();
    const musicFile = this.race.track.def.music;
    if (musicFile && !this.race.demo) AUDIO.playFile(musicFile); // course mp3 if provided
    else AUDIO.playMusic(this.race.demo ? 'title' : (AUDIO.TRACK_THEMES[trackIdx] || 'plains'));
  },

  startDemo() {
    const t = U.irand(0, TRACKS.length - 1);
    const order = CHARS.map((c, i) => i);
    this.race = new Race(this, { mode: 'vs', trackIdx: t, playerChar: 0, gridOrder: order, demo: true });
    this.race.demo = true;
    this.race.player.autoPilot = true;
    this.state = 'demo';
    AUDIO.stopMusic();
  },

  onRaceEnd() {
    const race = this.race;
    AUDIO.engineStop();
    if (this.mode === 'tt') {
      const p = race.player;
      const key = timeTrialKey(race.trackIdx, p.charIdx);
      let rec = null;
      try { rec = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
      const isRecord = !rec || p.finishTime < rec.total;
      if (isRecord) {
        try {
          localStorage.setItem(key, JSON.stringify({
            total: p.finishTime,
            best: p.bestLap,
            lapSectors: p.lapSectors,
            ghost: race.ghostSamples
          }));
        } catch (e) {}
      }
      this.ttResult = { total: p.finishTime, best: p.bestLap, sectors: p.sectorTimes, isRecord, rec };
      this.state = 'results';
      AUDIO.playMusic('fanfare');
      return;
    }
    const list = race.resultsList();
    if (this.mode === 'gp' || this.mode === 'champ') {
      list.forEach((e, i) => {
        this.gp.pts[e.racer.charIdx] += GP_POINTS[i];
      });
      this.gp.raceIdx++;
    }
    this.state = 'results';
    AUDIO.playMusic('fanfare');
  },

  update(dt) {
    INPUT.poll();
    this.blinkT += dt;
    const confirmPressed = INPUT.pressed('confirm') || INPUT.pressed('start');
    this.startPressed = confirmPressed;

    // music: the title/selection screens play the mp3; races handle their own
    if (this.state !== this._prevState) {
      this._prevState = this.state;
      if (this.state === 'title' || this.state === 'menu' || this.state === 'chars' || this.state === 'track') {
        AUDIO.playFile('music/title.mp3');
      }
    }

    if (INPUT.pressed('mute')) {
      const m = AUDIO.toggleMute();
      this.muteMsg = m ? 'SOUND OFF' : 'SOUND ON';
      this.muteMsgT = 1.2;
    }
    if (INPUT.padEvent) {
      this.muteMsg = INPUT.padEvent.on ? 'CONTROLLER CONNECTED' : 'CONTROLLER DISCONNECTED';
      this.muteMsgT = 1.5;
      INPUT.padEvent = null;
    }
    if (this.muteMsgT > 0) this.muteMsgT -= dt;

    switch (this.state) {
      case 'title':
        this.attractT += dt;
        if (INPUT.pressed('any')) {
          this.state = 'menu';
          this.menuIdx = 0;
          AUDIO.sfx('select');
        } else if (this.attractT > 10) {
          this.startDemo();
        }
        break;

      case 'demo':
        this.race.step(dt, { up: false, down: false, left: false, right: false, item: false, drift: false });
        if (INPUT.pressed('any')) {
          this.race = null;
          AUDIO.engineStop();
          this.state = 'title';
          this.attractT = 0;
        }
        break;

      case 'menu': {
        const n = this.MENU_ITEMS.length;
        if (INPUT.pressed('up')) { this.menuIdx = (this.menuIdx + n - 1) % n; AUDIO.sfx('click'); }
        if (INPUT.pressed('down')) { this.menuIdx = (this.menuIdx + 1) % n; AUDIO.sfx('click'); }
        if (confirmPressed) {
          if (this.menuIdx === 4) {
            if (typeof COURSE_CATALOG !== 'undefined') COURSE_CATALOG.openImporter();
            AUDIO.sfx('select'); break;
          }
          if (this.menuIdx === 5) {
            AUDIO.sfx('select'); window.location.href = 'course-designer/index.html'; break;
          }
          this.mode = ['gp', 'champ', 'vs', 'tt'][this.menuIdx];
          this.state = 'chars';
          this.charIdx = 0;
          AUDIO.sfx('select');
        }
        break;
      }

      case 'chars': {
        const N = CHARS.length;
        if (INPUT.pressed('left')) { this.charIdx = (this.charIdx + N - 1) % N; AUDIO.sfx('click'); }
        if (INPUT.pressed('right')) { this.charIdx = (this.charIdx + 1) % N; AUDIO.sfx('click'); }
        if (INPUT.pressed('up')) { this.charIdx = (this.charIdx + N - 6) % N; AUDIO.sfx('click'); }
        if (INPUT.pressed('down')) { this.charIdx = (this.charIdx + 6) % N; AUDIO.sfx('click'); }
        if (INPUT.pressed('pause')) { this.state = 'menu'; AUDIO.sfx('click'); break; }
        if (confirmPressed) {
          AUDIO.sfx('select');
          if (this.mode === 'gp' || this.mode === 'champ') {
            this.gp = { pts: {}, raceIdx: 0 };
            CHARS.forEach((c, i) => { this.gp.pts[i] = 0; });
            this.startRace(this.mode, 0);
          } else {
            this.state = 'track';
            this.trackIdx = 0;
          }
        }
        break;
      }

      case 'track': {
        const courseCount = typeof COURSE_CATALOG !== 'undefined' ? COURSE_CATALOG.count()
          : (typeof TRACKS !== 'undefined' ? TRACKS.length : 1);
        if (INPUT.pressed('left')) { this.trackIdx = (this.trackIdx + courseCount - 1) % courseCount; AUDIO.sfx('click'); }
        if (INPUT.pressed('right')) { this.trackIdx = (this.trackIdx + 1) % courseCount; AUDIO.sfx('click'); }
        if (INPUT.pressed('pause')) { this.state = 'chars'; AUDIO.sfx('click'); break; }
        if (confirmPressed) {
          AUDIO.sfx('select');
          this.startRace(this.mode, this.trackIdx);
        }
        break;
      }

      case 'race': {
        const r = this.race;
        if (INPUT.pressed('pause') || INPUT.pressed('start')) {
          this.state = 'pause';
          this.pauseIdx = 0;
          AUDIO.engineSet(0, false);
          AUDIO.sfx('click');
          break;
        }
        r.step(dt, INPUT.state);
        if (r.done) this.onRaceEnd();
        break;
      }

      case 'pause': {
        const items = ['RESUME', 'RESTART', 'QUIT TO TITLE'];
        if (INPUT.pressed('up')) { this.pauseIdx = (this.pauseIdx + 2) % 3; AUDIO.sfx('click'); }
        if (INPUT.pressed('down')) { this.pauseIdx = (this.pauseIdx + 1) % 3; AUDIO.sfx('click'); }
        if (INPUT.pressed('pause') || (confirmPressed && this.pauseIdx === 0)) {
          this.state = 'race'; AUDIO.sfx('click'); break;
        }
        if (confirmPressed) {
          AUDIO.sfx('select');
          if (this.pauseIdx === 1) {
            AUDIO.engineStop();
            this.startRace(this.mode, this.race.trackIdx);
          } else if (this.pauseIdx === 2) {
            AUDIO.engineStop();
            this.race = null;
            this.state = 'title';
            this.attractT = 0;
          }
        }
        break;
      }

      case 'results':
        if (confirmPressed) {
          AUDIO.sfx('select');
          if (this.mode === 'gp' || this.mode === 'champ') {
            if (this.gp.raceIdx >= TRACKS.length) { this.state = 'podium'; AUDIO.playMusic('fanfare'); }
            else { this.state = 'standings'; AUDIO.playMusic('title'); }
          } else {
            // vs / tt → back to track select (mp3 restarts via the state hook)
            this.state = 'track';
          }
        }
        break;

      case 'standings':
        if (confirmPressed) {
          AUDIO.sfx('select');
          this.startRace(this.mode, this.gp.raceIdx);
        }
        break;

      case 'podium':
        if (confirmPressed) {
          AUDIO.sfx('select');
          this.state = 'title';
          this.attractT = 0;
          this.gp = null;
        }
        break;
    }

    INPUT.clear();
  },

  // ---------------------------------------------------------------------------
  render(g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, MODE7.W, MODE7.H);

    // screens are laid out in 640x360 virtual units (race draws its own world)
    const vs = MODE7.H / 360;
    g.save();
    g.setTransform(vs, 0, 0, vs, 0, 0);

    switch (this.state) {
      case 'title': this.renderTitle(g); break;
      case 'demo': g.restore(); this.race.render(g); g.save(); g.setTransform(vs, 0, 0, vs, 0, 0); break;
      case 'menu': this.renderTitle(g, true); this.renderMenu(g); break;
      case 'chars': this.renderChars(g); break;
      case 'track': this.renderTrackSelect(g); break;
      case 'race': g.restore(); this.race.render(g); g.save(); g.setTransform(vs, 0, 0, vs, 0, 0); break;
      case 'pause': g.restore(); this.race.render(g); g.save(); g.setTransform(vs, 0, 0, vs, 0, 0); this.renderPause(g); break;
      case 'results': this.renderResults(g); break;
      case 'standings': this.renderStandings(g); break;
      case 'podium': this.renderPodium(g); break;
    }

    if (this.muteMsgT > 0) {
      SPR.txt(g, this.muteMsg, 320, 8, { size: 10, color: '#8ff4ff', align: 'center' });
      g.textAlign = 'left';
    }
    g.restore();
  },

  renderTitle(g, dim) {
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#1a2a6a');
    grad.addColorStop(0.55, '#4a3a9a');
    grad.addColorStop(1, '#181828');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);
    // stars
    g.fillStyle = '#fff';
    for (let i = 0; i < 80; i++) {
      const x = (i * 53) % 640, y = (i * 31) % 190;
      g.globalAlpha = 0.25 + ((i * 7) % 10) / 14;
      g.fillRect(x, y, 2, 2);
    }
    g.globalAlpha = 1;
    // road stripe
    g.fillStyle = '#33334a';
    g.beginPath();
    g.moveTo(230, 360); g.lineTo(292, 165); g.lineTo(348, 165); g.lineTo(410, 360);
    g.closePath(); g.fill();
    g.fillStyle = '#f2e15a';
    g.fillRect(317, 165, 6, 195);
    // karts parade
    for (let i = 0; i < 9; i++) {
      const img = SPR.karts[i].frames[0];
      g.drawImage(img, 56 + i * 60, 268 + (i % 2) * 10, 42, 36);
    }
    // logo
    SPR.txt(g, 'TURBO KART', 320, 56, { size: 52, color: '#ffe028', align: 'center', shadowColor: '#a04800' });
    g.textAlign = 'left';
    SPR.txt(g, 'G P', 320, 116, { size: 30, color: '#27e6ff', align: 'center', shadowColor: '#083a78' });
    g.textAlign = 'left';
    SPR.txt(g, 'a neo-retro racing tribute', 320, 158, { size: 11, color: '#d8c8ff', align: 'center' });
    g.textAlign = 'left';
    if (!dim && Math.floor(this.blinkT * 2) % 2 === 0) {
      SPR.txt(g, 'PRESS ENTER', 320, 196, { size: 16, color: '#fff', align: 'center' });
      g.textAlign = 'left';
    }
    SPR.txt(g, 'arrows/WASD or gamepad - X/space item - Z/shift drift - M mute', 320, 342, { size: 9, color: '#a8a8c8', align: 'center' });
    g.textAlign = 'left';
  },

  renderMenu(g) {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(196, 126, 248, 190);
    g.strokeStyle = '#ffe028';
    g.lineWidth = 2;
    g.strokeRect(198, 128, 244, 186);
    this.MENU_ITEMS.forEach((m, i) => {
      const sel = i === this.menuIdx;
      SPR.txt(g, (sel ? '> ' : '  ') + m, 216, 140 + i * 27, { size: 14, color: sel ? '#ffe028' : '#fff' });
    });
  },

  renderChars(g) {
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#181840');
    grad.addColorStop(1, '#301040');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);
    SPR.txt(g, 'CHOOSE YOUR RACER', 320, 12, { size: 18, color: '#ffe028', align: 'center' });
    g.textAlign = 'left';

    // 18 racers: 6 columns x 3 rows
    for (let i = 0; i < CHARS.length; i++) {
      const col = i % 6, row = Math.floor(i / 6);
      const x = 17 + col * 104, y = 44 + row * 94;
      const sel = i === this.charIdx;
      g.fillStyle = sel ? 'rgba(255,224,40,0.18)' : 'rgba(0,0,0,0.4)';
      g.fillRect(x - 3, y - 3, 100, 88);
      if (sel) {
        g.strokeStyle = '#ffe028'; g.lineWidth = 2;
        g.strokeRect(x - 3, y - 3, 100, 88);
      }
      const authoredPortrait = SPR.authoredPortraitFrame(i);
      g.drawImage(authoredPortrait || SPR.karts[i].frames[0], x + 25, y + 5, 44, 37);
      SPR.txt(g, CHARS[i].name, x + 47, y + 44, { size: 9, color: sel ? '#ffe028' : '#fff', align: 'center' });
      g.textAlign = 'left';
      // stat bars
      // These bars are normalized measured outcomes (terminal speed, 0-90%,
      // stable corner radius), not a second set of decorative character values.
      const bars = VEHICLE_BARS[i];
      const stats = [[bars.speed, '#f86868'], [bars.accel, '#68f868'], [bars.handling, '#68c8f8']];
      stats.forEach(([v, c], k) => {
        g.fillStyle = '#333';
        g.fillRect(x + 12, y + 56 + k * 8, 70, 4);
        g.fillStyle = c;
        g.fillRect(x + 12, y + 56 + k * 8, v / 8 * 70, 4);
      });
    }
    SPR.txt(g, 'SPD', 14, 336, { size: 9, color: '#f86868' });
    SPR.txt(g, 'ACC', 44, 336, { size: 9, color: '#68f868' });
    SPR.txt(g, 'HND', 74, 336, { size: 9, color: '#68c8f8' });
    const bm = VEHICLE_BENCHMARKS[this.charIdx];
    SPR.txt(g, 'TOP ' + Math.round(bm.topSpeed) + '  0-90 ' + bm.zeroToNinety.toFixed(2) + 's  TURN ' + Math.round(bm.cornerRadius), 320, 318, { size: 9, color: '#d8d8f8', align: 'center' });
    SPR.txt(g, 'ENTER: confirm   ESC: back', 320, 336, { size: 9, color: '#a8a8c8', align: 'center' });
    g.textAlign = 'left';
  },

  renderTrackSelect(g) {
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#101028');
    grad.addColorStop(1, '#201038');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);
    SPR.txt(g, this.mode === 'tt' ? 'TIME TRIAL - PICK A COURSE' : 'VS RACE - PICK A COURSE', 320, 14, { size: 15, color: '#ffe028', align: 'center' });
    g.textAlign = 'left';
    // preview of selected track (cached — Track construction is expensive)
    const catalogRevision = typeof COURSE_CATALOG !== 'undefined' ? COURSE_CATALOG.revision : 0;
    if (!this._trackPreview || this._trackPreviewIdx !== this.trackIdx || this._trackPreviewCatalogRevision !== catalogRevision) {
      this._trackPreview = new Track(this.trackIdx);
      this._trackPreviewIdx = this.trackIdx;
      this._trackPreviewCatalogRevision = catalogRevision;
    }
    const t = this._trackPreview;
    g.drawImage(t.map, 0, 0, t.map.width, t.map.height, 230, 44, 180, 180);
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.strokeRect(229, 43, 182, 182);
    SPR.txt(g, '<', 196, 124, { size: 22, color: '#ffe028' });
    SPR.txt(g, '>', 424, 124, { size: 22, color: '#ffe028' });
    SPR.txt(g, t.def.name, 320, 240, { size: 15, color: '#fff', align: 'center' });
    g.textAlign = 'left';
    SPR.txt(g, t.def.sub, 320, 262, { size: 10, color: '#8ff4ff', align: 'center' });
    g.textAlign = 'left';
    if (this.mode === 'tt') {
      let rec = null;
      try { rec = JSON.parse(localStorage.getItem(timeTrialKey(this.trackIdx, this.charIdx)) || 'null'); } catch (e) {}
      SPR.txt(g, rec ? 'RECORD: ' + U.fmtTime(rec.total) : 'NO RECORD YET', 320, 282, { size: 10, color: '#f8a848', align: 'center' });
      g.textAlign = 'left';
    }
    // dots
    const courseCount = typeof COURSE_CATALOG !== 'undefined' ? COURSE_CATALOG.count()
      : (typeof TRACKS !== 'undefined' ? TRACKS.length : 1);
    const dotGap = Math.min(13, 260 / Math.max(1, courseCount - 1));
    const dotStart = 320 - ((courseCount - 1) * dotGap + 8) / 2;
    for (let i = 0; i < courseCount; i++) {
      g.fillStyle = i === this.trackIdx ? '#ffe028' : '#555';
      g.fillRect(dotStart + i * dotGap, 318, 8, 8);
    }
    if (typeof COURSE_CATALOG !== 'undefined' && COURSE_CATALOG.get(this.trackIdx).source === 'local') {
      SPR.txt(g, 'LOCAL CREATOR COURSE', 320, 300, { size: 8, color: '#a8ffc8', align: 'center' });
      g.textAlign = 'left';
    }
  },

  renderPause(g) {
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, 0, 640, 360);
    SPR.txt(g, 'PAUSED', 320, 96, { size: 28, color: '#fff', align: 'center' });
    g.textAlign = 'left';
    ['RESUME', 'RESTART', 'QUIT TO TITLE'].forEach((m, i) => {
      const sel = i === this.pauseIdx;
      SPR.txt(g, (sel ? '> ' : '  ') + m, 258, 150 + i * 26, { size: 14, color: sel ? '#ffe028' : '#fff' });
    });
  },

  renderResults(g) {
    const race = this.race;
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#181840');
    grad.addColorStop(1, '#281030');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);

    if (this.mode === 'tt') {
      const r = this.ttResult;
      SPR.txt(g, 'TIME TRIAL RESULTS', 320, 56, { size: 20, color: '#ffe028', align: 'center' });
      g.textAlign = 'left';
      SPR.txt(g, race.track.def.name, 320, 92, { size: 13, color: '#8ff4ff', align: 'center' });
      g.textAlign = 'left';
      SPR.txt(g, 'TOTAL  ' + U.fmtTime(r.total), 320, 134, { size: 16, color: '#fff', align: 'center' });
      g.textAlign = 'left';
      SPR.txt(g, 'BEST LAP  ' + U.fmtTime(r.best), 320, 164, { size: 13, color: '#a8ffc8', align: 'center' });
      g.textAlign = 'left';
      if (r.sectors && r.sectors.length >= 3) {
        const last = r.sectors.slice(-3);
        SPR.txt(g, 'SECTORS  ' + last.map(U.fmtTime).join('  '), 320, 184, { size: 9, color: '#f8a8ff', align: 'center' });
        g.textAlign = 'left';
      }
      if (r.isRecord && Math.floor(this.blinkT * 2) % 2 === 0) {
        SPR.txt(g, '** NEW RECORD **', 320, 200, { size: 14, color: '#ffe028', align: 'center' });
        g.textAlign = 'left';
      }
      SPR.txt(g, 'ENTER: continue', 320, 268, { size: 10, color: '#a8a8c8', align: 'center' });
      g.textAlign = 'left';
      return;
    }

    const list = race.resultsList();
    SPR.txt(g, 'RACE RESULTS', 320, 10, { size: 16, color: '#ffe028', align: 'center' });
    g.textAlign = 'left';
    SPR.txt(g, race.track.def.name, 320, 32, { size: 10, color: '#8ff4ff', align: 'center' });
    g.textAlign = 'left';
    // 18 racers: two columns of 9
    list.forEach((e, i) => {
      const half = i < 9 ? 0 : 1;
      const j = i % 9;
      const y = 54 + j * 30;
      const x = half === 0 ? 26 : 336;
      const isP = e.racer.isPlayer;
      if (isP) {
        g.fillStyle = 'rgba(255,224,40,0.15)';
        g.fillRect(x - 6, y - 4, 286, 24);
      }
      const col = ['#ffe028', '#d8d8d8', '#f0a028'][i] || '#fff';
      SPR.txt(g, (i + 1) + '', x, y, { size: 13, color: col });
      g.drawImage(SPR.karts[e.racer.charIdx].frames[0], x + 32, y - 1, 23, 19);
      SPR.txt(g, CHARS[e.racer.charIdx].name, x + 62, y + 2, { size: 11, color: isP ? '#ffe028' : '#fff' });
      SPR.txt(g, U.fmtTime(e.time), x + 148, y + 3, { size: 9, color: '#a8ffc8' });
      if (this.mode === 'gp' || this.mode === 'champ') {
        SPR.txt(g, '+' + GP_POINTS[i], x + 240, y + 2, { size: 11, color: '#f8a848' });
      }
    });
    if (Math.floor(this.blinkT * 2) % 2 === 0) {
      SPR.txt(g, 'ENTER: continue', 320, 336, { size: 10, color: '#a8a8c8', align: 'center' });
      g.textAlign = 'left';
    }
  },

  renderStandings(g) {
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#101028');
    grad.addColorStop(1, '#181038');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);
    SPR.txt(g, this.mode === 'champ' ? 'CHAMPIONSHIP STANDINGS' : 'GRAND PRIX STANDINGS', 320, 18, { size: 18, color: '#ffe028', align: 'center' });
    g.textAlign = 'left';
    SPR.txt(g, 'after race ' + this.gp.raceIdx + ' of 5', 320, 44, { size: 10, color: '#8ff4ff', align: 'center' });
    g.textAlign = 'left';
    const order = Object.keys(this.gp.pts).map(Number).sort((a, b) => this.gp.pts[b] - this.gp.pts[a]);
    // 18 racers: two columns of 9
    order.forEach((ci, i) => {
      const half = i < 9 ? 0 : 1;
      const j = i % 9;
      const y = 62 + j * 27;
      const x = half === 0 ? 66 : 366;
      const isP = ci === this.charIdx;
      if (isP) {
        g.fillStyle = 'rgba(255,224,40,0.15)';
        g.fillRect(x - 8, y - 4, 226, 22);
      }
      SPR.txt(g, (i + 1) + '', x, y, { size: 12, color: '#fff' });
      g.drawImage(SPR.karts[ci].frames[0], x + 28, y - 2, 22, 19);
      SPR.txt(g, CHARS[ci].name, x + 58, y + 1, { size: 11, color: isP ? '#ffe028' : '#fff' });
      SPR.txt(g, this.gp.pts[ci] + ' PTS', x + 146, y + 1, { size: 11, color: '#f8a848' });
    });
    SPR.txt(g, 'NEXT: ' + TRACKS[this.gp.raceIdx].name, 320, 62 + 9 * 27 + 8, { size: 11, color: '#a8ffc8', align: 'center' });
    g.textAlign = 'left';
  },

  renderPodium(g) {
    const grad = g.createLinearGradient(0, 0, 0, 360);
    grad.addColorStop(0, '#301860');
    grad.addColorStop(1, '#101028');
    g.fillStyle = grad;
    g.fillRect(0, 0, 640, 360);
    // confetti
    for (let i = 0; i < 90; i++) {
      const x = (i * 47 + Math.floor(this.blinkT * 30) * (3 + i % 5)) % 640;
      const y = (i * 29 + Math.floor(this.blinkT * 60)) % 320;
      g.fillStyle = ['#ffe028', '#f868c0', '#27e6ff', '#68f868'][i % 4];
      g.fillRect(x, y, 3, 3);
    }
    const order = Object.keys(this.gp.pts).map(Number).sort((a, b) => this.gp.pts[b] - this.gp.pts[a]);
    SPR.txt(g, 'CHAMPION!', 320, 24, { size: 26, color: '#ffe028', align: 'center' });
    g.textAlign = 'left';
    // podium blocks
    const px = [292, 166, 418], ph = [80, 56, 44], pi = [0, 1, 2];
    pi.forEach((place, k) => {
      const ci = order[place];
      const x = px[k], h = ph[k];
      g.fillStyle = ['#c8a838', '#a8a8b8', '#a87838'][place];
      g.fillRect(x, 320 - h, 56, h);
      SPR.txt(g, (place + 1) + '', x + 28, 320 - h + 8, { size: 18, color: '#fff', align: 'center' });
      g.textAlign = 'left';
      g.drawImage(SPR.karts[ci].frames[0], x + 6, 320 - h - 38, 44, 37);
      SPR.txt(g, CHARS[ci].name, x + 28, 320 - h - 50, { size: 10, color: '#fff', align: 'center' });
      g.textAlign = 'left';
    });
    g.drawImage(SPR.trophy, 296, 320 - 80 - 38 - 62, 48, 48);
    const playerRank = order.indexOf(this.charIdx) + 1;
    SPR.txt(g, 'YOU FINISHED ' + playerRank + (['st','nd','rd'][playerRank - 1] || 'th'), 320, 340, { size: 11, color: '#fff', align: 'center' });
    g.textAlign = 'left';
  }
};
