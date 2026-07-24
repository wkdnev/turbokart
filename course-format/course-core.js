(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CourseCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FORMAT_VERSION = '1.0.0';
  const PACKAGE_TYPE = 'turbo-kart-course';
  const STORAGE_KEY = 'turbo-kart-gp:custom-courses:v1';
  const DRAFT_KEY = 'turbo-kart-gp:course-designer:draft:v1';
  const LIMITS = Object.freeze({
    worldSizes: [1024, 1536], maxNodes: 256, maxAreas: 256,
    maxPlacements: 1000, maxAssets: 64, maxAssetBytes: 4 * 1024 * 1024,
    maxPackageBytes: 25 * 1024 * 1024
  });

  const THEMES = Object.freeze({
    pasture: {
      label: 'Pasture', deco: 'tree', road: '#d9a43a', edge: '#7d4c23',
      ground: '#25a43a', speck: '#17862d', sky: { top: '#1689db', bot: '#c9efff', kind: 'farm' },
      fog: [0.72, 0.91, 0.99], voidC: [0.16, 0.64, 0.24]
    },
    plains: {
      label: 'Green Plains', deco: 'tree', road: '#8f8f9c', edge: '#f2e15a',
      ground: '#3fa83f', speck: '#359035', sky: { top: '#3f9fe0', bot: '#bfe6f8', kind: 'day' },
      fog: [0.72, 0.88, 0.96], voidC: [0.25, 0.66, 0.25]
    },
    coast: {
      label: 'Coast', deco: 'palm', road: '#9a8f7a', edge: '#ffffff',
      ground: '#e0c98a', speck: '#d8b878', sky: { top: '#ff8a50', bot: '#ffe8b0', kind: 'sunset' },
      fog: [1, 0.85, 0.6], voidC: [0.17, 0.5, 0.83]
    },
    snow: {
      label: 'Snow', deco: 'pine', road: '#7f8fa8', edge: '#e84d4d',
      ground: '#eef4fb', speck: '#d8e4f0', sky: { top: '#8fa8c8', bot: '#e8f0f8', kind: 'snow' },
      fog: [0.85, 0.9, 0.95], voidC: [0.93, 0.96, 0.98]
    },
    desert: {
      label: 'Desert', deco: 'cactus', road: '#7a6a58', edge: '#f0e8d8',
      ground: '#e0c98a', speck: '#d0b070', sky: { top: '#ff9a40', bot: '#fff0c8', kind: 'desert' },
      fog: [1, 0.9, 0.7], voidC: [0.88, 0.79, 0.54]
    },
    space: {
      label: 'Space', deco: 'pillar', road: '#1c1c30', edge: '#27e6ff',
      ground: '#07071a', speck: '#101030', sky: { top: '#030312', bot: '#1a2a5a', kind: 'space' },
      fog: [0.03, 0.03, 0.1], voidC: [0.03, 0.03, 0.1], voidFall: true
    }
  });

  const BUILTIN_ASSETS = Object.freeze([
    { id: 'builtin.tree', label: 'Round Tree', kind: 'tree', category: 'Trees', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.palm', label: 'Palm Tree', kind: 'palm', category: 'Trees', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.pine', label: 'Pine Tree', kind: 'pine', category: 'Trees', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.cactus', label: 'Cactus', kind: 'cactus', category: 'Plants', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.rock', label: 'Rock', kind: 'rock', category: 'Props', worldSize: { width: 20, height: 20 } },
    { id: 'builtin.flowerbed', label: 'Flower Bed', kind: 'flowerbed', category: 'Plants', worldSize: { width: 23, height: 15 } },
    { id: 'builtin.crystal', label: 'Crystal', kind: 'crystal', category: 'Props', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.skull', label: 'Skull', kind: 'skull', category: 'Props', worldSize: { width: 20, height: 20 } },
    { id: 'builtin.beacon', label: 'Beacon', kind: 'beacon', category: 'Props', worldSize: { width: 20, height: 26 } },
    { id: 'builtin.farmTree', label: 'Farm Tree', kind: 'farmTree', category: 'Trees', worldSize: { width: 22, height: 30 } },
    { id: 'builtin.farmFence', label: 'Farm Fence', kind: 'farmFence', category: 'Props', worldSize: { width: 31, height: 18 } },
    { id: 'builtin.hay', label: 'Hay Bale', kind: 'hay', category: 'Props', worldSize: { width: 23, height: 18 } },
    { id: 'builtin.farmCrate', label: 'Farm Crate', kind: 'farmCrate', category: 'Props', worldSize: { width: 18, height: 18 } },
    { id: 'builtin.farmFlowers', label: 'Farm Flowers', kind: 'farmFlowers', category: 'Plants', worldSize: { width: 23, height: 15 } },
    { id: 'builtin.farmBush', label: 'Farm Bush', kind: 'farmBush', category: 'Plants', worldSize: { width: 23, height: 18 } },
    { id: 'builtin.farmPicnic', label: 'Picnic', kind: 'farmPicnic', category: 'Props', worldSize: { width: 30, height: 20 } }
  ]);

  function uid(prefix) {
    let s = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const a = new Uint32Array(4); crypto.getRandomValues(a); s = Array.from(a, x => x.toString(36)).join('');
    } else s = Math.floor(Date.now() * Math.random()).toString(36) + Math.random().toString(36).slice(2);
    return (prefix || 'id') + '.' + s;
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function finite(v) { return typeof v === 'number' && Number.isFinite(v); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function sampleClosedRoute(nodes, per) {
    const out = [], n = nodes.length;
    if (n < 2) return out;
    per = per || 20;
    for (let i = 0; i < n; i++) {
      const p0 = nodes[(i - 1 + n) % n], p1 = nodes[i], p2 = nodes[(i + 1) % n], p3 = nodes[(i + 2) % n];
      for (let j = 0; j < per; j++) {
        const t = j / per, t2 = t * t, t3 = t2 * t;
        out.push({
          x: .5 * (2*p1.x + (-p0.x+p2.x)*t + (2*p0.x-5*p1.x+4*p2.x-p3.x)*t2 + (-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
          y: .5 * (2*p1.y + (-p0.y+p2.y)*t + (2*p0.y-5*p1.y+4*p2.y-p3.y)*t2 + (-p0.y+3*p1.y-3*p2.y+p3.y)*t3)
        });
      }
    }
    return out;
  }
  function shapeContains(shape, point) {
    if (!shape) return false;
    if (shape.type === 'ellipse') {
      const a = -(shape.rotation || 0), cs = Math.cos(a), sn = Math.sin(a);
      const dx = point.x - shape.x, dy = point.y - shape.y;
      const x = dx * cs - dy * sn, y = dx * sn + dy * cs;
      return x*x/(shape.rx*shape.rx) + y*y/(shape.ry*shape.ry) <= 1;
    }
    const pts = shape.points || []; let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if (((a[1] > point.y) !== (b[1] > point.y)) && point.x < (b[0]-a[0])*(point.y-a[1])/(b[1]-a[1])+a[0]) inside = !inside;
    }
    return inside;
  }
  function segmentsIntersect(a, b, c, d) {
    const cross = (p, q, r) => (q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    const ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);
    return ((ab1 > 0 && ab2 < 0) || (ab1 < 0 && ab2 > 0))
      && ((cd1 > 0 && cd2 < 0) || (cd1 < 0 && cd2 > 0));
  }
  function closedLineSelfIntersects(points) {
    for (let i=0;i<points.length;i++) {
      const a=points[i],b=points[(i+1)%points.length];
      for (let j=i+2;j<points.length;j++) {
        if (i===0 && j===points.length-1) continue;
        const c=points[j],d=points[(j+1)%points.length];
        if (segmentsIntersect(a,b,c,d)) return true;
      }
    }
    return false;
  }
  function hashString(input) {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function defaultNodes(size) {
    const cx = size / 2, cy = size / 2, rx = size * 0.34, ry = size * 0.29;
    return Array.from({ length: 12 }, (_, i) => {
      const a = Math.PI / 2 + i / 12 * Math.PI * 2;
      return { id: uid('node'), x: Math.round(cx + Math.cos(a) * rx), y: Math.round(cy + Math.sin(a) * ry) };
    });
  }

  function newCourse(options) {
    options = options || {};
    const size = LIMITS.worldSizes.includes(+options.size) ? +options.size : 1024;
    return {
      id: uid('course'), title: options.title || 'NEW COURSE', subtitle: options.subtitle || 'CREATOR CUP',
      revision: 1, seed: Math.floor(Math.random() * 0x7fffffff),
      world: { width: size, height: size, baseSurface: 'offroad' },
      theme: { preset: options.theme || 'pasture' },
      route: { type: 'closed-spline', defaultWidth: 100, nodes: defaultNodes(size) },
      areas: [],
      gameplay: { items: [0.2, 0.52, 0.8], boosts: [], ice: [], checkpoints: [0.18, 0.38, 0.58, 0.78] },
      placements: [], assets: [], editor: { updatedAt: new Date().toISOString() }
    };
  }

  function createPackage(course) {
    const clean = clone(course);
    clean.editor = undefined;
    const sourceHash = hashString(JSON.stringify(clean));
    return {
      packageType: PACKAGE_TYPE, formatVersion: FORMAT_VERSION,
      compilerVersion: FORMAT_VERSION, courseId: clean.id, revision: clean.revision || 1,
      title: clean.title, seed: clean.seed || 1, sourceHash,
      createdAt: new Date().toISOString(), course: clean,
      assets: clone(clean.assets || [])
    };
  }

  function unwrap(input) {
    if (input && input.packageType === PACKAGE_TYPE) return input.course;
    return input;
  }

  function validate(input) {
    const issues = [];
    const add = (severity, code, message, entityId) => issues.push({ severity, code, message, entityId: entityId || null });
    if (!input || typeof input !== 'object') {
      add('error', 'document.invalid', 'The course document is missing or invalid.');
      return { valid: false, issues };
    }
    if (input.packageType && input.packageType !== PACKAGE_TYPE) add('error', 'package.type', 'This is not a Turbo Kart GP course package.');
    if (input.formatVersion && String(input.formatVersion).split('.')[0] !== '1') add('error', 'package.version', 'This course format version is not supported.');
    const c = unwrap(input);
    if (!c || typeof c !== 'object') { add('error', 'course.missing', 'The package has no course document.'); return { valid: false, issues }; }
    if (!c.id || typeof c.id !== 'string') add('error', 'course.id', 'The course needs a stable ID.');
    if (!c.title || !String(c.title).trim()) add('error', 'course.title', 'Enter a course title.');
    if (String(c.title || '').length > 40) add('error', 'course.title-length', 'Course title must be 40 characters or fewer.');
    const w = c.world && c.world.width, h = c.world && c.world.height;
    if (!LIMITS.worldSizes.includes(w) || w !== h) add('error', 'world.size', 'World size must be a supported square preset (1024 or 1536).');
    if (!THEMES[c.theme && c.theme.preset]) add('error', 'theme.unknown', 'Select a supported theme preset.');
    const nodes = c.route && c.route.nodes;
    if (!Array.isArray(nodes) || nodes.length < 6) add('error', 'route.nodes-min', 'A closed course needs at least six route nodes.');
    if (Array.isArray(nodes) && nodes.length > LIMITS.maxNodes) add('error', 'route.nodes-max', `A course may have at most ${LIMITS.maxNodes} route nodes.`);
    if (!finite(c.route && c.route.defaultWidth) || c.route.defaultWidth < 72 || c.route.defaultWidth > 180) add('error', 'route.width', 'Road width must be between 72 and 180 world units.');
    const ids = new Set();
    for (const n of nodes || []) {
      if (!n.id || ids.has(n.id)) add('error', 'entity.id', 'Every route node needs a unique ID.', n.id);
      ids.add(n.id);
      if (!finite(n.x) || !finite(n.y)) add('error', 'route.coordinate', 'Route coordinates must be finite numbers.', n.id);
      else if (n.x < 50 || n.y < 50 || n.x > w - 50 || n.y > h - 50) add('error', 'route.bounds', 'Keep the route at least 50 units inside the world.', n.id);
    }
    if (Array.isArray(nodes) && nodes.length >= 6) {
      let total = 0, tight = 0;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[(i - 1 + nodes.length) % nodes.length], b = nodes[i], d = nodes[(i + 1) % nodes.length];
        total += distance(b, d);
        if (distance(b, d) < 26) add('warning', 'route.short-span', 'Two route nodes are extremely close.', b.id);
        const a1 = Math.atan2(b.y - a.y, b.x - a.x), a2 = Math.atan2(d.y - b.y, d.x - b.x);
        let turn = Math.abs(((a2 - a1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (turn > 2.55) tight++;
      }
      if (total < w * 1.25) add('warning', 'route.short', 'This course is very short for its world size.');
      if (tight) add('warning', 'route.tight', `${tight} route corner(s) may be too abrupt for clean driving.`);
    }
    const areas = Array.isArray(c.areas) ? c.areas : [];
    if (areas.length > LIMITS.maxAreas) add('error', 'areas.max', `A course may have at most ${LIMITS.maxAreas} surface areas.`);
    for (const a of areas) {
      if (!a.id || ids.has(a.id)) add('error', 'entity.id', 'Every area needs a unique ID.', a.id); else ids.add(a.id);
      if (!['road', 'offroad', 'water', 'ice', 'boost', 'void'].includes(a.surface)) add('error', 'area.surface', 'Area has an unsupported surface.', a.id);
      if (!a.shape || !['ellipse', 'polygon'].includes(a.shape.type)) add('error', 'area.shape', 'Area must be an ellipse or polygon.', a.id);
      if (a.shape && a.shape.type === 'ellipse' && (!finite(a.shape.x) || !finite(a.shape.y) || !(a.shape.rx > 2) || !(a.shape.ry > 2))) add('error', 'area.ellipse', 'Ellipse position and radii are invalid.', a.id);
      if (a.shape && a.shape.type === 'polygon' && (!Array.isArray(a.shape.points) || a.shape.points.length < 3)) add('error', 'area.polygon', 'A polygon needs at least three points.', a.id);
      if (a.shape && a.shape.type === 'ellipse' && finite(a.shape.x) && finite(a.shape.y)
          && (a.shape.x-a.shape.rx < 0 || a.shape.y-a.shape.ry < 0 || a.shape.x+a.shape.rx > w || a.shape.y+a.shape.ry > h)) add('error', 'area.bounds', 'Area extends outside the world.', a.id);
      if (a.shape && a.shape.type === 'polygon' && Array.isArray(a.shape.points)
          && a.shape.points.some(p => !Array.isArray(p) || !finite(p[0]) || !finite(p[1]) || p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h)) add('error', 'area.bounds', 'Area has invalid points or extends outside the world.', a.id);
      if (a.shape && a.shape.type === 'polygon' && Array.isArray(a.shape.points) && a.shape.points.length >= 4
          && a.shape.points.every(p => Array.isArray(p) && finite(p[0]) && finite(p[1]))
          && closedLineSelfIntersects(a.shape.points.map(p => ({x:p[0],y:p[1]})))) add('error', 'area.self-intersection', 'Polygon edges cross each other.', a.id);
    }
    if (Array.isArray(nodes) && nodes.length >= 6 && finite(w)) {
      const sampled = sampleClosedRoute(nodes, 20), unsafeAreas = new Set(); let outOfBounds = false;
      if (closedLineSelfIntersects(sampled)) add('error', 'route.self-intersection', 'The smoothed racing line crosses itself. Use a road plaza with a single canonical line instead.');
      for (const p of sampled) {
        if (p.x < 4 || p.y < 4 || p.x > w-4 || p.y > h-4) outOfBounds = true;
        let unsafe = null;
        for (const a of areas) if (a.surface === 'offroad' && shapeContains(a.shape, p)) unsafe = a;
        for (const a of areas) if (!['road','offroad'].includes(a.surface) && shapeContains(a.shape, p)) unsafe = a;
        if (unsafe) unsafeAreas.add(unsafe.id);
      }
      if (outOfBounds) add('error', 'route.spline-bounds', 'The smoothed racing line leaves the world even though its nodes are inside.');
      for (const id of unsafeAreas) add('error', 'route.surface-obstruction', 'An off-road or hazard area crosses the canonical racing line.', id);
    }
    const placements = Array.isArray(c.placements) ? c.placements : [];
    if (placements.length > LIMITS.maxPlacements) add('error', 'placements.max', `A course may have at most ${LIMITS.maxPlacements} scenery objects.`);
    const assetIds = new Set(BUILTIN_ASSETS.map(a => a.id));
    let totalAssetBytes = 0;
    for (const a of c.assets || []) {
      if (!a.id || assetIds.has(a.id)) add('error', 'asset.id', 'Every custom asset needs a unique ID.', a.id); else assetIds.add(a.id);
      if (!a.dataUrl || !/^data:image\/(png|webp);base64,/i.test(a.dataUrl)) add('error', 'asset.data', 'Custom assets must be embedded PNG or WebP images.', a.id);
      const payloadLength = typeof a.dataUrl === 'string' ? (a.dataUrl.split(',')[1] || '').length : 0;
      const encodedBytes = Math.ceil(payloadLength * 3 / 4);
      totalAssetBytes += encodedBytes;
      if (encodedBytes > LIMITS.maxAssetBytes || (a.bytes || 0) > LIMITS.maxAssetBytes) add('error', 'asset.size', 'Custom asset exceeds the per-file limit.', a.id);
      if (!a.pixelSize || !finite(a.pixelSize.width) || !finite(a.pixelSize.height)
          || a.pixelSize.width < 1 || a.pixelSize.height < 1 || a.pixelSize.width > 2048 || a.pixelSize.height > 2048) add('error', 'asset.dimensions', 'Custom asset dimensions must be between 1 and 2048 pixels.', a.id);
    }
    if ((c.assets || []).length > LIMITS.maxAssets) add('error', 'assets.max', `A course may have at most ${LIMITS.maxAssets} custom assets.`);
    if (totalAssetBytes > LIMITS.maxPackageBytes) add('error', 'assets.total-size', 'Combined custom assets exceed the package size limit.');
    for (const p of placements) {
      if (!p.id || ids.has(p.id)) add('error', 'entity.id', 'Every scenery placement needs a unique ID.', p.id); else ids.add(p.id);
      if (!assetIds.has(p.assetId)) add('error', 'placement.asset', 'Scenery references a missing asset.', p.id);
      if (!finite(p.x) || !finite(p.y) || p.x < 0 || p.y < 0 || p.x > w || p.y > h) add('error', 'placement.bounds', 'Scenery is outside the world.', p.id);
      if (!finite(p.scale) || p.scale < 0.25 || p.scale > 3) add('error', 'placement.scale', 'Scenery scale must be between 0.25 and 3.', p.id);
    }
    for (const key of ['items', 'boosts', 'ice', 'checkpoints']) {
      for (const f of (c.gameplay && c.gameplay[key]) || []) if (!finite(f) || f < 0 || f >= 1) add('error', `gameplay.${key}`, `${key} positions must be route fractions from 0 up to 1.`);
    }
    const checkpoints = (c.gameplay && c.gameplay.checkpoints) || [];
    if (checkpoints.length < 4) add('error', 'gameplay.checkpoints-min', 'Add at least four ordered checkpoints to prevent shortcut laps.');
    if (checkpoints.some((f, i) => i && f <= checkpoints[i-1])) add('error', 'gameplay.checkpoints-order', 'Checkpoint fractions must be in increasing order.');
    const errors = issues.filter(i => i.severity === 'error').length;
    return { valid: errors === 0, errors, warnings: issues.filter(i => i.severity === 'warning').length, issues };
  }

  function assetLookup(course) {
    const out = {};
    for (const a of BUILTIN_ASSETS) out[a.id] = a;
    for (const a of course.assets || []) out[a.id] = a;
    return out;
  }

  function toRuntimeDefinition(input) {
    const c = unwrap(input), preset = THEMES[c.theme.preset] || THEMES.pasture;
    const roadAreas = [], roadIslands = [], surfaceAreas = [];
    for (const a of c.areas || []) {
      const shape = clone(a.shape);
      if (a.surface === 'road' && shape.type === 'polygon') roadAreas.push({ points: shape.points });
      else if (a.surface === 'offroad') {
        if (shape.type === 'polygon') roadIslands.push({ points: shape.points, merged: !!a.merged });
        else roadIslands.push({ x: shape.x, y: shape.y, rx: shape.rx, ry: shape.ry, rot: shape.rotation || 0, merged: !!a.merged });
      } else surfaceAreas.push({ surface: a.surface, shape });
    }
    const assets = assetLookup(c);
    const decorations = (c.placements || []).map(p => {
      const asset = assets[p.assetId] || {};
      return { id: p.id, x: p.x, y: p.y, h: p.scale || 1, w: 1, kind: asset.kind || null, assetId: p.assetId };
    });
    return {
      id: c.id, revision: c.revision || 1, name: String(c.title || 'CUSTOM COURSE').toUpperCase(),
      sub: String(c.subtitle || 'CREATOR COURSE').toUpperCase(), custom: true,
      seed: c.seed || 1,
      size: c.world.width, roadW: c.route.defaultWidth,
      pts: c.route.nodes.map(n => [n.x, n.y]),
      road: c.theme.roadColor || preset.road, edge: c.theme.edgeColor || preset.edge,
      ground: c.theme.groundColor || preset.ground, speck: c.theme.speckColor || preset.speck,
      sky: clone(preset.sky), fog: clone(preset.fog), voidC: clone(preset.voidC),
      deco: preset.deco, voidFall: c.world.baseSurface === 'void' || !!preset.voidFall,
      items: clone((c.gameplay && c.gameplay.items) || []), boosts: clone((c.gameplay && c.gameplay.boosts) || []),
      ice: clone((c.gameplay && c.gameplay.ice) || []), checkpoints: clone((c.gameplay && c.gameplay.checkpoints) || [0.18, 0.38, 0.58, 0.78]),
      water: [], roadAreas, roadIslands, surfaceAreas, decorations,
      customAssets: clone(c.assets || []), coursePackage: input.packageType ? clone(input) : createPackage(c)
    };
  }

  function safeParse(text) {
    if (typeof text !== 'string' || text.length > LIMITS.maxPackageBytes) throw new Error('Course package is empty or exceeds the size limit.');
    const parsed = JSON.parse(text);
    const report = validate(parsed);
    if (!report.valid) {
      const e = new Error(report.issues.filter(i => i.severity === 'error').slice(0, 5).map(i => i.message).join(' '));
      e.report = report; throw e;
    }
    return parsed.packageType ? parsed : createPackage(parsed);
  }

  return {
    FORMAT_VERSION, PACKAGE_TYPE, STORAGE_KEY, DRAFT_KEY, LIMITS, THEMES, BUILTIN_ASSETS,
    uid, clone, clamp, hashString, sampleClosedRoute, shapeContains, segmentsIntersect, newCourse, createPackage, unwrap, validate,
    toRuntimeDefinition, safeParse
  };
});
