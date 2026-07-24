'use strict';

// Surface codes stored in the physics map.
const SURF = { ROAD: 0, OFF: 1, ICE: 2, WATER: 3, BOOST: 4, VOID: 5, WALL: 6 };

// ---------------------------------------------------------------------------
// Track: builds (a) the visual map canvas drawn into the MODE7 texture and
// (b) a Uint8 surface grid used for physics, from the same path geometry.
// Also computes the racing line (resampled centerline), item boxes, boost
// pads, decorations and the starting grid.
// ---------------------------------------------------------------------------
class Track {
  constructor(defIdx) {
    const entry = typeof COURSE_CATALOG !== 'undefined'
      ? COURSE_CATALOG.get(defIdx)
      : { id: 'builtin.' + defIdx, revision: 1, source: 'builtin', def: TRACKS[defIdx] };
    const def = entry.def;
    this.def = def;
    this.idx = defIdx;
    this.identity = entry.id;
    this.revision = entry.revision || 1;
    this.source = entry.source || 'builtin';
    const previousRandomSource = U.randomSource;
    if (def.custom) {
      let seed = (def.seed || 1) >>> 0;
      U.randomSource = () => {
        seed += 0x6D2B79F5;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    try {
    this.size = def.size || 1024;
    this.roadW = def.roadW || 96;

    // --- racing line: catmull-rom, then resample to even ~8px spacing ---
    const raw = U.catmull(def.pts, 28);
    this.buildLine(raw);
    // Ordered gates prevent cuts or nearby spline sections from counting as a
    // lap. Sectors are separate timing gates used by Time Trial telemetry.
    this.checkpointIdx = (def.checkpoints || [0.18, 0.38, 0.58, 0.78]).map(f => Math.floor(this.n * f));
    this.sectorIdx = [Math.floor(this.n / 3), Math.floor(this.n * 2 / 3)];

    // --- physics surface grid ---
    this.surf = new Uint8Array(this.size * this.size);
    this.surf.fill(def.voidFall ? SURF.VOID : SURF.OFF);
    this.stampWater(def);
    this.stampRoad();
    this.stampRoadAreas(def);
    this.stampRoadIslands(def);
    this.stampSurfaceAreas(def);
    this.stampIce(def);
    this.stampBoosts(def);

    // --- visual map ---
    this.buildVisual(def);

    // --- interactive features ---
    this.buildItems(def);
    this.buildDecos(def);
    this.buildLandmarks(def);
    this.buildAnimals(def);
    this.buildGrid();
    this.buildCustomAssets(def);
    } finally {
      U.randomSource = previousRandomSource;
    }
  }

  buildCustomAssets(def) {
    this.assetDescriptors = {};
    this.assetImages = {};
    for (const asset of def.customAssets || []) {
      this.assetDescriptors[asset.id] = asset;
      if (typeof Image !== 'undefined' && asset.dataUrl) {
        const img = new Image(); img.decoding = 'async'; img.src = asset.dataUrl;
        this.assetImages[asset.id] = img;
      }
    }
  }

  buildLine(raw) {
    // cumulative length over raw samples
    const pts = [];
    let total = 0;
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i], b = raw[(i + 1) % raw.length];
      total += U.dist(a[0], a[1], b[0], b[1]);
    }
    const step = 8;
    const n = Math.max(64, Math.round(total / step));
    this.n = n;
    this.totalLen = total;
    this.xs = new Float32Array(n);
    this.ys = new Float32Array(n);
    // walk raw polyline placing n even samples
    let ri = 0, acc = 0;
    let ax = raw[0][0], ay = raw[0][1];
    for (let i = 0; i < n; i++) {
      const target = (i / n) * total;
      while (true) {
        const b = raw[(ri + 1) % raw.length];
        const d = U.dist(ax, ay, b[0], b[1]);
        if (acc + d >= target) {
          const t = d < 1e-6 ? 0 : (target - acc) / d;
          this.xs[i] = ax + (b[0] - ax) * t;
          this.ys[i] = ay + (b[1] - ay) * t;
          break;
        }
        acc += d; ax = b[0]; ay = b[1];
        ri = (ri + 1) % raw.length;
      }
    }
  }

  tangent(i) {
    const a = i, b = (i + 1) % this.n;
    return Math.atan2(this.ys[b] - this.ys[a], this.xs[b] - this.xs[a]);
  }

  pt(i) { return [this.xs[((i % this.n) + this.n) % this.n], this.ys[((i % this.n) + this.n) % this.n]]; }

