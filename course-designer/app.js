(function () {
  'use strict';
  const C = window.CourseCore;
  if (!C) throw new Error('CourseCore failed to load.');

  const $ = id => document.getElementById(id);
  const canvas = $('editorCanvas'), ctx = canvas.getContext('2d');
  const state = {
    course: null, tool: 'select', selectedAsset: C.BUILTIN_ASSETS[0].id,
    selection: null, history: [], future: [], dragging: null,
    zoom: 1, panX: 0, panY: 0, dpr: 1, dirty: false,
    customImages: {}, toastTimer: 0, autosaveTimer: 0
  };

  const ASSET_ICONS = { tree: '🌳', palm: '🌴', pine: '🌲', cactus: '🌵', rock: '🪨', flowerbed: '🌸', crystal: '💎', skull: '💀', beacon: '🔆', farmTree: '🌳', farmFence: '🪵', hay: '🟨', farmCrate: '📦', farmFlowers: '🌼', farmBush: '🌿', farmPicnic: '⛱️' };

  function toast(message, bad) {
    const t = $('toast'); t.textContent = message; t.style.background = bad ? '#ff667a' : '#66e59b';
    t.classList.add('show'); clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function snapshot() { return C.clone(state.course); }
  function remember() {
    state.history.push(snapshot());
    if (state.history.length > 80) state.history.shift();
    state.future.length = 0; state.dirty = true; updateUndo(); scheduleAutosave();
  }
  function restore(doc) {
    state.course = C.clone(doc); state.selection = null; state.dragging = null;
    loadCustomImages(); syncForm(); renderAssets(); render();
  }
  function undo() {
    if (!state.history.length) return;
    state.future.push(snapshot()); restore(state.history.pop()); state.dirty = true; updateUndo(); scheduleAutosave();
  }
  function redo() {
    if (!state.future.length) return;
    state.history.push(snapshot()); restore(state.future.pop()); state.dirty = true; updateUndo(); scheduleAutosave();
  }
  function updateUndo() { $('undoBtn').disabled = !state.history.length; $('redoBtn').disabled = !state.future.length; }

  function scheduleAutosave() {
    $('saveStatus').textContent = 'Unsaved changes';
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = setTimeout(() => saveDraft(true), 800);
  }
  function saveDraft(silent) {
    state.course.editor = state.course.editor || {};
    state.course.editor.updatedAt = new Date().toISOString();
    if (typeof CourseStore !== 'undefined') {
      $('saveStatus').textContent = 'Saving…';
      try { localStorage.setItem(C.DRAFT_KEY, JSON.stringify(state.course)); } catch (e) {}
      CourseStore.putDraft(snapshot()).then(() => {
        state.dirty = false; $('saveStatus').textContent = 'Draft saved';
        if (!silent) toast('Draft saved in this browser.');
      }).catch(e => { $('saveStatus').textContent = 'Save failed'; if (!silent) toast('Draft database save failed: ' + e.message, true); });
      return;
    }
    try {
      localStorage.setItem(C.DRAFT_KEY, JSON.stringify(state.course));
      state.dirty = false; $('saveStatus').textContent = 'Draft saved';
      if (!silent) toast('Draft saved in this browser.');
    } catch (e) { $('saveStatus').textContent = 'Save failed'; if (!silent) toast('Draft could not be saved: ' + e.message, true); }
  }

  function readDraft() {
    try { const raw = localStorage.getItem(C.DRAFT_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }

  function setCourse(course, clearHistory) {
    if (clearHistory) { state.history.length = 0; state.future.length = 0; }
    state.course = course; state.selection = null; state.zoom = 1; state.panX = state.panY = 0;
    loadCustomImages(); syncForm(); renderAssets(); updateUndo(); render();
  }

  function allAssets() { return C.BUILTIN_ASSETS.concat(state.course.assets || []); }
  function assetById(id) { return allAssets().find(a => a.id === id); }
  function loadCustomImages() {
    state.customImages = {};
    for (const asset of state.course.assets || []) {
      const img = new Image(); img.onload = render; img.src = asset.dataUrl; state.customImages[asset.id] = img;
    }
  }

  function renderAssets() {
    const q = $('assetSearch').value.trim().toLowerCase();
    const list = $('assetList'); list.textContent = '';
    for (const asset of allAssets().filter(a => !q || (asset.label || asset.id).toLowerCase().includes(q))) {
      const b = document.createElement('button'); b.className = 'asset-card' + (state.selectedAsset === asset.id ? ' selected' : '');
      b.dataset.assetId = asset.id;
      if (asset.dataUrl) {
        const img = document.createElement('img'); img.src = asset.dataUrl; img.alt = ''; b.appendChild(img);
      } else {
        const icon = document.createElement('span'); icon.className = 'asset-icon'; icon.textContent = ASSET_ICONS[asset.kind] || '◆'; b.appendChild(icon);
      }
      const label = document.createElement('span'); label.textContent = asset.label || asset.id; b.appendChild(label);
      b.addEventListener('click', () => { state.selectedAsset = asset.id; setTool('scenery'); renderAssets(); });
      list.appendChild(b);
    }
  }

  function setTool(tool) {
    state.tool = tool;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
    $('toolStatus').textContent = ({ select: 'Select and drag route nodes, areas or scenery.', node: 'Click the map to add a route node after the nearest segment.', scenery: 'Click the map to place the selected 2D asset.', pan: 'Drag to pan the canvas.' })[tool];
    canvas.style.cursor = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';
  }

  function theme() { return C.THEMES[state.course.theme.preset] || C.THEMES.pasture; }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr)), h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    state.dpr = dpr; render();
  }

  function view() {
    const w = canvas.width / state.dpr, h = canvas.height / state.dpr, size = state.course.world.width;
    const scale = Math.min(w, h) * 0.88 / size * state.zoom;
    return { w, h, size, scale, ox: w / 2 - size * scale / 2 + state.panX, oy: h / 2 - size * scale / 2 + state.panY };
  }
  function toWorld(sx, sy) { const v = view(); return { x: (sx - v.ox) / v.scale, y: (sy - v.oy) / v.scale }; }
  function toScreen(x, y) { const v = view(); return { x: v.ox + x * v.scale, y: v.oy + y * v.scale }; }

  function catmull(nodes, per) {
    const out = [], n = nodes.length;
    if (n < 2) return nodes.map(p => ({ x: p.x, y: p.y }));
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

  function pathPolygon(g, points) {
    if (!points.length) return;
    g.beginPath(); g.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]); g.closePath();
  }

  function drawArea(g, area, physics) {
    const t = theme(), sh = area.shape;
    const colors = { road: t.road, offroad: t.ground, water: '#2b8fd4', ice: '#a8dcf2', boost: '#ffb028', void: '#07071a' };
    g.save(); g.fillStyle = physics ? ({road:'#686878',offroad:'#3d8b43',water:'#176db1',ice:'#9bdff5',boost:'#ff9918',void:'#0b0920'}[area.surface]) : colors[area.surface];
    g.strokeStyle = area.surface === 'road' || area.surface === 'offroad' ? t.edge : '#ffffff99'; g.lineWidth = 6;
    if (sh.type === 'ellipse') { g.translate(sh.x, sh.y); g.rotate(sh.rotation || 0); g.beginPath(); g.ellipse(0, 0, sh.rx, sh.ry, 0, 0, Math.PI * 2); }
    else pathPolygon(g, sh.points);
    g.fill(); g.stroke();
    if (state.selection && state.selection.type === 'area' && state.selection.id === area.id) { g.strokeStyle = '#ffe34d'; g.lineWidth = 4; g.setLineDash([10,7]); g.stroke(); }
    if (sh.type === 'polygon' && state.selection && state.selection.id === area.id) {
      g.setLineDash([]);
      sh.points.forEach((pt, index) => {
        const selected = state.selection.type === 'areaPoint' && state.selection.index === index;
        g.fillStyle = selected ? '#ffe34d' : '#ffffff'; g.strokeStyle = '#17213b'; g.lineWidth = 2;
        g.beginPath(); g.arc(pt[0], pt[1], selected ? 8 : 6, 0, Math.PI * 2); g.fill(); g.stroke();
      });
    }
    g.restore();
  }

  function render() {
    if (!state.course) return;
    const v = view(), t = theme(), physics = $('surfaceToggle').checked;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0); ctx.clearRect(0, 0, v.w, v.h);
    ctx.save(); ctx.translate(v.ox, v.oy); ctx.scale(v.scale, v.scale);
    ctx.fillStyle = physics ? '#3d8b43' : t.ground; ctx.fillRect(0, 0, v.size, v.size);
    if ($('gridToggle').checked) {
      ctx.strokeStyle = physics ? '#ffffff12' : '#ffffff16'; ctx.lineWidth = 1 / v.scale;
      for (let x = 0; x <= v.size; x += 64) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,v.size); ctx.stroke(); }
      for (let y = 0; y <= v.size; y += 64) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(v.size,y); ctx.stroke(); }
    }
    for (const a of state.course.areas.filter(a => a.surface === 'road')) drawArea(ctx, a, physics);
    const line = catmull(state.course.route.nodes, 20);
    if (line.length) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(line[0].x,line[0].y); for (let i=1;i<line.length;i++) ctx.lineTo(line[i].x,line[i].y); ctx.closePath();
      ctx.strokeStyle = t.edge; ctx.lineWidth = state.course.route.defaultWidth + 12; ctx.stroke();
      ctx.strokeStyle = physics ? '#686878' : t.road; ctx.lineWidth = state.course.route.defaultWidth; ctx.stroke();
    }
    for (const a of state.course.areas.filter(a => a.surface !== 'road')) drawArea(ctx, a, physics);
    drawGameplay(ctx, line);
    drawPlacements(ctx, v);
    drawNodes(ctx, v);
    ctx.strokeStyle = '#8da3c8'; ctx.lineWidth = 2 / v.scale; ctx.strokeRect(0,0,v.size,v.size);
    ctx.restore();
    updateStats(line); syncSelectionForm();
  }

  function routePoint(line, f) { return line[Math.max(0, Math.min(line.length - 1, Math.floor(f * line.length)))] || {x:0,y:0}; }
  function drawGameplay(g, line) {
    if (!line.length) return;
    const drawBand = (f, color, label) => {
      const i = Math.floor(f * line.length) % line.length, p = line[i], q = line[(i+2)%line.length];
      const a = Math.atan2(q.y-p.y,q.x-p.x) + Math.PI/2, r = state.course.route.defaultWidth*.47;
      g.strokeStyle=color; g.lineWidth=5; g.beginPath(); g.moveTo(p.x-Math.cos(a)*r,p.y-Math.sin(a)*r); g.lineTo(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r); g.stroke();
      if (label) { g.save(); g.translate(p.x,p.y); g.rotate(a-Math.PI/2); g.fillStyle=color; g.font='bold 12px sans-serif'; g.fillText(label,5,-5); g.restore(); }
    };
    drawBand(0,'#ffffff','START');
    for (const f of state.course.gameplay.items || []) drawBand(f,'#46e6ff','ITEM');
    for (const f of state.course.gameplay.boosts || []) drawBand(f,'#ff9d1f','BOOST');
    for (const f of state.course.gameplay.ice || []) drawBand(f,'#b9eeff','ICE');
    for (const f of state.course.gameplay.checkpoints || []) drawBand(f,'#ff65dd','CP');
  }

  function drawPlacements(g, v) {
    for (const p of state.course.placements) {
      const a = assetById(p.assetId), size = 18 / v.scale * (p.scale || 1), img = state.customImages[p.assetId];
      if (img && img.complete) { g.drawImage(img, p.x-size/2, p.y-size, size, size); }
      else { g.font = `${Math.max(14/v.scale, 8)}px serif`; g.textAlign='center'; g.textBaseline='middle'; g.fillText(ASSET_ICONS[a && a.kind] || '◆',p.x,p.y); }
      if (state.selection && state.selection.type === 'placement' && state.selection.id === p.id) { g.strokeStyle='#ffe34d'; g.lineWidth=3/v.scale; g.beginPath(); g.arc(p.x,p.y,14/v.scale,0,Math.PI*2); g.stroke(); }
    }
    g.textAlign='left'; g.textBaseline='alphabetic';
  }

  function drawNodes(g, v) {
    const sel = state.selection;
    g.lineWidth=2/v.scale;
    for (let i=0;i<state.course.route.nodes.length;i++) {
      const n=state.course.route.nodes[i], selected=sel&&sel.type==='node'&&sel.id===n.id;
      g.fillStyle = selected ? '#ffe34d' : i===0 ? '#6aff9a' : '#ffffff'; g.strokeStyle='#17213b';
      g.beginPath(); g.arc(n.x,n.y,(selected?7:5)/v.scale,0,Math.PI*2); g.fill(); g.stroke();
    }
  }

  function updateStats(line) {
    let length=0; for(let i=0;i<line.length;i++) length += Math.hypot(line[(i+1)%line.length].x-line[i].x,line[(i+1)%line.length].y-line[i].y);
    $('courseStats').textContent = `${state.course.route.nodes.length} nodes · ${Math.round(length)}u lap · ${state.course.areas.length} areas · ${state.course.placements.length} assets`;
    $('zoomLabel').textContent = Math.round(state.zoom*100)+'%';
  }

  function pointerPos(e) { const r=canvas.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; }
  function selectionEntity() {
    const s=state.selection; if(!s)return null;
    if(s.type==='node')return state.course.route.nodes.find(x=>x.id===s.id);
    if(s.type==='area')return state.course.areas.find(x=>x.id===s.id);
    if(s.type==='areaPoint')return state.course.areas.find(x=>x.id===s.id);
    if(s.type==='placement')return state.course.placements.find(x=>x.id===s.id);
    return null;
  }
  function areaCenter(a) {
    if(a.shape.type==='ellipse')return {x:a.shape.x,y:a.shape.y};
    const p=a.shape.points; return {x:p.reduce((s,x)=>s+x[0],0)/p.length,y:p.reduce((s,x)=>s+x[1],0)/p.length};
  }
  function hitTest(sx,sy) {
    const w=toWorld(sx,sy), v=view(), r=14/v.scale;
    let best=null,bd=r*r;
    for(const n of state.course.route.nodes){const d=(n.x-w.x)**2+(n.y-w.y)**2;if(d<bd){best={type:'node',id:n.id};bd=d;}}
    for(const p of state.course.placements){const d=(p.x-w.x)**2+(p.y-w.y)**2;if(d<bd){best={type:'placement',id:p.id};bd=d;}}
    for(const a of state.course.areas)if(a.shape.type==='polygon')for(let i=0;i<a.shape.points.length;i++){const pt=a.shape.points[i],d=(pt[0]-w.x)**2+(pt[1]-w.y)**2;if(d<bd){best={type:'areaPoint',id:a.id,index:i};bd=d;}}
    for(const a of state.course.areas){const c=areaCenter(a),d=(c.x-w.x)**2+(c.y-w.y)**2;if(d<bd){best={type:'area',id:a.id};bd=d;}}
    return best;
  }
  function nearestSegment(w) {
    const ns=state.course.route.nodes; let best=0,bd=Infinity;
    for(let i=0;i<ns.length;i++){
      const a=ns[i],b=ns[(i+1)%ns.length],vx=b.x-a.x,vy=b.y-a.y,ll=vx*vx+vy*vy||1,t=Math.max(0,Math.min(1,((w.x-a.x)*vx+(w.y-a.y)*vy)/ll));
      const x=a.x+vx*t,y=a.y+vy*t,d=(w.x-x)**2+(w.y-y)**2;if(d<bd){bd=d;best=i;}
    } return best;
  }

  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); const p=pointerPos(e),w=toWorld(p.x,p.y);
    if(state.tool==='pan'||e.button===1){state.dragging={type:'pan',sx:p.x,sy:p.y,panX:state.panX,panY:state.panY};canvas.style.cursor='grabbing';return;}
    if(state.tool==='node'){
      remember(); const i=nearestSegment(w),n={id:C.uid('node'),x:Math.round(w.x),y:Math.round(w.y)};state.course.route.nodes.splice(i+1,0,n);state.selection={type:'node',id:n.id};setTool('select');render();return;
    }
    if(state.tool==='scenery'){
      remember(); const obj={id:C.uid('placement'),assetId:state.selectedAsset,x:Math.round(w.x),y:Math.round(w.y),scale:1,rotation:0,layer:'scenery'};state.course.placements.push(obj);state.selection={type:'placement',id:obj.id};render();return;
    }
    state.selection=hitTest(p.x,p.y); const entity=selectionEntity();
    if(entity){state.dragging={type:'entity',start:snapshot(),wx:w.x,wy:w.y};}
    render();
  });
  canvas.addEventListener('pointermove', e => {
    const p=pointerPos(e),w=toWorld(p.x,p.y);$('cursorReadout').textContent=`X ${Math.round(w.x)} · Y ${Math.round(w.y)}`;
    if(!state.dragging)return;
    if(state.dragging.type==='pan'){state.panX=state.dragging.panX+p.x-state.dragging.sx;state.panY=state.dragging.panY+p.y-state.dragging.sy;render();return;}
    const entity=selectionEntity();if(!entity)return;const dx=w.x-state.dragging.wx,dy=w.y-state.dragging.wy;
    if(state.selection.type==='areaPoint') {
      const pt=entity.shape.points[state.selection.index];pt[0]+=dx;pt[1]+=dy;
    } else if(state.selection.type==='area'){
      if(entity.shape.type==='ellipse'){entity.shape.x+=dx;entity.shape.y+=dy;}else entity.shape.points.forEach(pt=>{pt[0]+=dx;pt[1]+=dy;});
    }else{entity.x+=dx;entity.y+=dy;}
    state.dragging.wx=w.x;state.dragging.wy=w.y;state.dirty=true;render();
  });
  function endDrag(){if(!state.dragging)return;if(state.dragging.type==='entity'){state.history.push(state.dragging.start);state.future.length=0;updateUndo();scheduleAutosave();}state.dragging=null;canvas.style.cursor=state.tool==='pan'?'grab':'default';}
  canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('wheel',e=>{e.preventDefault();state.zoom=C.clamp(state.zoom*(e.deltaY>0?.9:1.1),.45,4);render();},{passive:false});

  function selectedNodeIndex() { if(!state.selection||state.selection.type!=='node')return 0;return Math.max(0,state.course.route.nodes.findIndex(n=>n.id===state.selection.id)); }
  function insertPiece(type) {
    const ns=state.course.route.nodes,i=selectedNodeIndex(),a=ns[i],b=ns[(i+1)%ns.length];if(!a||!b)return;
    remember(); const vx=b.x-a.x,vy=b.y-a.y,len=Math.hypot(vx,vy)||1,nx=-vy/len,ny=vx/len;
    const specs={straight:[[.33,0],[.66,0]],gentleLeft:[[.33,.16],[.66,.16]],gentleRight:[[.33,-.16],[.66,-.16]],hairpinLeft:[[.22,.25],[.5,.45],[.78,.25]],hairpinRight:[[.22,-.25],[.5,-.45],[.78,-.25]],chicaneLeft:[[.25,.2],[.5,0],[.75,-.2]],chicaneRight:[[.25,-.2],[.5,0],[.75,.2]]}[type];
    const made=specs.map(([f,o])=>({id:C.uid('node'),x:Math.round(a.x+vx*f+nx*len*o),y:Math.round(a.y+vy*f+ny*len*o)}));
    ns.splice(i+1,0,...made);state.selection={type:'node',id:made[made.length-1].id};render();
  }

  function addArea(surface, merged) {
    remember();const s=state.course.world.width,c=s/2,a={id:C.uid('area'),operation:surface==='road'?'add':'replace',surface,merged:!!merged,shape:{type:'ellipse',x:c+state.panX/view().scale,y:c+state.panY/view().scale,rx:surface==='road'?150:55,ry:surface==='road'?105:48,rotation:0}};
    state.course.areas.push(a);state.selection={type:'area',id:a.id};render();
  }
  function addPlaza(){remember();const s=state.course.world.width,c=s/2,d=130,a={id:C.uid('area'),operation:'add',surface:'road',shape:{type:'polygon',points:[[c-d,c-d*.7],[c+d,c-d*.7],[c+d,c+d*.7],[c-d,c+d*.7]]}};state.course.areas.unshift(a);state.selection={type:'area',id:a.id};render();}
  function addPolygonIsland(merged) { remember();const s=state.course.world.width,c=s/2,a={id:C.uid('area'),operation:'replace',surface:'offroad',merged:!!merged,shape:{type:'polygon',points:merged?[[c-70,c+55],[c-58,c-20],[c-28,c-55],[c+18,c-62],[c+54,c-35],[c+72,c+5],[c+74,c+70]]:[[c-60,c-15],[c-34,c-55],[c+18,c-64],[c+57,c-31],[c+64,c+18],[c+30,c+58],[c-25,c+62],[c-62,c+30]]}};state.course.areas.push(a);state.selection={type:'area',id:a.id};render(); }

  function deleteSelection() {
    const s=state.selection;if(!s)return;
    if(s.type==='node'&&state.course.route.nodes.length<=6){toast('A course needs at least six route nodes.',true);return;}
    if(s.type==='areaPoint'){const a=selectionEntity();if(a.shape.points.length<=3){toast('A polygon needs at least three points.',true);return;}remember();a.shape.points.splice(s.index,1);state.selection={type:'area',id:s.id};render();return;}
    remember();
    if(s.type==='node')state.course.route.nodes=state.course.route.nodes.filter(x=>x.id!==s.id);
    if(s.type==='area')state.course.areas=state.course.areas.filter(x=>x.id!==s.id);
    if(s.type==='placement')state.course.placements=state.course.placements.filter(x=>x.id!==s.id);
    state.selection=null;render();
  }

  function syncForm() {
    const c=state.course;$('titleInput').value=c.title;$('subtitleInput').value=c.subtitle||'';$('sizeInput').value=c.world.width;$('widthInput').value=c.route.defaultWidth;$('themeInput').value=c.theme.preset;
    $('itemsInput').value=(c.gameplay.items||[]).join(', ');$('boostsInput').value=(c.gameplay.boosts||[]).join(', ');$('iceInput').value=(c.gameplay.ice||[]).join(', ');
    syncSelectionForm();
  }
  function syncSelectionForm() {
    const e=selectionEntity(),s=state.selection;$('selectionEmpty').hidden=!!e;$('selectionFields').hidden=!e;if(!e)return;
    $('selectionType').textContent=(s.type==='areaPoint'?'POLYGON VERTEX':s.type.toUpperCase());let x,y;if(s.type==='area'){const c=areaCenter(e);x=c.x;y=c.y;}else if(s.type==='areaPoint'){const p=e.shape.points[s.index];x=p[0];y=p[1];}else{x=e.x;y=e.y;}
    $('selX').value=Math.round(x);$('selY').value=Math.round(y);$('scaleLabel').hidden=s.type!=='placement';$('radiusXLabel').hidden=$('radiusYLabel').hidden=!(s.type==='area'&&e.shape.type==='ellipse');
    if(s.type==='placement')$('selScale').value=e.scale||1;if(s.type==='area'&&e.shape.type==='ellipse'){$('selRx').value=Math.round(e.shape.rx);$('selRy').value=Math.round(e.shape.ry);}
  }
  function bindText(id,fn,event){$(id).addEventListener(event||'change',()=>{remember();fn($(id).value);render();});}
  function parseFractions(v){return v.split(',').map(x=>Number(x.trim())).filter(Number.isFinite).map(x=>C.clamp(x,0,.999));}

  function validateCourse(showToast) {
    const report=C.validate(state.course),box=$('issues'),badge=$('validationBadge');box.textContent='';
    badge.className='badge '+(report.errors?'bad':report.warnings?'warn':'ok');badge.textContent=report.errors?`${report.errors} errors`:report.warnings?`${report.warnings} warnings`:'Certified';
    if(!report.issues.length){const p=document.createElement('p');p.className='empty';p.textContent='No structural or geometry issues found.';box.appendChild(p);}else for(const issue of report.issues){const b=document.createElement('button');b.className='issue '+issue.severity;b.textContent=(issue.severity==='error'?'Error: ':'Warning: ')+issue.message;b.addEventListener('click',()=>{if(issue.entityId){const type=issue.entityId.startsWith('node')?'node':issue.entityId.startsWith('placement')?'placement':'area';state.selection={type,id:issue.entityId};render();}});box.appendChild(b);}
    if(showToast)toast(report.valid?(report.warnings?'Validation passed with warnings.':'Course certified.'):'Fix validation errors before submission.',!report.valid);
    return report;
  }

  function exportCourse() {
    const report=validateCourse(false);if(!report.valid){toast('Export blocked: fix validation errors.',true);return;}
    const pkg=C.createPackage(state.course),blob=new Blob([JSON.stringify(pkg,null,2)],{type:'application/json'}),a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=(state.course.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'course')+'.tkcourse';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);toast('Certified course exported.');
  }
  async function submitCourse() {
    const report=validateCourse(false);if(!report.valid){toast('Submission blocked: fix validation errors.',true);return;}
    try{
      const pkg=await storeInGameCatalogue();
      try{new BroadcastChannel('turbo-kart-courses').postMessage({type:'course-submitted',courseId:pkg.courseId});}catch(e){}
      $('submitSummary').textContent=`${pkg.title} revision ${pkg.revision} passed validation and was added to the main game's local course catalogue. You can also export it as a portable file.`;$('submitDialog').showModal();toast('Course submitted to the local game catalogue.');
    }catch(e){toast('Submission failed: '+e.message,true);}
  }

  async function storeInGameCatalogue() {
    const pkg=C.createPackage(state.course),list=typeof CourseStore!=='undefined'?await CourseStore.listPackages():JSON.parse(localStorage.getItem(C.STORAGE_KEY)||'[]'),i=list.findIndex(x=>x.courseId===pkg.courseId);
    if(i>=0){pkg.revision=(list[i].revision||1)+1;pkg.course.revision=pkg.revision;list[i]=pkg;}else list.push(pkg);
    if(typeof CourseStore!=='undefined')await CourseStore.putPackage(pkg);else localStorage.setItem(C.STORAGE_KEY,JSON.stringify(list));
    return pkg;
  }

  async function testDrive() {
    const report=validateCourse(false);if(!report.valid){toast('Test drive blocked: fix validation errors.',true);return;}
    try { const pkg=await storeInGameCatalogue(); location.href='../index.html?testCourse='+encodeURIComponent(pkg.courseId); }
    catch(e){toast('Could not prepare the test drive: '+e.message,true);}
  }

  function importAsset(file) {
    if(!file)return;if(!/^image\/(png|webp)$/.test(file.type)){toast('Only PNG and WebP assets are supported.',true);return;}if(file.size>C.LIMITS.maxAssetBytes){toast('Image exceeds the 4 MB asset limit.',true);return;}
    const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{if(img.width>2048||img.height>2048){toast('Image dimensions must not exceed 2048 × 2048.',true);return;}remember();const id=C.uid('asset'),asset={id,label:file.name.replace(/\.[^.]+$/,''),kind:'custom',category:'Custom',dataUrl:reader.result,bytes:file.size,pixelSize:{width:img.width,height:img.height},worldSize:{width:24,height:32},anchor:{x:.5,y:1}};state.course.assets.push(asset);state.selectedAsset=id;state.customImages[id]=img;setTool('scenery');renderAssets();render();toast('Asset imported. Click the map to place it.');};img.onerror=()=>toast('The image could not be decoded.',true);img.src=reader.result;};reader.readAsDataURL(file);
  }

  function openPackage(file) {
    if(!file)return;const r=new FileReader();r.onload=()=>{try{const pkg=C.safeParse(r.result);if(state.dirty&&!confirm('Replace the current unsaved course?'))return;setCourse(C.clone(pkg.course),true);saveDraft(true);toast('Course opened.');}catch(e){toast('Course could not be opened: '+e.message,true);}};r.readAsText(file);
  }

  function wire() {
    for(const [key,t] of Object.entries(C.THEMES)){const o=document.createElement('option');o.value=key;o.textContent=t.label;$('themeInput').appendChild(o);}
    document.querySelectorAll('[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
    document.querySelectorAll('[data-piece]').forEach(b=>b.addEventListener('click',()=>insertPiece(b.dataset.piece)));
    $('addPlazaBtn').addEventListener('click',addPlaza);$('addIslandBtn').addEventListener('click',()=>addArea('offroad',false));$('addPolygonIslandBtn').addEventListener('click',()=>addPolygonIsland(false));$('addMergedIslandBtn').addEventListener('click',()=>addPolygonIsland(true));$('addWaterBtn').addEventListener('click',()=>addArea('water',false));
    $('assetSearch').addEventListener('input',renderAssets);$('importAssetBtn').addEventListener('click',()=>$('assetFile').click());$('assetFile').addEventListener('change',e=>{importAsset(e.target.files[0]);e.target.value='';});
    $('newBtn').addEventListener('click',()=>{if(state.dirty&&!confirm('Discard the current unsaved changes?'))return;setCourse(C.newCourse(),true);scheduleAutosave();});
    $('openBtn').addEventListener('click',()=>$('openFile').click());$('openFile').addEventListener('change',e=>{openPackage(e.target.files[0]);e.target.value='';});
    $('saveBtn').addEventListener('click',()=>saveDraft(false));$('undoBtn').addEventListener('click',undo);$('redoBtn').addEventListener('click',redo);$('validateBtn').addEventListener('click',()=>validateCourse(true));$('testBtn').addEventListener('click',testDrive);$('exportBtn').addEventListener('click',exportCourse);$('submitBtn').addEventListener('click',submitCourse);
    $('openGameBtn').addEventListener('click',()=>{location.href='../index.html';});$('deleteBtn').addEventListener('click',deleteSelection);
    $('fitBtn').addEventListener('click',()=>{state.zoom=1;state.panX=state.panY=0;render();});$('zoomIn').addEventListener('click',()=>{state.zoom=C.clamp(state.zoom*1.2,.45,4);render();});$('zoomOut').addEventListener('click',()=>{state.zoom=C.clamp(state.zoom/1.2,.45,4);render();});
    $('surfaceToggle').addEventListener('change',render);$('gridToggle').addEventListener('change',render);
    bindText('titleInput',v=>state.course.title=v,'input');bindText('subtitleInput',v=>state.course.subtitle=v,'input');bindText('widthInput',v=>state.course.route.defaultWidth=Number(v));bindText('themeInput',v=>state.course.theme.preset=v);
    $('sizeInput').addEventListener('change',()=>{const old=state.course.world.width,n=Number($('sizeInput').value),r=n/old;remember();state.course.world.width=state.course.world.height=n;state.course.route.nodes.forEach(p=>{p.x*=r;p.y*=r;});state.course.areas.forEach(a=>{if(a.shape.type==='ellipse'){a.shape.x*=r;a.shape.y*=r;a.shape.rx*=r;a.shape.ry*=r;}else a.shape.points.forEach(p=>{p[0]*=r;p[1]*=r;});});state.course.placements.forEach(p=>{p.x*=r;p.y*=r;});render();});
    bindText('itemsInput',v=>state.course.gameplay.items=parseFractions(v));bindText('boostsInput',v=>state.course.gameplay.boosts=parseFractions(v));bindText('iceInput',v=>state.course.gameplay.ice=parseFractions(v));
    const updateSelected=(field,value)=>{const e=selectionEntity();if(!e)return;remember();if(state.selection.type==='areaPoint'){e.shape.points[state.selection.index][field==='x'?0:1]=value;}else if(state.selection.type==='area'){const c=areaCenter(e),dx=field==='x'?value-c.x:0,dy=field==='y'?value-c.y:0;if(e.shape.type==='ellipse'){e.shape.x+=dx;e.shape.y+=dy;}else e.shape.points.forEach(p=>{p[0]+=dx;p[1]+=dy;});}else e[field]=value;render();};
    $('selX').addEventListener('change',()=>updateSelected('x',Number($('selX').value)));$('selY').addEventListener('change',()=>updateSelected('y',Number($('selY').value)));$('selScale').addEventListener('change',()=>updateSelected('scale',Number($('selScale').value)));
    $('selRx').addEventListener('change',()=>{const e=selectionEntity();if(e&&e.shape){remember();e.shape.rx=Number($('selRx').value);render();}});$('selRy').addEventListener('change',()=>{const e=selectionEntity();if(e&&e.shape){remember();e.shape.ry=Number($('selRy').value);render();}});
    window.addEventListener('resize',resizeCanvas);window.addEventListener('beforeunload',()=>{if(state.dirty)saveDraft(true);});
    window.addEventListener('keydown',e=>{const mod=e.ctrlKey||e.metaKey;if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}else if(mod&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}else if((e.key==='Delete'||e.key==='Backspace')&&document.activeElement===canvas){e.preventDefault();deleteSelection();}else if(e.key==='Escape'){state.selection=null;setTool('select');render();}});
  }

  wire();
  const draft=readDraft();setCourse(draft&&C.validate(draft).valid?draft:C.newCourse(),true);setTool('select');
  if (typeof CourseStore !== 'undefined') CourseStore.getDraft().then(stored => {
    if (!stored || state.dirty || !C.validate(stored).valid) return;
    const currentDate = Date.parse((state.course.editor && state.course.editor.updatedAt) || 0);
    const storedDate = Date.parse((stored.editor && stored.editor.updatedAt) || 0);
    if (storedDate > currentDate) setCourse(stored, true);
  }).catch(() => {});
  requestAnimationFrame(resizeCanvas);
})();
