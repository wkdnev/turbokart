'use strict';

// ---------------------------------------------------------------------------
// SPR: detailed procedural sprites plus optional authored raster landmarks.
// Raster assets load asynchronously and always have a procedural fallback.
// ---------------------------------------------------------------------------
const SPR = {
  karts: [],      // per character: { frames:[4], white:[4] }
  items: {},      // world sprites + 64px HUD icons
  decos: {},      // trackside decorations per theme
  landmarks: {},  // large course-specific billboard sprites
  external: {},   // optional authored PNG assets
  trophy: null,

  shade(hex, f) { // f>1 lighten, f<1 darken
    const n = parseInt(hex.slice(1), 16);
    const r = U.clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
    const g = U.clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
    const b = U.clamp(Math.round((n & 255) * f), 0, 255);
    return `rgb(${r},${g},${b})`;
  },

  // -- tiny vector helpers (in logical coords, ctx is pre-scaled) ------------
  rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  },
  circ(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); },
  ell(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); },
  poly(g, pts) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
  },
  vgrad(g, x, y, h, c1, c2) {
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    return gr;
  },

  build() {
    this.loadExternalAssets();
    this.buildShadow();
    for (const ch of CHARS) this.karts.push(this.buildKart(ch));
    this.buildItems();
    this.buildDecos();
    this.buildLandmarks();
    this.buildTrophy();
  },

  loadExternalAssets() {
    if (typeof Image === 'undefined') return;
    const load = (key, src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.external[key] = img;
      return img;
    };
    load('petalWindmill', 'assets/landmarks/petal-windmill-game.png');
    load('mooMooFarmstead', 'assets/landmarks/moo-moo-farmstead.png');
    load('mooMooCow', 'assets/decos/moo-moo-cow.png');
    this.external.authoredKartFrames = {};
    this.external.modularRacers = {};
    for (const [charIndex, visual] of Object.entries(RACER_VISUALS)) {
      const driverSpec = DRIVER_MODULES[visual.driver];
      const kartSpec = KART_MODULES[visual.kart];
      const combined = Array.from({ length: visual.combinedFrames }, (_, i) =>
        load('modularCombined' + charIndex + '-' + i, visual.combinedPath + '/frame-' + i + '.png'));
      const driver = Array.from({ length: driverSpec.frames }, (_, i) =>
        load('modularDriver' + charIndex + '-' + i, driverSpec.path + '/frame-' + i + '.png'));
      const kart = Array.from({ length: kartSpec.frames }, (_, i) =>
        load('modularKart' + charIndex + '-' + i, kartSpec.path + '/frame-' + i + '.png'));
      this.external.modularRacers[charIndex] = { visual, driverSpec, kartSpec, combined, driver, kart };
      this.external.authoredKartFrames[charIndex] = combined;
    }
    // Stable named aliases keep diagnostics and older integrations simple.
    const cherky = this.external.modularRacers[0];
    const callie = this.external.modularRacers[1];
    const nova = this.external.modularRacers[2];
    const trix = this.external.modularRacers[3];
    const grom = this.external.modularRacers[4];
    const penny = this.external.modularRacers[5];
    const zed = this.external.modularRacers[6];
    const mochi = this.external.modularRacers[7];
    const bolt = this.external.modularRacers[8];
    const fang = this.external.modularRacers[9];
    const luna = this.external.modularRacers[10];
    const rex = this.external.modularRacers[11];
    const jazz = this.external.modularRacers[12];
    const orbit = this.external.modularRacers[13];
    const pip = this.external.modularRacers[14];
    const vex = this.external.modularRacers[15];
    const frost = this.external.modularRacers[16];
    const percy = this.external.modularRacers[17];
    if (cherky) this.external.cherkyFrames = cherky.combined;
    if (callie) this.external.callieFrames = callie.combined;
    if (nova) this.external.novaFrames = nova.combined;
    if (trix) this.external.trixFrames = trix.combined;
    if (grom) this.external.gromFrames = grom.combined;
    if (penny) this.external.pennyFrames = penny.combined;
    if (zed) this.external.zedFrames = zed.combined;
    if (mochi) this.external.mochiFrames = mochi.combined;
    if (bolt) this.external.boltFrames = bolt.combined;
    if (fang) this.external.fangFrames = fang.combined;
    if (luna) this.external.lunaFrames = luna.combined;
    if (rex) this.external.rexFrames = rex.combined;
    if (jazz) this.external.jazzFrames = jazz.combined;
    if (orbit) this.external.orbitFrames = orbit.combined;
    if (pip) this.external.pipFrames = pip.combined;
    if (vex) this.external.vexFrames = vex.combined;
    if (frost) this.external.frostFrames = frost.combined;
    if (percy) this.external.percyFrames = percy.combined;
  },

  modularSpec(charIndex) {
    return typeof RACER_VISUALS !== 'undefined' ? RACER_VISUALS[charIndex] || null : null;
  },

  authoredRacerLayers(charIndex, frameIndex) {
    const racers = this.external.modularRacers;
    const racer = racers && racers[charIndex];
    if (!racer) return null;
    const combined = racer.combined[frameIndex];
    const kart = racer.kart[frameIndex];
    const driver = racer.driver[frameIndex];
    const ready = img => img && img.complete && img.naturalWidth > 0;
    if (!ready(combined) || !ready(kart) || !ready(driver)) return null;
    return {
      combined, kart, driver, frameIndex,
      sockets: racer.kartSpec.sockets[frameIndex] || {},
      visual: racer.visual,
      driverSpec: racer.driverSpec
    };
  },

  authoredKartFrame(charIndex, frameIndex) {
    const set = this.external.authoredKartFrames;
    const frames = set && set[charIndex];
    const img = frames && frames[frameIndex];
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  },

  authoredCherkyFrame(index) {
    return this.authoredKartFrame(0, index);
  },

  authoredPortraitFrame(charIndex) {
    const visual = this.modularSpec(charIndex);
    return this.authoredKartFrame(charIndex, visual ? visual.portraitFrame : 3);
  },

  // soft elliptical contact shadow, pre-rendered once and drawn scaled
  buildShadow() {
    const [c, g] = U.canvas(64, 24);
    g.save();
    g.translate(32, 12);
    g.scale(1, 0.375);
    const grd = g.createRadialGradient(0, 0, 2, 0, 0, 30);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.7, 'rgba(0,0,0,0.22)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill();
    g.restore();
    this.shadow = c;
  },

  // shared wheel: tire, rim, spokes, hub nut
  wheel(g, wx, wy, nut) {
    this.rr(g, wx, wy, 5.5, 8.5, 1.8);
    g.fillStyle = this.vgrad(g, 0, wy, 8.5, '#2e2e3a', '#0a0a10');
    g.fill();
    // tread blocks stay readable during close camera shots
    g.strokeStyle = 'rgba(210,210,225,0.38)'; g.lineWidth = 0.35;
    for (let ty = wy + 1.4; ty < wy + 8; ty += 1.7) {
      g.beginPath(); g.moveTo(wx + 0.5, ty); g.lineTo(wx + 1.45, ty + 0.45); g.stroke();
      g.beginPath(); g.moveTo(wx + 4.05, ty + 0.45); g.lineTo(wx + 5, ty); g.stroke();
    }
    this.circ(g, wx + 2.75, wy + 4.5, 1.9);
    g.fillStyle = this.vgrad(g, 0, wy + 2.6, 3.8, '#9a9aaa', '#4a4a58');
    g.fill();
    g.strokeStyle = '#3a3a46'; g.lineWidth = 0.55;
    for (const a of [0.3, 2.4, 4.5]) {
      g.beginPath();
      g.moveTo(wx + 2.75 + Math.cos(a) * 1.7, wy + 4.5 + Math.sin(a) * 1.7);
      g.lineTo(wx + 2.75 - Math.cos(a) * 1.7, wy + 4.5 - Math.sin(a) * 1.7);
      g.stroke();
    }
    this.circ(g, wx + 2.75, wy + 4.5, 0.65);
    g.fillStyle = nut || '#c8c8d4'; g.fill();
  },

  KART_DIRS: [[0,0],[1,0],[2,0],[3,0],[0,0],[3,1],[2,1],[1,1]],

  buildKart(ch) {
    const frames = [], white = [];
    for (let lean = 0; lean < 4; lean++) {
      const [c, g] = U.canvas(104, 88);
      g.scale(4, 4);
      this.drawKart(g, ch, lean);
      frames.push(c);
      const [wc, wg] = U.canvas(104, 88);
      wg.drawImage(c, 0, 0);
      wg.globalCompositeOperation = 'source-in';
      wg.fillStyle = '#ffffff';
      wg.fillRect(0, 0, 104, 88);
      white.push(wc);
    }
    return { frames, white };
  },

  // kart viewed from behind; `lean` fakes a turning pose 0..3
  drawKart(g, ch, lean) {
    if (ch.detail) { this.drawKartDetail(g, ch, lean); return; }
    const k = ch.kart, kd = this.shade(k, 0.55), kl = this.shade(k, 1.3);
    const lx = lean;
    g.lineWidth = 0.5;
    // wheels: tire + spoked rim
    for (const wx of [1.6, 18.9]) this.wheel(g, wx, 12, null);
    // rear bumper + diffuser fins
    this.rr(g, 5.5, 18, 15, 2, 1);
    g.fillStyle = this.shade(k, 0.4); g.fill();
    g.fillStyle = '#14141c';
    g.fillRect(9.6, 18.4, 0.8, 1.4);
    g.fillRect(12.6, 18.4, 0.8, 1.4);
    g.fillRect(15.6, 18.4, 0.8, 1.4);
    // rear body with side skirts
    this.rr(g, 4.5, 11.3, 17, 6.7, 2.2);
    g.fillStyle = this.vgrad(g, 0, 11.3, 6.7, kl, kd);
    g.fill();
    g.strokeStyle = kd; g.stroke();
    this.rr(g, 4.8, 12.6, 1.6, 5, 0.8);
    g.fillStyle = kd; g.fill();
    this.rr(g, 19.6, 12.6, 1.6, 5, 0.8); g.fill();
    // racing stripe on the rear deck (per-character identity)
    this.rr(g, 12.2, 11.6, 1.6, 6, 0.8);
    g.fillStyle = this.shade(ch.suit, 1.2); g.fill();
    // taillights
    for (const tx of [6.2, 18.2]) {
      this.rr(g, tx, 12.8, 1.6, 1.2, 0.5);
      g.fillStyle = this.vgrad(g, 0, 12.8, 1.2, '#ff6a58', '#b81810');
      g.fill();
    }
    // spoiler with end plates
    this.rr(g, 5.5, 10.2, 15, 1.7, 0.8);
    g.fillStyle = kd; g.fill();
    g.fillRect(5.2, 9.6, 1, 2.4);
    g.fillRect(19.8, 9.6, 1, 2.4);
    g.fillRect(7, 11.3, 1.2, 1.2);
    g.fillRect(17.8, 11.3, 1.2, 1.2);
    // exhausts
    for (const ex of [10.6, 13.6]) {
      this.circ(g, ex, 18.4, 1.1);
      g.fillStyle = this.vgrad(g, 0, 17.3, 2.2, '#c8c8d4', '#5a5a68');
      g.fill();
    }
    // seat + torso with shoulder pads and belt
    this.rr(g, 8.8, 7.4, 8.4, 4.6, 1.6);
    g.fillStyle = this.shade(k, 0.45); g.fill();
    this.rr(g, 7.8 + lx, 5.6, 10.4, 5.4, 2.2);
    g.fillStyle = this.vgrad(g, 0, 5.6, 5.4, this.shade(ch.suit, 1.3), this.shade(ch.suit, 0.7));
    g.fill();
    this.rr(g, 8.2 + lx, 6.1, 2.4, 2.2, 1);
    g.fillStyle = this.shade(ch.suit, 1.45); g.fill();
    this.rr(g, 15.4 + lx, 6.1, 2.4, 2.2, 1); g.fill();
    this.rr(g, 8.2 + lx, 9.9, 9.6, 0.9, 0.4);
    g.fillStyle = this.shade(ch.suit, 0.55); g.fill();
    // helmet (back view)
    this.rr(g, 8.6 + lx, 0.4, 8.8, 6.4, 3.2);
    g.fillStyle = this.vgrad(g, 0, 0.4, 6.4, this.shade(ch.helmet, 1.35), this.shade(ch.helmet, 0.75));
    g.fill();
    this.rr(g, 12.2 + lx, 1.2, 1.6, 5.2, 0.8);
    g.fillStyle = this.shade(ch.helmet, 0.6); g.fill();
    // chin bar
    this.rr(g, 9.4 + lx, 5.7, 7.2, 1.1, 0.5);
    g.fillStyle = this.shade(ch.helmet, 0.55); g.fill();
    // gloss
    g.globalAlpha = 0.4;
    this.ell(g, 10.6 + lx, 1.8, 2.2, 1.1);
    g.fillStyle = '#fff'; g.fill();
    g.globalAlpha = 1;
    this.drawMechanicalDetails(g, ch, lx);
    // style extras
    g.fillStyle = ch.suit;
    switch (ch.style) {
      case 'cap':   this.rr(g, 8.6 + lx, 6.1, 8.8, 1.3, 0.6); g.fill(); break;
      case 'mohawk': this.rr(g, 11.8 + lx, 0, 2.4, 2.8, 1.2); g.fill(); break;
      case 'fin':   this.poly(g, [[15 + lx, 1], [19 + lx, 3.4], [15 + lx, 5.8]]); g.fill(); break;
      case 'bow':
        this.circ(g, 9.6 + lx, 0.9, 1.5); g.fill();
        this.circ(g, 16.4 + lx, 0.9, 1.5); g.fill();
        this.circ(g, 13 + lx, 1, 0.8); g.fill();
        break;
      case 'spike':
        for (const sx of [9.8, 12.6, 15.4]) {
          this.poly(g, [[sx + lx, 1.4], [sx + 0.9 + lx, -0.4], [sx + 1.8 + lx, 1.4]]);
          g.fill();
        }
        break;
      case 'fluff':
        g.fillStyle = '#fff';
        this.circ(g, 9.8 + lx, 0.6, 1.6); g.fill();
        this.circ(g, 16.2 + lx, 0.6, 1.6); g.fill();
        break;
      case 'band':  this.rr(g, 8.6 + lx, 2.6, 8.8, 1.3, 0.6); g.fill(); break;
      case 'bolt':
        this.poly(g, [[12.4 + lx, -0.6], [14.2 + lx, -0.6], [13.2 + lx, 0.9], [14.6 + lx, 0.9], [11.6 + lx, 3.2], [12.6 + lx, 1.4], [11.2 + lx, 1.4]]);
        g.fill();
        break;
      case 'round': break;
    }
  },

  drawMechanicalDetails(g, ch, lx) {
    const metal = '#d8d8e4', dark = '#242432';
    // suspension springs tucked inside the rear wheels
    g.strokeStyle = metal; g.lineWidth = 0.38;
    for (const sx of [7.1, 18.5]) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const y = 12.2 + i * 0.72;
        const x = sx + (i % 2 ? 0.7 : 0);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // deck seams, fasteners and a tiny character-coloured number plate
    g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 0.3;
    g.beginPath(); g.moveTo(7, 15.4); g.quadraticCurveTo(13, 16.6, 19, 15.4); g.stroke();
    g.fillStyle = metal;
    for (const [x, y] of [[6.6, 15.5], [19.4, 15.5], [8, 17], [18, 17]]) {
      this.circ(g, x, y, 0.28); g.fill();
    }
    this.rr(g, 11.1, 16.5, 3.8, 1.15, 0.35);
    g.fillStyle = dark; g.fill();
    g.strokeStyle = this.shade(ch.kart, 1.55); g.lineWidth = 0.35; g.stroke();
    // hands and steering wheel connect the driver to the kart
    g.strokeStyle = dark; g.lineWidth = 0.7;
    g.beginPath(); g.arc(13 + lx, 9.1, 2.2, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
    for (const hx of [10.8, 15.2]) {
      this.circ(g, hx + lx, 9.15, 0.72);
      g.fillStyle = ch.skin; g.fill();
      g.strokeStyle = this.shade(ch.suit, 0.55); g.lineWidth = 0.25; g.stroke();
    }
    // visor edge and side reflection become visible as the driver leans
    if (lx > 0 && !ch.detail) {
      this.ell(g, 16.5 + lx, 3.7, 1.25, 1.8);
      g.fillStyle = this.vgrad(g, 0, 2, 3.5, '#7de8ff', '#142848'); g.fill();
      g.globalAlpha = 0.7;
      this.ell(g, 16.8 + lx, 3, 0.38, 0.8); g.fillStyle = '#fff'; g.fill();
      g.globalAlpha = 1;
    }
  },

  // small 5-point star path helper
  star5(g, cx, cy, rO, rI) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? rO : rI;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    this.poly(g, pts);
  },

  // CHERKY the super chicken (chicken x turkey): plump feathered driver with a
  // jagged red comb crest, tail plumes and a beak that peeks out mid-turn.
  // Kart is midnight blue & gold with a star emblem.
  drawKartDetail(g, ch, lean) {
    const k = ch.kart, kd = this.shade(k, 0.5), kl = this.shade(k, 1.35);
    const gold = ch.accent, goldD = this.shade(gold, 0.7), goldL = this.shade(gold, 1.3);
    const featherD = '#e0c8a0', combRed = '#e82828', beakCol = '#f8a828', tailCol = '#b05828';
    const lx = lean;
    g.lineWidth = 0.5;
    // wheels: spoked rims with gold hub nuts
    for (const wx of [1.6, 18.9]) this.wheel(g, wx, 12, gold);
    // rear bumper + diffuser fins
    this.rr(g, 5.5, 18, 15, 2, 1);
    g.fillStyle = this.shade(k, 0.4); g.fill();
    g.fillStyle = '#14141c';
    g.fillRect(9.6, 18.4, 0.8, 1.4);
    g.fillRect(12.6, 18.4, 0.8, 1.4);
    g.fillRect(15.6, 18.4, 0.8, 1.4);
    // rear body: midnight blue two-tone with gold lower stripe
    this.rr(g, 4.5, 11.3, 17, 6.7, 2.2);
    g.fillStyle = this.vgrad(g, 0, 11.3, 6.7, kl, kd);
    g.fill();
    g.strokeStyle = kd; g.stroke();
    this.rr(g, 4.8, 12.6, 1.6, 5, 0.8);
    g.fillStyle = kd; g.fill();
    this.rr(g, 19.6, 12.6, 1.6, 5, 0.8); g.fill();
    this.rr(g, 5.2, 16.1, 15.6, 1.5, 0.7);
    g.fillStyle = this.vgrad(g, 0, 16.1, 1.5, goldL, goldD);
    g.fill();
    // taillights
    for (const tx of [6.2, 18.2]) {
      this.rr(g, tx, 12.8, 1.6, 1.2, 0.5);
      g.fillStyle = this.vgrad(g, 0, 12.8, 1.2, '#ff6a58', '#b81810');
      g.fill();
    }
    // gold spoiler with end plates + dark supports
    this.rr(g, 5.5, 10.2, 15, 1.7, 0.8);
    g.fillStyle = this.vgrad(g, 0, 10.2, 1.7, goldL, goldD);
    g.fill();
    g.fillStyle = goldD;
    g.fillRect(5.2, 9.6, 1, 2.4);
    g.fillRect(19.8, 9.6, 1, 2.4);
    g.fillStyle = kd;
    g.fillRect(7, 11.3, 1.2, 1.2);
    g.fillRect(17.8, 11.3, 1.2, 1.2);
    // twin chrome exhausts with gold rims
    for (const ex of [10.6, 13.6]) {
      this.circ(g, ex, 18.4, 1.15);
      g.fillStyle = gold; g.fill();
      this.circ(g, ex, 18.4, 0.8);
      g.fillStyle = this.vgrad(g, 0, 17.6, 1.6, '#e8e8f0', '#6a6a7a');
      g.fill();
    }
    // star emblem on the rear deck
    this.star5(g, 13, 14.3, 1.9, 0.8);
    g.fillStyle = this.vgrad(g, 0, 12.4, 3.8, goldL, goldD);
    g.fill();
    g.strokeStyle = goldD; g.lineWidth = 0.3; g.stroke();
    // seat
    this.rr(g, 8.8, 7.4, 8.4, 4.6, 1.6);
    g.fillStyle = this.shade(k, 0.4); g.fill();

    // --- the super chicken ---
    // tail plumes fanning up behind (turkey side of the family)
    for (const [dx, h, tilt] of [[-2.2, 5, -0.35], [0, 6.6, 0], [2.2, 5, 0.35]]) {
      g.save();
      g.translate(13 + lx + dx, 8.2);
      g.rotate(tilt);
      this.ell(g, 0, -h / 2, 1.1, h / 2);
      g.fillStyle = this.vgrad(g, 0, -h, h, '#d08048', tailCol);
      g.fill();
      g.restore();
    }
    // plump feathered body
    this.rr(g, 7.4 + lx, 5.8, 11.2, 5.6, 2.8);
    g.fillStyle = this.vgrad(g, 0, 5.8, 5.6, '#ffffff', featherD);
    g.fill();
    // wing hints
    this.ell(g, 8.5 + lx, 8.8, 1.4, 2.1);
    g.fillStyle = featherD; g.fill();
    this.ell(g, 17.5 + lx, 8.8, 1.4, 2.1);
    g.fill();
    // head
    this.rr(g, 9.2 + lx, 1.4, 7.6, 5.6, 2.8);
    g.fillStyle = this.vgrad(g, 0, 1.4, 5.6, '#ffffff', featherD);
    g.fill();
    // the red comb crest (signature spike)
    g.fillStyle = combRed;
    this.poly(g, [[9.8 + lx, 2.4], [10.6 + lx, 0.2], [11.7 + lx, 1.7], [12.8 + lx, 0], [13.9 + lx, 1.7], [14.9 + lx, 0.3], [15.7 + lx, 2.4]]);
    g.fill();
    this.rr(g, 9.8 + lx, 1.9, 5.9, 1.2, 0.6);
    g.fill();
    // beak peeking out when leaning into a turn
    if (lean > 0) {
      this.poly(g, [[16.6 + lx, 3.7], [18.8 + lx, 4.5], [16.6 + lx, 5.3]]);
      g.fillStyle = beakCol; g.fill();
    }
    // head gloss
    g.globalAlpha = 0.5;
    this.ell(g, 11 + lx, 2.7, 1.8, 0.9);
    g.fillStyle = '#fff'; g.fill();
    g.globalAlpha = 1;
    this.drawMechanicalDetails(g, ch, lx);
  },

  buildItems() {
    // item box (4 shimmer frames), logical 12x12
    const boxFrames = [];
    const glow = ['#17b8d8', '#37e0f0', '#a8f4ff', '#37e0f0'];
    for (let f = 0; f < 4; f++) {
      const [c, g] = U.canvas(48, 48);
      g.scale(4, 4);
      this.rr(g, 0.6, 0.6, 10.8, 10.8, 2.6);
      g.fillStyle = this.vgrad(g, 0, 0.6, 10.8, this.shade(glow[f], 1.1), '#0a5a78');
      g.fill();
      g.strokeStyle = '#084a66'; g.lineWidth = 0.5; g.stroke();
      this.rr(g, 2.6, 2.6, 6.8, 6.8, 1.6);
      g.fillStyle = this.shade(glow[f], 1.35);
      g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#fff';
      g.font = '900 6.5px "Arial Black", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', 6, 6.4);
      boxFrames.push(c);
    }
    // banana, logical 10x10
    const [banC, ban] = U.canvas(40, 40);
    ban.scale(4, 4);
    ban.strokeStyle = '#f8d828'; ban.lineWidth = 2.3; ban.lineCap = 'round';
    ban.beginPath(); ban.arc(5, 4.1, 3.1, Math.PI * 0.18, Math.PI * 0.82); ban.stroke();
    ban.strokeStyle = '#fff0a0'; ban.lineWidth = 0.8;
    ban.beginPath(); ban.arc(5, 4.5, 2.5, Math.PI * 0.25, Math.PI * 0.75); ban.stroke();
    ban.fillStyle = '#a87818';
    this.circ(ban, 1.95, 5.35, 0.7); ban.fill();
    this.circ(ban, 8.05, 5.35, 0.7); ban.fill();
    // shells, logical 12x10
    const mkShell = (col) => {
      const [c, g] = U.canvas(48, 40);
      g.scale(4, 4);
      this.ell(g, 6, 6.8, 5.1, 2.5);
      g.fillStyle = this.vgrad(g, 0, 4.3, 5, '#ffffff', '#b8b8c8');
      g.fill();
      g.beginPath(); g.arc(6, 6.4, 4, Math.PI, 0); g.closePath();
      g.fillStyle = this.vgrad(g, 0, 2.4, 4, this.shade(col, 1.35), this.shade(col, 0.7));
      g.fill();
      g.strokeStyle = this.shade(col, 0.55); g.lineWidth = 0.5; g.stroke();
      g.globalAlpha = 0.55;
      g.beginPath(); g.arc(4.6, 4.6, 1.6, Math.PI, Math.PI * 1.6);
      g.strokeStyle = '#fff'; g.lineWidth = 0.8; g.stroke();
      g.globalAlpha = 1;
      return c;
    };
    const shellG = mkShell('#28b838');
    const shellR = mkShell('#e83828');
    // star, logical 12x12
    const [staC, sta] = U.canvas(48, 48);
    sta.scale(4, 4);
    {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 5.1 : 2.2;
        const a = -Math.PI / 2 + i * Math.PI / 5;
        pts.push([6 + Math.cos(a) * r, 6.3 + Math.sin(a) * r]);
      }
      this.poly(sta, pts);
      sta.fillStyle = this.vgrad(sta, 0, 1, 10, '#fff0a0', '#f8b800');
      sta.fill();
      sta.strokeStyle = '#c88800'; sta.lineWidth = 0.5; sta.stroke();
      sta.fillStyle = '#7a5808';
      this.ell(sta, 4.6, 6.2, 0.5, 0.9); sta.fill();
      this.ell(sta, 7.4, 6.2, 0.5, 0.9); sta.fill();
    }
    // icon helper: draw any logical-size canvas into a 64px icon
    const icon = (src, lw, lh) => {
      const [c, g] = U.canvas(64, 64);
      g.drawImage(src, 0, 0, src.width, src.height, 4, 4, 56, 56);
      return c;
    };
    // mushroom (icon-only), logical 16x16
    const [mushC, mg] = U.canvas(64, 64);
    mg.scale(4, 4);
    {
      mg.beginPath(); mg.arc(8, 8.6, 6.2, Math.PI, 0); mg.closePath();
      mg.fillStyle = this.vgrad(mg, 0, 2.4, 6.2, '#ff6a58', '#b81810');
      mg.fill();
      mg.fillStyle = '#fff';
      this.circ(mg, 4.6, 5.4, 1.4); mg.fill();
      this.circ(mg, 11.4, 5, 1.6); mg.fill();
      this.circ(mg, 8, 7.6, 1); mg.fill();
      this.rr(mg, 5.6, 8.4, 4.8, 5.8, 1.8);
      mg.fillStyle = this.vgrad(mg, 0, 8.4, 5.8, '#fff4e0', '#e8c8a0');
      mg.fill();
      mg.fillStyle = '#302828';
      this.rr(mg, 6.7, 10.4, 0.8, 1.8, 0.4); mg.fill();
      this.rr(mg, 9.3, 10.4, 0.8, 1.8, 0.4); mg.fill();
    }
    // storm bolt (icon-only), logical 16x16
    const [zapC, zg] = U.canvas(64, 64);
    zg.scale(4, 4);
    this.poly(zg, [[9.4, 1], [13.4, 1], [10.4, 6.4], [13.4, 6.4], [5.8, 15], [8, 9], [4.8, 9]]);
    zg.fillStyle = this.vgrad(zg, 0, 1, 14, '#fff0a0', '#f8b800');
    zg.fill();
    zg.strokeStyle = '#c88800'; zg.lineWidth = 0.5; zg.stroke();

    this.items = {
      boxFrames,
      banana: banC,
      green: shellG,
      red: shellR,
      star: staC,
      icons: {
        mush: mushC, green: icon(shellG), red: icon(shellR),
        banana: icon(banC), star: icon(staC), zap: zapC
      }
    };
  },

  buildDecos() {
    const mk = (fn) => {
      const [c, g] = U.canvas(96, 128);
      g.scale(4, 4);
      fn(g);
      return c;
    };
    this.decos.tree = mk(g => {
      this.rr(g, 10, 19, 4, 12, 1.2);
      g.fillStyle = this.vgrad(g, 0, 19, 12, '#8a5a24', '#4a2c0c'); g.fill();
      const blobs = [[12, 7.5, 7, '#3ab83a', '#1c6820'], [7.6, 13.5, 5.2, '#2fa82f', '#186018'], [16.4, 13.5, 5.2, '#2fa82f', '#186018']];
      for (const [x, y, r, c1, c2] of blobs) {
        this.circ(g, x, y, r);
        g.fillStyle = this.vgrad(g, 0, y - r, r * 2, c1, c2); g.fill();
      }
      g.fillStyle = '#e83828';
      for (const [x, y] of [[8.5, 11], [15.5, 9], [11.5, 15]]) {
        this.circ(g, x, y, 0.9); g.fill();
        this.circ(g, x - 0.3, y - 0.3, 0.3); g.fillStyle = '#ff9a90'; g.fill();
        g.fillStyle = '#e83828';
      }
    });
    this.decos.palm = mk(g => {
      g.strokeStyle = '#8a5a24'; g.lineWidth = 2.6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(12.5, 31); g.quadraticCurveTo(13.5, 20, 11, 10); g.stroke();
      g.strokeStyle = '#6a4418'; g.lineWidth = 0.8;
      for (let yy = 14; yy < 30; yy += 4) {
        g.beginPath(); g.moveTo(11.2, yy); g.lineTo(13.6, yy + 1); g.stroke();
      }
      g.strokeStyle = '#1c8820'; g.lineWidth = 2; g.lineCap = 'round';
      const fronds = [[-8, 2], [-5, -3], [0, -5], [5, -3], [8, 2]];
      for (const [dx, dy] of fronds) {
        g.beginPath(); g.moveTo(11, 9.5);
        g.quadraticCurveTo(11 + dx * 0.7, 9.5 + dy * 0.7, 11 + dx, 9.5 + dy + 3);
        g.stroke();
      }
      g.fillStyle = '#5a3a12';
      this.circ(g, 10, 10.5, 1.1); g.fill();
      this.circ(g, 12.5, 11, 1.1); g.fill();
    });
    this.decos.pine = mk(g => {
      this.rr(g, 10.4, 26, 3.2, 6, 1);
      g.fillStyle = '#5a3a18'; g.fill();
      const layers = [[12, 1, 4.5, 10], [12, 7, 6, 11], [12, 14, 7.5, 12]];
      for (const [x, y, hw, h] of layers) {
        this.poly(g, [[x, y], [x - hw, y + h], [x + hw, y + h]]);
        g.fillStyle = this.vgrad(g, 0, y, h, '#2a7a3a', '#143f1e'); g.fill();
        this.poly(g, [[x, y], [x - hw * 0.45, y + h * 0.45], [x + hw * 0.45, y + h * 0.45]]);
        g.fillStyle = '#f0f6ff'; g.fill();
      }
    });
    this.decos.cactus = mk(g => {
      this.rr(g, 10, 4, 6, 27, 3);
      g.fillStyle = this.vgrad(g, 10, 0, 6, '#48b848', '#1c6a1c'); g.fill();
      this.rr(g, 4, 8, 3.4, 7, 1.7); g.fill();
      this.rr(g, 4, 12, 7.5, 3.4, 1.7); g.fill();
      this.rr(g, 17.6, 10, 3.4, 8, 1.7); g.fill();
      this.rr(g, 14, 15, 7, 3.4, 1.7); g.fill();
      g.globalAlpha = 0.35;
      this.rr(g, 11.4, 5.5, 1.4, 24, 0.7);
      g.fillStyle = '#c8ffc8'; g.fill();
      g.globalAlpha = 1;
    });
    this.decos.rock = mk(g => {
      this.poly(g, [[5, 30], [4, 24], [8, 17], [14, 15], [19, 19], [20, 26], [17, 30]]);
      g.fillStyle = this.vgrad(g, 0, 15, 15, '#b0b0bc', '#5a5a66'); g.fill();
      g.strokeStyle = '#4a4a54'; g.lineWidth = 0.5; g.stroke();
      g.globalAlpha = 0.5;
      this.poly(g, [[8, 17.5], [14, 15.8], [12, 20], [7.5, 21]]);
      g.fillStyle = '#e8e8f0'; g.fill();
      g.globalAlpha = 1;
    });
    this.decos.pillar = mk(g => {
      this.rr(g, 4.5, 26, 15, 6, 1.5);
      g.fillStyle = '#14142a'; g.fill();
      this.rr(g, 7, 2, 10, 25, 1.5);
      g.fillStyle = this.vgrad(g, 7, 0, 10, '#1c1c3a', '#0a0a18'); g.fill();
      g.globalAlpha = 0.28;
      this.rr(g, 8.6, 3, 3.2, 23, 1.6);
      g.fillStyle = '#27e6ff'; g.fill();
      g.globalAlpha = 0.9;
      this.rr(g, 9.8, 3, 1, 23, 0.5); g.fill();
      g.globalAlpha = 1;
    });
    this.decos.flowerbed = mk(g => {
      g.fillStyle = '#287828'; this.ell(g, 12, 27, 10, 4); g.fill();
      for (const [x, y, c] of [[5,25,'#f868a8'],[9,22,'#fff0a8'],[13,25,'#ffffff'],[17,21,'#f8a8d8'],[20,26,'#ffd848']]) {
        g.fillStyle = '#2f9838'; g.fillRect(x - 0.4, y, 0.8, 5);
        g.fillStyle = c;
        for (let a = 0; a < 5; a++) { this.circ(g, x + Math.cos(a * Math.PI * 0.4) * 1.2, y + Math.sin(a * Math.PI * 0.4) * 1.2, 0.8); g.fill(); }
        this.circ(g, x, y, 0.55); g.fillStyle = '#f8c828'; g.fill();
      }
    });
    this.decos.coral = mk(g => {
      g.strokeStyle = '#ef6868'; g.lineWidth = 2.3; g.lineCap = 'round';
      for (const x of [7, 12, 17]) {
        g.beginPath(); g.moveTo(12, 30); g.quadraticCurveTo(x, 20, x + U.rand(-2, 2), 11 + U.rand(0, 6)); g.stroke();
      }
      g.fillStyle = '#f8b068';
      for (const [x,y] of [[6,28],[11,25],[16,28],[20,26]]) { this.circ(g,x,y,2.3); g.fill(); }
    });
    this.decos.crystal = mk(g => {
      const shards = [[[5,29],[9,10],[13,29]],[[10,29],[15,4],[19,29]],[[16,29],[21,13],[23,29]]];
      for (const pts of shards) { this.poly(g, pts); g.fillStyle = this.vgrad(g, 0, 4, 25, '#e8fbff', '#58a8e8'); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 0.45; g.stroke(); }
    });
    this.decos.skull = mk(g => {
      this.ell(g, 12, 22, 7, 6); g.fillStyle = '#f0d8a0'; g.fill();
      this.rr(g, 8, 26, 8, 5, 2); g.fill();
      g.fillStyle = '#382818'; for (const x of [9,15]) { this.circ(g,x,21,1.5); g.fill(); }
      g.fillRect(11,24,2,2);
      g.strokeStyle = '#d8b878'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(3,29); g.lineTo(21,18); g.moveTo(3,18); g.lineTo(21,29); g.stroke();
    });
    this.decos.beacon = mk(g => {
      this.rr(g, 8, 15, 8, 17, 2); g.fillStyle = '#181838'; g.fill();
      this.rr(g, 10, 17, 4, 13, 1); g.fillStyle = '#27e6ff'; g.fill();
      g.globalAlpha = 0.22;
      const glow = g.createRadialGradient(12, 15, 0, 12, 15, 10);
      glow.addColorStop(0, '#f8a8ff'); glow.addColorStop(1, 'rgba(248,168,255,0)');
      g.fillStyle = glow; this.circ(g,12,15,10); g.fill(); g.globalAlpha = 1;
      this.circ(g,12,15,2.2); g.fillStyle = '#f8a8ff'; g.fill();
    });
    this.decos.farmTree = mk(g => {
      this.rr(g, 10.2, 18, 3.6, 13, 1.2);
      g.fillStyle = this.vgrad(g, 0, 18, 13, '#9a682e', '#573216'); g.fill();
      for (const [x,y,r] of [[12,8,7.5],[7,13,5.7],[17,13,5.7],[12,15,6]]) {
        this.circ(g,x,y,r); g.fillStyle = this.vgrad(g,0,y-r,r*2,'#73d94b','#23862d'); g.fill();
      }
      g.globalAlpha = 0.35; this.circ(g,9,7,2.2); g.fillStyle='#d3ff72'; g.fill(); g.globalAlpha=1;
    });
    this.decos.farmFence = mk(g => {
      g.strokeStyle = '#553019'; g.lineWidth = 2.8; g.lineCap = 'round';
      for (const x of [3,12,21]) { g.beginPath(); g.moveTo(x,13); g.lineTo(x,31); g.stroke(); }
      g.strokeStyle = '#a66e36'; g.lineWidth = 2.2;
      for (const y of [18,25]) { g.beginPath(); g.moveTo(1,y); g.lineTo(23,y-2); g.stroke(); }
      g.strokeStyle = '#d29a58'; g.lineWidth = 0.7;
      for (const x of [3,12,21]) { g.beginPath(); g.moveTo(x-0.6,14); g.lineTo(x-0.6,29); g.stroke(); }
    });
    this.decos.hay = mk(g => {
      this.ell(g,12,23,9,7); g.fillStyle=this.vgrad(g,0,15,15,'#ffd55a','#b87820'); g.fill();
      g.strokeStyle='#8f5b18'; g.lineWidth=0.8;
      for (const y of [19,23,27]) { g.beginPath(); g.moveTo(4,y); g.lineTo(20,y); g.stroke(); }
      g.strokeStyle='#fff09a';
      for (let x=6;x<20;x+=4) { g.beginPath(); g.moveTo(x,17); g.lineTo(x-2,28); g.stroke(); }
    });
    this.decos.farmCrate = mk(g => {
      this.rr(g,5,18,14,13,1); g.fillStyle=this.vgrad(g,0,18,13,'#d58a3c','#7d431d'); g.fill();
      g.strokeStyle='#5a3018'; g.lineWidth=1.2; g.strokeRect(6.5,19.5,11,10);
      g.beginPath(); g.moveTo(7,20); g.lineTo(17,29); g.moveTo(17,20); g.lineTo(7,29); g.stroke();
    });
    this.decos.farmFlowers = mk(g => {
      g.fillStyle='#208c32'; this.ell(g,12,28,10,3.2); g.fill();
      const cols=['#ffffff','#ffd95a','#f38ab8','#82cfff','#ff8a62'];
      for (let i=0;i<8;i++) {
        const x=4+i*2.3, y=20+(i%3)*2.2;
        g.strokeStyle='#19752b'; g.lineWidth=0.7; g.beginPath(); g.moveTo(x,29); g.lineTo(x,y); g.stroke();
        this.circ(g,x,y,1.25); g.fillStyle=cols[i%cols.length]; g.fill();
        this.circ(g,x,y,0.4); g.fillStyle='#fff2a0'; g.fill();
      }
    });
    this.decos.farmBush = mk(g => {
      for (const [x,y,r] of [[7,24,5],[12,20,6],[18,24,5]]) {
        this.circ(g,x,y,r); g.fillStyle=this.vgrad(g,0,y-r,r*2,'#66cf45','#1f7e2e'); g.fill();
      }
      g.fillStyle='#d9ff82'; for (const [x,y] of [[8,20],[13,17],[17,23]]) { this.circ(g,x,y,0.7); g.fill(); }
    });
    this.decos.farmPicnic = mk(g => {
      g.save(); g.translate(4,22); g.rotate(-0.12);
      g.fillStyle='#e84858'; g.fillRect(0,0,18,10);
      g.fillStyle='#fff4e2';
      for(let x=0;x<18;x+=6) for(let y=0;y<10;y+=5) if((x/6+y/5)%2===0) g.fillRect(x,y,6,5);
      g.restore();
      g.strokeStyle='#6e4928'; g.lineWidth=1; g.beginPath(); g.moveTo(17,26); g.lineTo(17,9); g.stroke();
      g.fillStyle='#2984d6'; this.poly(g,[[7,11],[17,5],[27,11]]); g.fill();
      g.strokeStyle='#f5f5ef'; g.lineWidth=1; g.beginPath(); g.moveTo(17,5); g.lineTo(17,11); g.moveTo(12,8); g.lineTo(17,11); g.lineTo(22,8); g.stroke();
      g.fillStyle='#f3b23e'; this.circ(g,25,25,2.2); g.fill();
    });
    // Procedural fallback while the authored cow PNG is loading.
    this.decos.cow = mk(g => {
      this.ell(g,11,21,8.5,5.5); g.fillStyle='#f5f2e9'; g.fill();
      g.fillStyle='#303034'; this.ell(g,8,20,3,3); g.fill(); this.ell(g,14,23,2.8,2.2); g.fill();
      this.ell(g,18,18,4.5,4); g.fillStyle='#f5f2e9'; g.fill();
      this.ell(g,20,20,3.6,2.4); g.fillStyle='#efaaa0'; g.fill();
      g.fillStyle='#303034'; this.circ(g,18,17,0.7); g.fill();
      for (const x of [6,10,14,17]) { this.rr(g,x,25,2,6,0.8); g.fillStyle=x%4?'#eeeae0':'#303034'; g.fill(); }
      g.strokeStyle='#303034'; g.lineWidth=1.2; g.beginPath(); g.moveTo(3,20); g.quadraticCurveTo(0,21,2,25); g.stroke();
    });
  },

  buildLandmarks() {
    const mk = (fn) => {
      const [c, g] = U.canvas(256, 256);
      g.scale(4, 4);
      fn(g);
      return c;
    };
    // Used while the authored Petal Plains PNG is still loading or unavailable.
    this.landmarks.windmill = mk(g => {
      this.rr(g, 19, 20, 26, 43, 8);
      g.fillStyle = this.vgrad(g, 0, 20, 43, '#fff0c8', '#b87838'); g.fill();
      this.poly(g, [[17, 22], [32, 6], [47, 22]]);
      g.fillStyle = '#2878b8'; g.fill();
      g.fillStyle = '#704018';
      for (const x of [24, 36]) for (const y of [32, 44]) {
        this.rr(g, x, y, 5, 7, 1); g.fill();
        g.fillStyle = '#8fd8ff'; g.fillRect(x + 1, y + 1, 3, 4); g.fillStyle = '#704018';
      }
      g.save(); g.translate(32, 27);
      for (let i = 0; i < 4; i++) {
        g.rotate(Math.PI / 2);
        this.ell(g, 0, -14, 5, 14);
        g.fillStyle = ['#f8a8c8', '#fff8e8', '#f8d848', '#fff8e8'][i]; g.fill();
      }
      this.circ(g, 0, 0, 4); g.fillStyle = '#a86828'; g.fill();
      g.restore();
    });
    this.landmarks.lighthouse = mk(g => {
      this.poly(g, [[22, 63], [26, 18], [38, 18], [43, 63]]);
      g.fillStyle = this.vgrad(g, 0, 18, 45, '#fff8e8', '#d8b888'); g.fill();
      g.fillStyle = '#e84838';
      for (const y of [27, 43]) g.fillRect(24, y, 16, 6);
      this.rr(g, 23, 12, 18, 9, 3); g.fillStyle = '#303848'; g.fill();
      g.fillStyle = '#ffe878'; g.fillRect(26, 14, 12, 5);
      this.poly(g, [[20, 13], [32, 4], [44, 13]]); g.fillStyle = '#d83830'; g.fill();
      g.globalAlpha = 0.22; this.poly(g, [[39, 14], [63, 7], [63, 25]]); g.fillStyle = '#fff8a8'; g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#7a5a38'; g.fillRect(13, 61, 38, 3);
    });
    this.landmarks.observatory = mk(g => {
      this.rr(g, 12, 40, 42, 23, 5); g.fillStyle = '#d8e8f8'; g.fill();
      g.beginPath(); g.arc(33, 40, 20, Math.PI, 0); g.closePath();
      g.fillStyle = this.vgrad(g, 0, 19, 22, '#f8fcff', '#80a8c8'); g.fill();
      g.strokeStyle = '#7090aa'; g.lineWidth = 1;
      for (let x = 18; x <= 48; x += 6) { g.beginPath(); g.moveTo(33, 20); g.lineTo(x, 40); g.stroke(); }
      g.save(); g.translate(33, 25); g.rotate(-0.48);
      this.rr(g, -5, -3, 28, 8, 3); g.fillStyle = '#527898'; g.fill();
      this.circ(g, 22, 1, 5); g.fillStyle = '#9fe8ff'; g.fill(); g.restore();
      g.fillStyle = '#78d8ff'; for (const x of [18, 29, 40]) g.fillRect(x, 48, 7, 8);
    });
    this.landmarks.temple = mk(g => {
      this.rr(g, 8, 51, 50, 12, 3); g.fillStyle = '#9a5828'; g.fill();
      for (const x of [13, 25, 37, 49]) {
        this.rr(g, x, 19, 7, 35, 2); g.fillStyle = this.vgrad(g, 0, 19, 35, '#e8b858', '#8a4a20'); g.fill();
      }
      this.poly(g, [[6, 21], [32, 5], [60, 21]]); g.fillStyle = '#d88838'; g.fill();
      g.strokeStyle = '#ffe090'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#47e0ef';
      for (const x of [16, 31, 46]) { this.circ(g, x, 30, 1.7); g.fill(); }
    });
    this.landmarks.portal = mk(g => {
      g.save(); g.translate(32, 34); g.rotate(-0.12);
      g.lineWidth = 7; g.strokeStyle = '#242450';
      g.beginPath(); g.ellipse(0, 0, 23, 29, 0, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 3; g.strokeStyle = '#27e6ff';
      g.beginPath(); g.ellipse(0, 0, 20, 26, 0, 0, Math.PI * 2); g.stroke();
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, 19);
      glow.addColorStop(0, 'rgba(248,168,255,0.8)'); glow.addColorStop(1, 'rgba(39,230,255,0.08)');
      g.fillStyle = glow; g.beginPath(); g.ellipse(0, 0, 18, 24, 0, 0, Math.PI * 2); g.fill();
      g.restore();
      this.rr(g, 12, 58, 40, 6, 2); g.fillStyle = '#181834'; g.fill();
      g.fillStyle = '#f8a8ff'; for (const x of [17, 27, 37, 47]) g.fillRect(x, 60, 3, 1);
    });
    // Compact fallback for the authored wide farmstead PNG.
    this.landmarks.farmstead = mk(g => {
      this.rr(g,2,37,28,25,2); g.fillStyle='#f1eee4'; g.fill();
      this.poly(g,[[0,39],[16,24],[33,39]]); g.fillStyle='#1768c8'; g.fill();
      this.rr(g,29,31,18,31,2); g.fillStyle='#d9d6cc'; g.fill();
      this.poly(g,[[28,32],[38,19],[48,32]]); g.fillStyle='#1768c8'; g.fill();
      this.rr(g,45,41,17,21,2); g.fillStyle='#c9382f'; g.fill();
      this.poly(g,[[43,42],[54,28],[64,42]]); g.fillStyle='#e64a38'; g.fill();
      g.fillStyle='#ffffff'; g.fillRect(49,48,8,14); g.fillRect(8,47,9,15);
      g.strokeStyle='#70502c'; g.lineWidth=1; g.strokeRect(8,47,9,15); g.strokeRect(49,48,8,14);
      g.strokeStyle='#727278'; g.lineWidth=1.8; g.beginPath(); g.moveTo(54,29); g.lineTo(54,8); g.stroke();
      g.beginPath(); g.arc(54,8,7,0,Math.PI*2); g.stroke();
      for(let a=0;a<8;a++){g.save();g.translate(54,8);g.rotate(a*Math.PI/4);g.beginPath();g.moveTo(0,0);g.lineTo(0,-7);g.stroke();g.restore();}
    });
    this.landmarks.farmWindmill = mk(g => {
      this.ell(g,32,58,15,6); g.fillStyle='#965421'; g.fill();
      this.poly(g,[[19,58],[25,33],[39,33],[45,58]]); g.fillStyle='#c87528'; g.fill();
      g.strokeStyle='#6b452a'; g.lineWidth=1.6;
      g.beginPath(); g.moveTo(25,55); g.lineTo(32,18); g.lineTo(40,55); g.moveTo(23,43); g.lineTo(42,43); g.moveTo(26,32); g.lineTo(38,32); g.stroke();
      g.save(); g.translate(32,18);
      for(let a=0;a<8;a++){
        g.rotate(Math.PI/4); this.poly(g,[[0,-2],[3,-17],[-1,-19],[-2,-3]]);
        g.fillStyle=a%2?'#eef4f6':'#b8c8cf'; g.fill(); g.strokeStyle='#5d6b70'; g.lineWidth=0.5; g.stroke();
      }
      this.circ(g,0,0,3); g.fillStyle='#79898f'; g.fill(); g.restore();
    });
    this.landmarks.farmStart = mk(g => {
      const post = x => {
        this.rr(g,x,25,5,37,1.5); g.fillStyle=this.vgrad(g,0,25,37,'#bd7b3c','#5a3218'); g.fill();
        g.fillStyle='#e0a45c'; g.fillRect(x+0.8,27,1,32);
      };
      post(3); post(56);
      this.rr(g,1,20,62,11,2); g.fillStyle='#176fca'; g.fill();
      const sq=5.5;
      for(let x=4;x<60;x+=sq) for(let y=21.5;y<29;y+=sq) {
        g.fillStyle=((Math.round((x-4)/sq)+Math.round((y-21.5)/sq))%2)?'#ffffff':'#368adb';
        g.fillRect(x,y,sq,sq);
      }
      g.fillStyle='#fff'; g.font='bold 4.8px Arial'; g.textAlign='center'; g.fillText('MOO MOO',32,18);
      g.strokeStyle='#563018'; g.lineWidth=1.2; g.beginPath(); g.moveTo(5,31); g.lineTo(59,31); g.stroke();
    });
  },

  buildTrophy() {
    const [c, g] = U.canvas(96, 96);
    g.scale(4, 4);
    g.strokeStyle = '#c88800'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(6.4, 5.4, 2.6, Math.PI * 0.4, Math.PI * 1.5); g.stroke();
    g.beginPath(); g.arc(17.6, 5.4, 2.6, Math.PI * 1.5, Math.PI * 0.6); g.stroke();
    this.rr(g, 7, 2, 10, 8.5, 2);
    g.fillStyle = this.vgrad(g, 0, 2, 8.5, '#fff0a0', '#e8a800');
    g.fill();
    this.rr(g, 10, 10.5, 4, 4.5, 1);
    g.fillStyle = '#e8a800'; g.fill();
    this.rr(g, 6.5, 15, 11, 2.6, 1);
    g.fillStyle = this.vgrad(g, 0, 15, 2.6, '#ffe070', '#c88800'); g.fill();
    this.rr(g, 5.5, 17.6, 13, 3.4, 1);
    g.fillStyle = this.vgrad(g, 0, 17.6, 3.4, '#e8b820', '#a87808'); g.fill();
    g.globalAlpha = 0.5;
    this.rr(g, 8.2, 3.2, 2.4, 6, 1.2);
    g.fillStyle = '#fff'; g.fill();
    g.globalAlpha = 1;
    this.trophy = c;
  },

  // crisp modern text (drawn in whatever transform the caller set up)
  txt(g, str, x, y, opt) {
    opt = opt || {};
    const size = opt.size || 8;
    g.font = `${opt.weight || 900} ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = opt.align || 'left';
    g.textBaseline = 'top';
    if (opt.shadow !== false) {
      g.fillStyle = opt.shadowColor || 'rgba(0,0,0,0.7)';
      g.fillText(str, x + size * 0.08, y + size * 0.08);
    }
    g.fillStyle = opt.color || '#fff';
    g.fillText(str, x, y);
    g.textAlign = 'left';
  }
};