  stampDisc(cx, cy, r, val) {
    const s = this.size;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(s - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(s - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r2) this.surf[y * s + x] = val;
      }
    }
  }

  stampRect(cx, cy, w, h, ang, val) {
    // oriented rect
    const c = Math.cos(-ang), s2 = Math.sin(-ang);
    const rad = Math.ceil(Math.hypot(w, h) / 2);
    const s = this.size;
    const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(s - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(s - 1, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const lx = (x - cx) * c - (y - cy) * s2;
        const ly = (x - cx) * s2 + (y - cy) * c;
        if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) this.surf[y * s + x] = val;
      }
    }
  }

  stampEllipse(cx, cy, rx, ry, ang, val) {
    const c = Math.cos(-ang), sn = Math.sin(-ang);
    const rad = Math.ceil(Math.max(rx, ry));
    const s = this.size;
    const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(s - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(s - 1, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const lx = (x - cx) * c - (y - cy) * sn;
        const ly = (x - cx) * sn + (y - cy) * c;
        if ((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1) this.surf[y * s + x] = val;
      }
    }
  }

  stampPolygon(points, val) {
    const s = this.size;
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(s - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(s - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const a = points[i], b = points[j];
          if (((a[1] > y) !== (b[1] > y))
              && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
        }
        if (inside) this.surf[y * s + x] = val;
      }
    }
  }

  stampRoad() {
    // stamp in path order every other sample; road radius = roadW/2
    for (let i = 0; i < this.n; i += 2) {
      this.stampDisc(this.xs[i], this.ys[i], this.roadW / 2 + 2, SURF.ROAD);
    }
  }

  stampRoadAreas(def) {
    for (const area of def.roadAreas || []) this.stampPolygon(area.points, SURF.ROAD);
  }

  stampRoadIslands(def) {
    for (const island of def.roadIslands || []) {
      if (island.points) this.stampPolygon(island.points, SURF.OFF);
      else this.stampEllipse(island.x, island.y, island.rx, island.ry, island.rot || 0, SURF.OFF);
    }
  }

  stampSurfaceAreas(def) {
    const codes = {
      road: SURF.ROAD, offroad: SURF.OFF, ice: SURF.ICE,
      water: SURF.WATER, boost: SURF.BOOST, void: SURF.VOID, wall: SURF.WALL
    };
    for (const area of def.surfaceAreas || []) {
      const val = codes[area.surface], sh = area.shape;
      if (val == null || !sh) continue;
      if (sh.type === 'polygon') this.stampPolygon(sh.points, val);
      else if (sh.type === 'ellipse') this.stampEllipse(sh.x, sh.y, sh.rx, sh.ry, sh.rotation || 0, val);
    }
  }

  stampWater(def) {
    if (!def.water) return;
    for (const [x, y, r] of def.water) this.stampDisc(x, y, r, SURF.WATER);
  }

  stampIce(def) {
    for (const f of def.ice) {
      const i = Math.floor(f * this.n);
      this.stampRect(this.xs[i], this.ys[i], 110, this.roadW - 6, this.tangent(i), SURF.ICE);
    }
  }

  stampBoosts(def) {
    this.boostPads = [];
    for (const f of def.boosts) {
      const i = Math.floor(f * this.n);
      const x = this.xs[i], y = this.ys[i], ang = this.tangent(i);
      this.stampRect(x, y, 26, this.roadW - 14, ang, SURF.BOOST);
      this.boostPads.push({ x, y, ang });
    }
  }

  // ---- visual map -----------------------------------------------------------
  buildVisual(def) {
    // Texture is 2px per world unit for crisp high-res rendering. Most courses
    // are 2048x2048; the long farm course uses a 3072x3072 map.
    const [c, g] = U.canvas(this.size * 2, this.size * 2);
    g.scale(2, 2);
    this.map = c;
    g.fillStyle = def.ground;
    g.fillRect(0, 0, this.size, this.size);

    // ground speckle
    g.fillStyle = def.speck;
    const areaScale = (this.size / 1024) ** 2;
    for (let i = 0; i < Math.round(5200 * areaScale); i++) {
      g.fillRect(U.irand(0, this.size - 2), U.irand(0, this.size - 2), 2, 2);
    }
    // theme extras on the ground
    if (def.deco === 'tree') { // flowers
      const cols = ['#f8f8a8', '#f8a8d8', '#ffffff'];
      for (let i = 0; i < 260; i++) {
        g.fillStyle = U.pick(cols);
        g.fillRect(U.irand(0, this.size - 2), U.irand(0, this.size - 2), 2, 2);
      }
    }
    if (def.deco === 'palm') { // shells, pebbles and wind-combed sand
      for (let i = 0; i < 520; i++) {
        const x = U.rand(0, this.size), y = U.rand(0, this.size);
        g.strokeStyle = i % 3 ? '#c8a868' : '#f0deb0';
        g.lineWidth = U.rand(0.5, 1.2);
        g.beginPath(); g.arc(x, y, U.rand(3, 11), Math.PI * 1.1, Math.PI * 1.75); g.stroke();
      }
    }
    if (def.deco === 'pine') { // blue ice shadows and crystalline flecks
      for (let i = 0; i < 780; i++) {
        const x = U.rand(0, this.size), y = U.rand(0, this.size);
        g.fillStyle = i % 5 ? '#dceaf6' : '#b8d8ee';
        g.fillRect(x, y, U.rand(1, 5), U.rand(0.8, 2));
      }
    }
    if (def.deco === 'cactus') { // dune contour strokes
      g.strokeStyle = 'rgba(176,120,55,0.28)'; g.lineWidth = 1.4;
      for (let i = 0; i < 180; i++) {
        const x = U.rand(0, this.size), y = U.rand(0, this.size);
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 15, y - 5, x + 34, y + 1); g.stroke();
      }
    }
    if (def.deco === 'pillar') { // faint alien circuitry embedded in the void
      g.strokeStyle = 'rgba(39,230,255,0.14)'; g.lineWidth = 1;
      for (let i = 0; i < 180; i++) {
        const x = U.rand(0, this.size), y = U.rand(0, this.size);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + U.rand(8, 30), y); g.lineTo(x + U.rand(8, 30), y + U.rand(8, 25)); g.stroke();
      }
    }
    if (def.deco === 'farm') { // dense pasture blades, clover and tiny flowers
      const flowerCols = ['#fff7b2', '#ffffff', '#f3a8d3', '#84d8ff'];
      for (let i = 0; i < 2300; i++) {
        const x = U.rand(0, this.size), y = U.rand(0, this.size);
        g.strokeStyle = i % 4 ? 'rgba(13,112,35,0.42)' : 'rgba(92,205,74,0.5)';
        g.lineWidth = U.rand(0.45, 1.1);
        g.beginPath(); g.moveTo(x, y + 3); g.lineTo(x + U.rand(-1.5, 1.5), y); g.stroke();
        if (i % 17 === 0) {
          g.fillStyle = U.pick(flowerCols);
          g.fillRect(x - 1, y - 1, 2, 2);
        }
      }
    }
    if (def.sky.kind === 'space') { // stars in the void
      const cols = ['#ffffff', '#8ff4ff', '#f8a8ff', '#f8f8a8'];
      for (let i = 0; i < 900; i++) {
        g.fillStyle = U.pick(cols);
        const s = U.random() < 0.15 ? 2 : 1;
        g.fillRect(U.irand(0, this.size - s), U.irand(0, this.size - s), s, s);
      }
    }

    // water
    if (def.water) {
      for (const [x, y, r] of def.water) {
        g.fillStyle = '#1a5fa8';
        g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#2b8fd4';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#6fc4f0';
        for (let i = 0; i < r; i += 9) {
          g.fillRect(x - r + U.irand(0, r * 2 - 8), y - r + U.irand(0, r * 2 - 3), 6, 2);
        }
      }
    }

    // The reference map has a fenced muddy cattle pen below the start area.
    if (def.mudPens) {
      for (const [x, y, rx, ry] of def.mudPens) {
        g.fillStyle = '#6f4c2c';
        g.beginPath(); g.ellipse(x, y, rx + 6, ry + 6, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#8b6138';
        g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(70,42,26,0.34)';
        for (let k = 0; k < 90; k++) {
          const a = U.rand(0, Math.PI * 2), rr = Math.sqrt(U.random());
          g.fillRect(x + Math.cos(a) * rx * rr, y + Math.sin(a) * ry * rr, U.rand(2, 7), U.rand(1, 3));
        }
      }
    }

    // Authored widened road regions from the reference map. Drawing these
    // first lets the normal ribbon merge cleanly into them without seams.
    if (def.roadAreas) {
      for (const area of def.roadAreas) {
        g.beginPath();
        area.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        g.closePath();
        g.fillStyle = def.road; g.fill();
        g.strokeStyle = def.edge; g.lineWidth = 12; g.lineJoin = 'round'; g.stroke();
      }
    }

    // road: edge stroke then surface stroke
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = () => {
      g.beginPath();
      g.moveTo(this.xs[0], this.ys[0]);
      for (let i = 1; i < this.n; i++) g.lineTo(this.xs[i], this.ys[i]);
      g.closePath();
    };
    g.strokeStyle = def.edge; g.lineWidth = this.roadW + 12; path(); g.stroke();
    g.strokeStyle = def.road; g.lineWidth = this.roadW; path(); g.stroke();

    // Cut the green islands back out after every yellow road layer. Their
    // brown rim is the inner fence/edge visible in the supplied map.
    if (def.roadIslands) {
      for (const island of def.roadIslands) {
        if (island.points) {
          g.beginPath();
          island.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
          g.closePath(); g.fillStyle = def.ground; g.fill();
          g.strokeStyle = def.edge; g.lineWidth = 12; g.lineJoin = 'round'; g.stroke();
        } else {
          g.save(); g.translate(island.x, island.y); g.rotate(island.rot || 0);
          g.fillStyle = def.edge;
          g.beginPath(); g.ellipse(0, 0, island.rx + 6, island.ry + 6, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = def.ground;
          g.beginPath(); g.ellipse(0, 0, island.rx, island.ry, 0, 0, Math.PI * 2); g.fill();
          g.restore();
        }
      }
    }

    // Custom-course surface shapes are drawn after the base road/islands in
    // the same order they override the physics surface grid.
    for (const area of def.surfaceAreas || []) {
      const sh = area.shape;
      const fill = {
        road: def.road, offroad: def.ground, water: '#2b8fd4',
        ice: '#a8dcf2', boost: '#ffb028', void: '#07071a', wall: '#3d3d48'
      }[area.surface];
      if (!sh || !fill) continue;
      g.save();
      g.fillStyle = fill;
      if (sh.type === 'polygon') {
        g.beginPath();
        sh.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        g.closePath();
      } else if (sh.type === 'ellipse') {
        g.translate(sh.x, sh.y); g.rotate(sh.rotation || 0);
        g.beginPath(); g.ellipse(0, 0, sh.rx, sh.ry, 0, 0, Math.PI * 2);
      }
      g.fill();
      g.strokeStyle = area.surface === 'water' ? '#6fc4f0' : SPR.shade(fill, 0.72);
      g.lineWidth = 3; g.stroke(); g.restore();
    }

    // Alternating raised kerb blocks make corners readable at speed.
    const curbPalette = {
      tree: ['#fff6d0', '#e85050'], palm: ['#ffffff', '#38a8d8'],
      pine: ['#ffffff', '#e84848'], cactus: ['#fff0c8', '#d87828'],
      pillar: ['#27e6ff', '#a858f8']
    }[def.deco];
    if (def.deco === 'farm') {
      // Twin rails and frequent posts reproduce the low timber fence enclosing
      // the dirt lane in both supplied reference views.
      for (const side of [-1, 1]) {
        for (const inset of [7, 12]) {
          g.strokeStyle = inset === 7 ? '#9a6935' : '#5e391c';
          g.lineWidth = inset === 7 ? 2.2 : 1.2;
          g.beginPath();
          for (let i = 0; i < this.n; i++) {
            const a = this.tangent(i) + Math.PI / 2;
            const off = this.roadW / 2 + inset;
            const x = this.xs[i] + Math.cos(a) * off * side;
            const y = this.ys[i] + Math.sin(a) * off * side;
            if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.closePath(); g.stroke();
        }
        g.fillStyle = '#6a421f';
        for (let i = 0; i < this.n; i += 6) {
          const a = this.tangent(i) + Math.PI / 2, off = this.roadW / 2 + 10;
          const x = this.xs[i] + Math.cos(a) * off * side;
          const y = this.ys[i] + Math.sin(a) * off * side;
          g.beginPath(); g.arc(x, y, 2.8, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#bd8244'; g.fillRect(x - 0.8, y - 2.1, 1.6, 2.2); g.fillStyle = '#6a421f';
        }
      }
      // The green road islands have their own low timber boundary.
      for (const island of def.roadIslands || []) {
        g.strokeStyle = '#6a421f'; g.lineWidth = 2.2;
        if (island.points) {
          g.beginPath();
          island.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
          g.closePath(); g.stroke();
        } else {
          g.save(); g.translate(island.x, island.y); g.rotate(island.rot || 0);
          g.beginPath(); g.ellipse(0, 0, island.rx + 5, island.ry + 5, 0, 0, Math.PI * 2); g.stroke();
          g.fillStyle = '#bd8244';
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 9) {
            const x = Math.cos(a) * (island.rx + 5), y = Math.sin(a) * (island.ry + 5);
            g.fillRect(x - 1.2, y - 2.4, 2.4, 4.8);
          }
          g.restore();
        }
      }
    } else {
      g.lineCap = 'butt'; g.lineWidth = 5;
      for (let i = 0; i < this.n; i += 5) {
        const j = (i + 4) % this.n;
        const a = this.tangent(i) + Math.PI / 2, b = this.tangent(j) + Math.PI / 2;
        g.strokeStyle = curbPalette[(Math.floor(i / 5)) % 2];
        for (const side of [-1, 1]) {
          g.beginPath();
          g.moveTo(this.xs[i] + Math.cos(a) * (this.roadW / 2 + 2) * side, this.ys[i] + Math.sin(a) * (this.roadW / 2 + 2) * side);
          g.lineTo(this.xs[j] + Math.cos(b) * (this.roadW / 2 + 2) * side, this.ys[j] + Math.sin(b) * (this.roadW / 2 + 2) * side);
          g.stroke();
        }
      }
    }
    g.lineCap = 'round';

    // Two subtle polished grooves give the road a material direction and help
    // communicate the fastest line without painting an explicit guide arrow.
    g.globalAlpha = 0.18;
    g.strokeStyle = SPR.shade(def.road, 0.62); g.lineWidth = 7;
    for (const lane of [-17, 17]) {
      g.beginPath();
      for (let i = 0; i < this.n; i++) {
        const a = this.tangent(i) + Math.PI / 2;
        const x = this.xs[i] + Math.cos(a) * lane, y = this.ys[i] + Math.sin(a) * lane;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.stroke();
    }
    g.globalAlpha = 1;

    // road wear speckle along the line
    g.fillStyle = SPR.shade(def.road, 0.88);
    for (let i = 0; i < this.n; i += 3) {
      if (U.random() < 0.6) {
        const ang = this.tangent(i) + Math.PI / 2;
        const off = U.rand(-this.roadW / 2 + 8, this.roadW / 2 - 8);
        g.fillRect(this.xs[i] + Math.cos(ang) * off - 2, this.ys[i] + Math.sin(ang) * off - 1, 4, 2);
      }
    }
    // Repaired patches, cracks and old skid marks break up the flat road fill.
    for (let k = 0; k < 95; k++) {
      const i = U.irand(0, this.n - 1), ang = this.tangent(i), side = ang + Math.PI / 2;
      const off = U.rand(-this.roadW * 0.34, this.roadW * 0.34);
      const x = this.xs[i] + Math.cos(side) * off, y = this.ys[i] + Math.sin(side) * off;
      g.save(); g.translate(x, y); g.rotate(ang);
      if (k % 3 === 0) {
        g.fillStyle = SPR.shade(def.road, 0.76); g.globalAlpha = 0.36;
        g.fillRect(-U.rand(4, 10), -U.rand(2, 5), U.rand(9, 22), U.rand(4, 9));
      } else {
        g.strokeStyle = '#17171c'; g.globalAlpha = 0.22; g.lineWidth = U.rand(0.6, 1.5);
        g.beginPath(); g.moveTo(-8, 0); g.quadraticCurveTo(0, U.rand(-3, 3), U.rand(7, 18), U.rand(-2, 2)); g.stroke();
      }
      g.restore();
    }
    g.globalAlpha = 1;

    // ice patches
    for (const f of def.ice) {
      const i = Math.floor(f * this.n);
      g.save();
      g.translate(this.xs[i], this.ys[i]);
      g.rotate(this.tangent(i));
      g.fillStyle = '#a8dcf2';
      g.fillRect(-55, -this.roadW / 2 + 3, 110, this.roadW - 6);
      g.fillStyle = '#e8f8ff';
      for (let k = 0; k < 16; k++) g.fillRect(U.irand(-52, 46), U.irand(-this.roadW / 2 + 6, this.roadW / 2 - 8), 5, 1);
      g.restore();
    }

    // boost pads: chevrons
    for (const f of def.boosts) {
      const i = Math.floor(f * this.n);
      g.save();
      g.translate(this.xs[i], this.ys[i]);
      g.rotate(this.tangent(i));
      g.fillStyle = '#ffb028';
      g.fillRect(-13, -this.roadW / 2 + 7, 26, this.roadW - 14);
      g.fillStyle = '#fff';
      for (let k = -1; k <= 1; k++) {
        const bx = k * 7;
        g.beginPath();
        g.moveTo(bx - 3, -14); g.lineTo(bx + 4, 0); g.lineTo(bx - 3, 14);
        g.lineTo(bx - 7, 14); g.lineTo(bx, 0); g.lineTo(bx - 7, -14);
        g.closePath(); g.fill();
      }
      g.restore();
    }

    // start line: checker band
    {
      const ang = this.tangent(0);
      g.save();
      g.translate(this.xs[0], this.ys[0]);
      g.rotate(ang);
      const sq = 6, half = this.roadW / 2 - 2;
      for (let a = 0; a < 2; a++) {
        for (let b = 0; b < Math.ceil((half * 2) / sq); b++) {
          g.fillStyle = def.deco === 'farm'
            ? (((a + b) % 2 === 0) ? '#ffffff' : '#3179c9')
            : (((a + b) % 2 === 0) ? '#ffffff' : '#181818');
          g.fillRect(a * sq - sq, -half + b * sq, sq, sq);
        }
      }
      g.restore();
    }

    // sky canvas (640 wide tile for parallax, HORIZON tall)
    this.sky = this.buildSky(def.sky);
  }

  buildSky(sky) {
    // tile is 2x display width for parallax, HORIZON tall; k scales features
    const W2 = MODE7.W * 2, H = MODE7.HORIZON;
    const k = H / 96;
    const [c, g] = U.canvas(W2, H);
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(1, sky.bot);
    g.fillStyle = grad;
    g.fillRect(0, 0, W2, H);
    const wrap2 = (x) => [x, x - W2]; // draw shapes twice for seamless wrap
    // sun/moon with a soft glow
    const celestial = (x, y, r, col, glowCol) => {
      const glow = g.createRadialGradient(x, y, r * 0.4, x, y, r * 3);
      glow.addColorStop(0, glowCol);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    };
    switch (sky.kind) {
      case 'day':
        celestial(W2 * 0.19, 26 * k, 14 * k, '#fff8c8', 'rgba(255,248,200,0.5)');
        this.clouds(g, '#ffffff', 6, W2, k);
        this.hills(g, '#5ab85a', H + 34 * k, 78 * k, 130 * k, W2);
        this.hills(g, '#2f8838', H + 30 * k, 55 * k, 90 * k, W2);
        break;
      case 'sunset':
        celestial(W2 * 0.66, 58 * k, 18 * k, '#fff0a8', 'rgba(255,200,120,0.55)');
        this.clouds(g, '#c86a80', 5, W2, k);
        this.hills(g, '#9a4a68', H + 36 * k, 64 * k, 150 * k, W2);
        this.hills(g, '#7a3a58', H + 34 * k, 48 * k, 110 * k, W2);
        break;
      case 'snow':
        this.clouds(g, '#e8ecf4', 7, W2, k);
        this.hills(g, '#f4f8ff', H + 30 * k, 68 * k, 140 * k, W2);
        this.hills(g, '#ffffff', H + 26 * k, 52 * k, 100 * k, W2);
        g.fillStyle = '#c8d8e8';
        for (let i = 0; i < 200; i++) g.fillRect(U.rand(0, W2), U.rand(0, H), 1.5, 1.5);
        break;
      case 'desert':
        celestial(W2 * 0.47, 30 * k, 20 * k, '#fff8c8', 'rgba(255,220,150,0.5)');
        this.hills(g, '#e8a850', H + 44 * k, 74 * k, 170 * k, W2);
        this.hills(g, '#d89040', H + 40 * k, 60 * k, 130 * k, W2);
        break;
      case 'farm':
        celestial(W2 * 0.18, 24 * k, 13 * k, '#fff8c8', 'rgba(255,248,200,0.5)');
        this.clouds(g, '#ffffff', 8, W2, k);
        // Layered saturated hills closely match the open rolling pasture in
        // the supplied chase-camera reference.
        this.hills(g, '#60cf3d', H + 38 * k, 82 * k, 150 * k, W2);
        this.hills(g, '#30a637', H + 34 * k, 61 * k, 112 * k, W2);
        this.hills(g, '#218b32', H + 31 * k, 45 * k, 86 * k, W2);
        break;
      case 'space': {
        const cols = ['#ffffff', '#8ff4ff', '#f8a8ff'];
        for (let i = 0; i < 500; i++) {
          g.fillStyle = U.pick(cols);
          g.globalAlpha = U.rand(0.3, 1);
          const s = U.random() < 0.15 ? 2.2 : 1.2;
          g.fillRect(U.rand(0, W2), U.rand(0, H), s, s);
        }
        g.globalAlpha = 1;
        // nebula blobs
        for (const [nx, ny, nr, nc] of [[W2 * 0.3, 30 * k, 60 * k, 'rgba(138,74,232,0.25)'], [W2 * 0.8, 60 * k, 80 * k, 'rgba(39,230,255,0.18)']]) {
          const neb = g.createRadialGradient(nx, ny, 0, nx, ny, nr);
          neb.addColorStop(0, nc); neb.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = neb;
          g.beginPath(); g.arc(nx, ny, nr, 0, Math.PI * 2); g.fill();
        }
        // ringed planet
        const px = W2 * 0.75, py = 34 * k, pr = 20 * k;
        const pg = g.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
        pg.addColorStop(0, '#8a4ae8'); pg.addColorStop(1, '#4a2a98');
        g.fillStyle = pg;
        g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#c8a8ff'; g.lineWidth = 2 * k;
        g.beginPath(); g.ellipse(px, py + 4 * k, 32 * k, 7 * k, -0.3, 0, Math.PI * 2); g.stroke();
        celestial(W2 * 0.22, 50 * k, 10 * k, '#27e6ff', 'rgba(39,230,255,0.5)');
        break;
      }
    }
    return c;
  }

  hills(g, col, baseY, r, step, W2) {
    g.fillStyle = col;
    for (let x = 0; x < W2 + step; x += step) {
      for (const cx of [x, x - W2]) {
        g.beginPath(); g.arc(cx, baseY, r * (0.8 + ((x / step) % 3) * 0.2), Math.PI, 0); g.fill();
      }
    }
  }

  clouds(g, col, count, W2, k) {
    for (let i = 0; i < count; i++) {
      const x = U.rand(30, W2 - 60), y = U.rand(8, 46) * k;
      g.fillStyle = col;
      g.globalAlpha = 0.92;
      g.beginPath();
      g.ellipse(x, y, 17 * k, 5 * k, 0, 0, Math.PI * 2);
      g.ellipse(x + 10 * k, y - 3.5 * k, 10 * k, 4 * k, 0, 0, Math.PI * 2);
      g.ellipse(x - 11 * k, y - 2 * k, 9 * k, 3.6 * k, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  // ---- features ---------------------------------------------------------------
  buildItems(def) {
    this.boxes = [];
    for (const f of def.items) {
      const i = Math.floor(f * this.n);
      const ang = this.tangent(i) + Math.PI / 2;
      for (const off of [-27, -9, 9, 27]) {
        this.boxes.push({
          x: this.xs[i] + Math.cos(ang) * off,
          y: this.ys[i] + Math.sin(ang) * off,
          on: true, t: 0
        });
      }
    }
  }

  buildDecos(def) {
    this.decos = [];
    if (def.decorations) {
      this.decos = def.decorations.map(d => ({ ...d }));
      return;
    }
    if (def.deco === 'farm') {
      this.buildFarmDecos();
      return;
    }
    const sprite = SPR.decos[def.deco];
    if (!sprite) return;
    const scenerySurface = def.voidFall ? SURF.VOID : SURF.OFF;
    let placed = 0, tries = 0;
    while (placed < 46 && tries < 900) {
      tries++;
      const x = U.irand(30, this.size - 30), y = U.irand(30, this.size - 30);
      if (this.surfAt(x, y) === scenerySurface) {
        // keep some distance from road edges
        let nearRoad = false;
        for (const dx of [-70, 0, 70]) for (const dy of [-70, 0, 70]) {
          const s = this.surfAt(x + dx, y + dy);
          if (s === SURF.ROAD || s === SURF.ICE || s === SURF.BOOST) nearRoad = true;
        }
        if (!nearRoad) {
          this.decos.push({ x, y, kind: def.deco, h: U.rand(0.85, 1.25) });
          placed++;
        }
      }
    }
    // A second prop family is placed deliberately near the road, creating
    // readable themed vignettes instead of a field of one repeated object.
    const secondary = { tree: 'flowerbed', palm: 'coral', pine: 'crystal', cactus: 'skull', pillar: 'beacon' }[def.deco];
    for (let k = 0; k < 18; k++) {
      const i = Math.floor((k + 0.45) / 18 * this.n) % this.n;
      const normal = this.tangent(i) + Math.PI / 2;
      const side = k % 2 ? 1 : -1;
      const off = this.roadW / 2 + U.rand(20, 42);
      const x = this.xs[i] + Math.cos(normal) * off * side;
      const y = this.ys[i] + Math.sin(normal) * off * side;
      if (this.surfAt(x, y) === scenerySurface) this.decos.push({ x, y, kind: secondary, h: U.rand(0.65, 1.05) });
    }
    // start-line poles
    const ang = this.tangent(0) + Math.PI / 2;
    for (const side of [-1, 1]) {
      this.decos.push({
        x: this.xs[0] + Math.cos(ang) * (this.roadW / 2 + 18) * side,
        y: this.ys[0] + Math.sin(ang) * (this.roadW / 2 + 18) * side,
        kind: def.deco, h: 1.4
      });
    }
  }

  buildFarmDecos() {
    const add = (x, y, kind, h = 1, w = 1) => {
      // Hand-authored scenery may sit close to the timber rails, but it must
      // never spill onto the racing surface or into the pond.
      if (x > 18 && y > 18 && x < this.size - 18 && y < this.size - 18
          && this.surfAt(x, y) === SURF.OFF) {
        this.decos.push({ x, y, kind, h, w });
      }
    };
    const addTrackside = (fraction, side, gap, kind, h = 1, w = 1) => {
      const i = Math.floor(fraction * this.n) % this.n;
      const normal = this.tangent(i) + Math.PI / 2;
      const off = this.roadW / 2 + gap;
      add(this.xs[i] + Math.cos(normal) * off * side,
        this.ys[i] + Math.sin(normal) * off * side, kind, h, w);
    };

    // Round tree clusters frame the same lower straight, right pasture and
    // western hairpin areas shown on the source map. Inner islands help the
    // distinctive lower bend read from the chase camera.
    const trees = [
      [130,1290,1.22],[215,1395,1.12],[405,1455,1.0],[690,1445,1.18],
      [790,1408,1.0],[1060,1350,1.18],[1190,1270,1.1],[1325,1170,1.2],
      [1370,965,1.0],[1360,735,1.12],[1330,520,1.16],[1300,315,1.06],
      [1185,90,1.22],[970,75,1.0],[705,82,1.13],[420,125,1.18],
      [205,330,1.05],[115,590,1.17],[112,850,1.08],[150,1040,1.18]
    ];
    for (const [x, y, h] of trees) add(x, y, 'farmTree', h);

    for (const [x, y, h] of [
      [820,1250,0.92],[900,1268,0.8],[1260,455,0.9],[470,405,0.86],
      [280,1010,0.82],[1195,720,0.8],[560,1385,0.88]
    ]) add(x, y, 'hay', h);
    for (const [x, y, h] of [
      [1190,390,0.72],[1220,420,0.66],[430,438,0.68],[455,425,0.62],
      [720,1232,0.65],[305,1130,0.7]
    ]) add(x, y, 'farmCrate', h);
    for (const [x, y, h] of [
      [1160,285,0.72],[1200,310,0.68],[690,220,0.75],[530,465,0.68],
      [300,860,0.74],[1040,990,0.68],[655,1375,0.7],[1110,1190,0.72]
    ]) add(x, y, 'farmFlowers', h);
    for (const [x, y, h] of [
      [560,380,0.78],[610,420,0.76],[355,495,0.8],[265,560,0.72],
      [1020,300,0.8],[1160,560,0.78],[1040,1225,0.76],[640,1280,0.72]
    ]) add(x, y, 'farmBush', h);
    // Extra trackside clusters remain consistently behind the rails even as
    // the hand-shaped spline is refined.
    for (const [f, side, gap, kind, h] of [
      [0.035,-1,32,'hay',0.8],[0.145,1,38,'farmFlowers',0.7],
      [0.255,-1,34,'farmBush',0.78],[0.335,1,42,'farmCrate',0.7],
      [0.425,-1,30,'farmFlowers',0.72],[0.515,1,36,'hay',0.86],
      [0.605,-1,40,'farmBush',0.74],[0.715,1,31,'farmFlowers',0.7],
      [0.79,-1,38,'farmCrate',0.68],[0.88,1,34,'farmBush',0.76],
      [0.94,-1,42,'hay',0.82]
    ]) addTrackside(f, side, gap, kind, h);
    // Bright picnic rugs and parasols echo the small red/blue gathering areas
    // scattered around the supplied overhead map.
    for (const [x, y, h] of [
      [630,95,0.72],[1135,105,0.76],[1245,300,0.7],
      [410,420,0.66],[1180,845,0.72],[790,1410,0.7]
    ]) add(x, y, 'farmPicnic', h);

    // Raised posts supplement the detailed fence already painted into the map
    // texture, especially near the camera where flat rails would disappear.
    const stride = Math.max(14, Math.round(this.n / 32));
    for (let i = 0; i < this.n; i += stride) {
      const normal = this.tangent(i) + Math.PI / 2;
      for (const side of [-1, 1]) {
        const off = this.roadW / 2 + 11;
        add(this.xs[i] + Math.cos(normal) * off * side,
          this.ys[i] + Math.sin(normal) * off * side, 'farmFence', 0.72, 1.2);
      }
    }
  }

  buildLandmarks(def) {
    if (def.landmarks) {
      this.landmarks = def.landmarks.map(lm => ({ ...lm }));
      return;
    }
    const kinds = { tree: 'windmill', palm: 'lighthouse', pine: 'observatory', cactus: 'temple', pillar: 'portal' };
    const fractions = { tree: 0.36, palm: 0.68, pine: 0.46, cactus: 0.27, pillar: 0.56 };
    const sideFor = { tree: 1, palm: -1, pine: 1, cactus: -1, pillar: 1 };
    const f = fractions[def.deco], i = Math.floor(this.n * f);
    const normal = this.tangent(i) + Math.PI / 2;
    const off = def.deco === 'pillar' ? 92 : 112;
    this.landmarks = [{
      x: U.clamp(this.xs[i] + Math.cos(normal) * off * sideFor[def.deco], 45, this.size - 45),
      y: U.clamp(this.ys[i] + Math.sin(normal) * off * sideFor[def.deco], 45, this.size - 45),
      kind: kinds[def.deco],
      h: def.deco === 'tree' ? 1.2 : 1
    }];
  }

  buildAnimals(def) {
    this.animals = [];
    if (!def.cows) return;
    for (const spec of def.cows) {
      const cow = { ...spec, bob: spec.phase || 0, startleT: 0 };
      if (spec.f != null) {
        cow.idx = Math.floor(spec.f * this.n) % this.n;
        cow.baseX = this.xs[cow.idx]; cow.baseY = this.ys[cow.idx];
        const normal = this.tangent(cow.idx) + Math.PI / 2;
        cow.nx = Math.cos(normal); cow.ny = Math.sin(normal);
        const lateral = (spec.offset || 0) + Math.sin(spec.phase || 0) * (spec.range || 0);
        cow.x = cow.baseX + cow.nx * lateral;
        cow.y = cow.baseY + cow.ny * lateral;
      }
      this.animals.push(cow);
    }
  }

  buildGrid() {
    // 18 slots, 2 columns, staggered behind the start line
    this.grid = [];
    const perRow = 5; // idx samples of spacing
    for (let s = 0; s < 18; s++) {
      const row = Math.floor(s / 2), col = s % 2;
      const i = ((this.n - 8 - row * perRow) % this.n + this.n) % this.n;
      const ang = this.tangent(i) + Math.PI / 2;
      const off = col === 0 ? -20 : 20;
      this.grid.push({
        x: this.xs[i] + Math.cos(ang) * off,
        y: this.ys[i] + Math.sin(ang) * off,
        angle: this.tangent(i),
        idx: i
      });
    }
  }

  surfAt(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.size || yi >= this.size) return SURF.VOID;
    return this.surf[yi * this.size + xi];
  }

  // Four tyre probes provide gradual edge behaviour. Water/void only trigger a
  // rescue when the centre or at least half the kart has left solid ground.
  sampleKartSurfaces(x, y, angle) {
    const fwdX = Math.cos(angle), fwdY = Math.sin(angle);
    const sideX = -fwdY, sideY = fwdX;
    const tyres = [];
    for (const f of [-4.5, 4.5]) for (const s of [-4, 4]) {
      tyres.push(this.surfAt(x + fwdX * f + sideX * s, y + fwdY * f + sideY * s));
    }
    const center = this.surfAt(x, y);
    const count = code => tyres.reduce((n, v) => n + (v === code ? 1 : 0), 0);
    const voidN = count(SURF.VOID), waterN = count(SURF.WATER);
    let primary = center;
    if (center === SURF.VOID || voidN >= 2) primary = SURF.VOID;
    else if (center === SURF.WATER || waterN >= 2) primary = SURF.WATER;
    return {
      primary,
      offroad: count(SURF.OFF) / tyres.length,
      ice: count(SURF.ICE) / tyres.length,
      boost: center === SURF.BOOST || count(SURF.BOOST) > 0,
      tyres
    };
  }

  crossedForward(previous, current, target) {
    if (previous < 0 || current < 0) return false;
    let advance = current - previous;
    if (advance < -this.n / 2) advance += this.n;
    if (advance <= 0 || advance > this.n / 3) return false;
    let toTarget = target - previous;
    if (toTarget < 0) toTarget += this.n;
    return toTarget > 0 && toTarget <= advance;
  }

  cornerRadiusAhead(index, lookahead) {
    let radius = Infinity;
    const limit = Math.max(8, lookahead || 28);
    for (let k = 0; k < limit; k += 4) {
      const a = this.tangent((index + k) % this.n);
      const b = this.tangent((index + k + 4) % this.n);
      const turn = Math.abs(U.wrapPI(b - a));
      if (turn > 0.002) radius = Math.min(radius, 32 / turn);
    }
    return radius;
  }

  // nearest centerline index, searching a window around `last` (-1 = full scan)
  nearestIdx(x, y, last) {
    const n = this.n;
    let best = -1, bestD = Infinity;
    if (last >= 0) {
      for (let k = -30; k <= 30; k++) {
        const i = ((last + k) % n + n) % n;
        const dx = this.xs[i] - x, dy = this.ys[i] - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (bestD < 90 * 90) return best;
    }
    for (let i = 0; i < n; i += 4) {
      const dx = this.xs[i] - x, dy = this.ys[i] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    // refine around coarse best
    const coarse = best;
    for (let k = -4; k <= 4; k++) {
      const i = ((coarse + k) % n + n) % n;
      const dx = this.xs[i] - x, dy = this.ys[i] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
}
