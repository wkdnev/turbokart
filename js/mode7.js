'use strict';

// ---------------------------------------------------------------------------
// MODE7: ground-plane renderer (SNES-style rotation/scaling), with two paths:
//   'gl' — WebGL fragment shader, per-pixel perspective, mipmapped (preferred)
//   '2d' — software scanline renderer via 2D canvas drawImage (fallback, so
//          the game always runs even without WebGL)
// Resolution-independent: widescreen, high-DPI.
// The 2D canvas draws sky -> this ground -> billboards -> HUD.
// ---------------------------------------------------------------------------
const MODE7 = {
  W: 960, H: 540,               // device pixels, updated by setSize()
  HORIZON: 216, FOCAL: 252,     // derived from H (same ratios as the original)
  CAMH: 30,                     // camera height in WORLD units (constant)
  HORIZON_RATIO: 96 / 240,
  FOCAL_RATIO: 112 / 240,
  mode: 'none',                 // 'gl' | '2d'
  error: '',
  gl: null, canvas: null, prog: null, tex: null, ok: false,
  u: {}, mapSize: 1024, mapCanvas: null,

  setSize(w, h) {
    this.W = w; this.H = h;
    this.HORIZON = Math.round(h * this.HORIZON_RATIO);
    this.FOCAL = h * this.FOCAL_RATIO;
    // only the GL canvas is device-sized; the software canvas is a fixed
    // 640x360 internal buffer and must NOT be resized after creation
    if (this.canvas && this.mode === 'gl') { this.canvas.width = w; this.canvas.height = h; }
  },

  init(forceNoGL) {
    // NB: a canvas that has had a 2D context can never hand out a WebGL one,
    // so create this canvas bare — do NOT use U.canvas() here.
    const c = document.createElement('canvas');
    c.width = this.W; c.height = this.H;
    this.canvas = c;
    if (!forceNoGL && this.initGL(c)) {
      this.mode = 'gl';
    } else {
      if (forceNoGL) this.error = 'forced by ?nogl=1';
      console.warn('[MODE7] WebGL unavailable (' + (this.error || 'unknown') + ') — using software 2D renderer');
      this.init2D();
      this.mode = '2d';
    }
    this.ok = true;
  },

  // ---- WebGL path -------------------------------------------------------------
  initGL(c) {
    const attrs = { preserveDrawingBuffer: true, alpha: true, antialias: false };
    let gl = null;
    const attempts = [
      ['webgl', attrs], ['webgl', {}], ['webgl2', attrs], ['experimental-webgl', {}]
    ];
    for (const [name, a] of attempts) {
      try { gl = c.getContext(name, a); } catch (e) { /* keep trying */ }
      if (gl) break;
    }
    if (!gl) { this.error = 'no WebGL context'; return false; }
    this.gl = gl;

    const vs = `
      attribute vec2 a_pos;
      varying vec2 v_pix;
      uniform mediump vec2 u_res;
      void main() {
        v_pix = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5) * u_res;
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }`;
    const fs = `
      precision mediump float;
      varying vec2 v_pix;
      uniform sampler2D u_map;
      uniform vec2 u_cam;
      uniform vec2 u_dir;
      uniform mediump vec2 u_res;
      uniform float u_camH, u_focal, u_horizon, u_mapSize;
      uniform vec3 u_fog, u_void;
      void main() {
        if (v_pix.y < u_horizon) { gl_FragColor = vec4(0.0); return; }
        float dy = v_pix.y - u_horizon;
        float z = u_camH * u_focal / dy;
        float xc = (v_pix.x - u_res.x * 0.5) * z / u_focal;
        vec2 right = vec2(-u_dir.y, u_dir.x);
        vec2 w = u_cam + u_dir * z + right * xc;
        vec2 uv = w / u_mapSize;
        vec4 c;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
          c = vec4(u_void, 1.0);
        } else {
          c = texture2D(u_map, uv);
        }
        float f = smoothstep(200.0, 540.0, z);
        c.rgb = mix(c.rgb, u_fog, f * 0.85);
        gl_FragColor = vec4(c.rgb, 1.0);
      }`;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        this.error = 'shader compile: ' + gl.getShaderInfoLog(s);
        console.error('[MODE7] ' + this.error);
        return null;
      }
      return s;
    };
    const v = compile(gl.VERTEX_SHADER, vs), f = compile(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return false;
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      this.error = 'shader link: ' + gl.getProgramInfoLog(p);
      console.error('[MODE7] ' + this.error);
      return false;
    }
    this.prog = p;
    gl.useProgram(p);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    ['u_map','u_cam','u_dir','u_res','u_camH','u_focal','u_horizon','u_mapSize','u_fog','u_void']
      .forEach(n => { this.u[n] = gl.getUniformLocation(p, n); });

    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.clearColor(0, 0, 0, 0);
    return true;
  },

  setMap(mapCanvas, size) {
    this.mapCanvas = mapCanvas;
    this.mapSize = size;
    if (this.mode !== 'gl') return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    // The shader samples uv = world/mapSize with y DOWN (canvas convention),
    // so uv.y=0 must mean canvas TOP row — do NOT flip (probe-verified).
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mapCanvas);
    // Smooth magnification near the camera. Standard courses are power-of-two
    // and use mipmaps; the 3072px long-course texture is NPOT, so WebGL 1 must
    // use ordinary linear minification to keep the texture complete.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const isPOT = n => n > 0 && (n & (n - 1)) === 0;
    if (isPOT(mapCanvas.width) && isPOT(mapCanvas.height)) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
  },

  render(cam, theme) {
    if (this.mode === 'gl') this.renderGL(cam, theme);
    else if (this.mode === '2d') this.render2D(cam, theme);
  },

  renderGL(cam, theme) {
    const gl = this.gl;
    gl.viewport(0, 0, this.W, this.H);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(this.u.u_map, 0);
    gl.uniform2f(this.u.u_cam, cam.x, cam.y);
    gl.uniform2f(this.u.u_dir, Math.cos(cam.angle), Math.sin(cam.angle));
    gl.uniform2f(this.u.u_res, this.W, this.H);
    gl.uniform1f(this.u.u_camH, this.CAMH);
    gl.uniform1f(this.u.u_focal, cam.focal || this.FOCAL);
    gl.uniform1f(this.u.u_horizon, this.HORIZON + (cam.horizonOff || 0));
    gl.uniform1f(this.u.u_mapSize, this.mapSize || 1024);
    gl.uniform3fv(this.u.u_fog, theme.fog);
    gl.uniform3fv(this.u.u_void, theme.voidC);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  },

  // ---- software 2D path ---------------------------------------------------------
  // The map is drawn once per frame into a big rotated "top-down" view, then
  // each ground scanline stretches the matching strip of that view. Rendered
  // at a fixed 640x360 and upscaled by the caller (ratios keep sprites aligned).
  init2D() {
    this.FW = 640; this.FH = 360;
    this.RW = 2200; this.RH = 1152;
    this.ANCHOR_X = 1100; this.ANCHOR_Y = 1120;
    this.SCALE2 = 2;               // view px per world px
    this.ZMAX = (this.RH - 32) / this.SCALE2; // ≈ fog end
    const [rc, rg] = U.canvas(this.RW, this.RH);
    this.rotCanvas = rc; this.rotCtx = rg;
    // output canvas replaces the GL one as MODE7.canvas
    const [oc, og] = U.canvas(this.FW, this.FH);
    this.canvas = oc; this.outCtx = og;
  },

  render2D(cam, theme) {
    const rg = this.rotCtx, og = this.outCtx;
    const FW = this.FW, FH = this.FH, S = this.SCALE2;
    const rs = FH / this.H;                 // device px -> internal px
    const F2 = (cam.focal || this.FOCAL) * rs;
    const hh = FH * this.HORIZON_RATIO + (cam.horizonOff || 0) * rs;
    const voidCss = 'rgb(' + theme.voidC.map(v => Math.round(v * 255)).join(',') + ')';
    const fogCss = 'rgb(' + theme.fog.map(v => Math.round(v * 255)).join(',') + ')';

    // rotated top-down view of the map, camera anchored near the bottom
    rg.setTransform(1, 0, 0, 1, 0, 0);
    rg.fillStyle = voidCss;
    rg.fillRect(0, 0, this.RW, this.RH);
    rg.translate(this.ANCHOR_X, this.ANCHOR_Y);
    rg.scale(S, S);
    rg.rotate(-cam.angle - Math.PI / 2);
    rg.translate(-cam.x, -cam.y);
    if (this.mapCanvas) rg.drawImage(this.mapCanvas, 0, 0, this.mapSize, this.mapSize);

    // strips
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.clearRect(0, 0, FW, FH);
    og.fillStyle = fogCss;
    og.fillRect(0, Math.max(0, Math.ceil(hh)), FW, FH);
    for (let sy = Math.ceil(hh); sy < FH; sy++) {
      const dy = sy - hh;
      if (dy <= 0.5) continue;
      const z = this.CAMH * F2 / dy;
      if (z > this.ZMAX) continue;
      const srcY = this.ANCHOR_Y - z * S;
      if (srcY < 0) continue;
      const srcW = FW * z * S / F2;
      const srcH = Math.max(1, (z * S) / (dy + 1));
      const fade = U.clamp((z - 200) / 340, 0, 1) * 0.85;
      og.globalAlpha = 1 - fade;
      og.drawImage(this.rotCanvas, this.ANCHOR_X - srcW / 2, srcY, srcW, srcH, 0, sy, FW, 1);
    }
    og.globalAlpha = 1;
  }
};
