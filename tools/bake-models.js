// Bakes Kenney GLB models (CC0, www.kenney.nl) into js/models.js: compact vertex-coloured geometry, no textures or loaders.
// Usage (needs Node and the pngjs package, and a folder of Kenney kits, e.g. a checkout of a Kenney asset mirror):
//   KENNEY_DIR=/path/to/kenney/3d node tools/bake-models.js tools/models/props.json js/models.js tools/models/characters.json
//  - colours come from the kit's colormap.png sampled at each vertex UV (or the material colour)
//  - up-facing surfaces get a snow cap; light wall colours get a tint mask so each instance can be recoloured
//  - 'box' models are normalised to the game's unit prop box (x/z -0.5..0.5, y 0..1), front facing +z
const fs = require('fs'), path = require('path'), { PNG } = require('pngjs');
const K = (process.env.KENNEY_DIR || '/home/user/shorepine/kenney/3d').replace(/\/?$/, '/');
const SNOW = [0.95, 0.97, 1.0];
const maps = {};
function colormap(kit) { return maps[kit] || (maps[kit] = PNG.sync.read(fs.readFileSync(K + kit + '/Textures/colormap.png'))); }
function readGLB(f) {
  const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + jl).toString());
  const bin = b.slice(20 + jl + 8); return { j, bin };
}
const NC = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function acc(g, i) {
  const a = g.j.accessors[i], bv = g.j.bufferViews[a.bufferView], T = NC[a.componentType], n = NS[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || T.BYTES_PER_ELEMENT * n;
  const out = new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
    const p = off + k * stride + c * T.BYTES_PER_ELEMENT;
    out[k * n + c] = T === Float32Array ? g.bin.readFloatLE(p) : T === Uint16Array ? g.bin.readUInt16LE(p) : T === Uint32Array ? g.bin.readUInt32LE(p) : T === Uint8Array ? g.bin.readUInt8(p) : T === Int16Array ? g.bin.readInt16LE(p) : g.bin.readInt8(p);
  }
  return out;
}
const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function trs(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const lum = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
function bake(spec) {
  const kit = spec.file.split('/')[0], g = readGLB(K + spec.file + '.glb'), img = colormap(kit);
  const P = [], C = [], M = [], I = [];
  function sample(u, v) {
    const x = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width))), y = Math.min(img.height - 1, Math.max(0, Math.floor(v * img.height)));
    const o = (y * img.width + x) * 4; return [img.data[o] / 255, img.data[o + 1] / 255, img.data[o + 2] / 255];
  }
  function walk(ni, parent) {
    const n = g.j.nodes[ni], m = mul(parent, trs(n));
    if (n.mesh != null) g.j.meshes[n.mesh].primitives.forEach(pr => {
      const pos = acc(g, pr.attributes.POSITION), nrm = pr.attributes.NORMAL != null ? acc(g, pr.attributes.NORMAL) : null;
      const uv = pr.attributes.TEXCOORD_0 != null ? acc(g, pr.attributes.TEXCOORD_0) : null;
      const mat = g.j.materials[pr.material] || {}, pbr = mat.pbrMetallicRoughness || {}, f = pbr.baseColorFactor || [1, 1, 1, 1];
      const base = P.length / 3, cnt = pos.length / 3;
      for (let k = 0; k < cnt; k++) {
        const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
        P.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        let ny = 0;
        if (nrm) { const a = nrm[k * 3], b = nrm[k * 3 + 1], c = nrm[k * 3 + 2]; const wx = m[0] * a + m[4] * b + m[8] * c, wy = m[1] * a + m[5] * b + m[9] * c, wz = m[2] * a + m[6] * b + m[10] * c; ny = wy / Math.hypot(wx, wy, wz); }
        let col = uv && pbr.baseColorTexture ? sample(uv[k * 2], uv[k * 2 + 1]) : [1, 1, 1];
        col = col.map((v, i) => v * f[i]);
        let mask = 0;
        if (spec.tint && ny < 0.5 && Math.min(...col) > spec.tint && lum(col) > spec.tint) mask = 1;
        if (spec.snow && ny > spec.snow) { col = SNOW; mask = 0; }
        C.push(col[0], col[1], col[2]); M.push(mask);
      }
      const idx = pr.indices != null ? acc(g, pr.indices) : Array.from({ length: cnt }, (_, i) => i);
      for (let k = 0; k < idx.length; k += 3) {
        let [a0, a1, a2] = [idx[k], idx[k + 1], idx[k + 2]];
        if (nrm) {   // keep every triangle wound to agree with its normals (some Kenney kits are double-sided)
          const v = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], p0 = v(a0), e1 = v(a1).map((x, i) => x - p0[i]), e2 = v(a2).map((x, i) => x - p0[i]);
          const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          let dot = 0; [a0, a1, a2].forEach(i => { dot += fn[0] * nrm[i * 3] + fn[1] * nrm[i * 3 + 1] + fn[2] * nrm[i * 3 + 2]; });
          if (dot < 0) { const t = a1; a1 = a2; a2 = t; }
        }
        I.push(base + a0, base + a1, base + a2);
      }
    });
    (n.children || []).forEach(c => walk(c, m));
  }
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  g.j.scenes[g.j.scene || 0].nodes.forEach(n => walk(n, I4));
  if (spec.rotY) for (let k = 0; k < P.length; k += 3) { const x = P[k], z = P[k + 2]; P[k] = z; P[k + 2] = -x; }   // +90°: model's +z front -> +x
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let k = 0; k < P.length; k++) { mn[k % 3] = Math.min(mn[k % 3], P[k]); mx[k % 3] = Math.max(mx[k % 3], P[k]); }
  const size = mx.map((v, i) => v - mn[i]);
  // normalise: 'box' -> unit box; 'm' -> metres with the given height
  const out = new Float32Array(P.length);
  for (let k = 0; k < P.length; k += 3) {
    if (spec.unit === 'box') { out[k] = (P[k] - mn[0]) / size[0] - 0.5; out[k + 1] = (P[k + 1] - mn[1]) / size[1]; out[k + 2] = (P[k + 2] - mn[2]) / size[2] - 0.5; }
    else { const s = spec.height / size[1]; out[k] = (P[k] - (mn[0] + mx[0]) / 2) * s; out[k + 1] = (P[k + 1] - mn[1]) * s; out[k + 2] = (P[k + 2] - (mn[2] + mx[2]) / 2) * s; }
  }
  const range = spec.unit === 'box' ? 1 : Math.max(...size) * spec.height / size[1];
  // quantise positions to uint16 over [-range/2..range/2] (box: [-0.5..0.5]) with y over [0..range]
  const q = new Uint16Array(out.length);
  for (let k = 0; k < out.length; k++) { const v = (k % 3 === 1) ? out[k] / range : out[k] / range + 0.5; q[k] = Math.round(Math.min(1, Math.max(0, v)) * 65535); }
  // colours as a small palette (Kenney colormaps are flat swatches): index per vertex; tint mask folded into the palette entry
  const pal = [], pmap = new Map(), ci = new Uint8Array(C.length / 3);
  for (let k = 0; k < ci.length; k++) {
    const e = [0, 1, 2].map(i => Math.round(Math.min(1, C[k * 3 + i]) * 255)).concat(M[k] ? 1 : 0), key = e.join(',');
    if (!pmap.has(key)) { if (pal.length >= 255) throw new Error('palette > 255 in ' + spec.key); pmap.set(key, pal.length); pal.push(e); }
    ci[k] = pmap.get(key);
  }
  const vc = out.length / 3, idx = vc > 65535 ? Uint32Array.from(I) : Uint16Array.from(I);
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  return { key: spec.key, d: size.map(v => +(v * (spec.unit === 'box' ? 1 : spec.height / size[1])).toFixed(3)), r: +range.toFixed(4), v: vc, t: I.length / 3, p: b64(q), pal: [].concat(...pal), c: b64(ci), i: b64(idx), w: vc > 65535 ? 32 : 16 };
}
const specs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const res = specs.map(bake);
let js = '// Kenney 3D models (CC0 1.0, www.kenney.nl), baked by tools/bake-models.js: vertex colours with snow caps.\n// Each: d = natural size, r = position range, v = vertex count, pal = [r,g,b,tintable]* palette, p/c/i = base64 positions (uint16 xyz), palette index per vertex (u8), triangle indices.\nSNOW.MODELS = {\n';
res.forEach(r => { js += JSON.stringify(r.key) + ':' + JSON.stringify({ d: r.d, r: r.r, v: r.v, w: r.w, pal: r.pal, p: r.p, c: r.c, i: r.i }) + ',\n'; });
js += '};\n';
fs.writeFileSync(process.argv[3], js);
res.forEach(r => console.log(r.key.padEnd(22), 'tris', r.t, 'verts', r.v, 'size', r.d.join('x')));
console.log('bytes', js.length);

// ---------- rigged characters: split into rigid parts by bone, posed like the 'idle' rest (arms 45° down) ----------
function bakeRig(spec) {
  const kit = spec.file.split('/')[0], g = readGLB(K + spec.file + '.glb'), img = colormap(kit);
  const sample = (u, v) => { const x = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width))), y = Math.min(img.height - 1, Math.max(0, Math.floor(v * img.height))); const o = (y * img.width + x) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
  const N = g.j.nodes, world = {};
  (function w(i, t) { const n = N[i], p = n.translation || [0, 0, 0], tt = [t[0] + p[0], t[1] + p[1], t[2] + p[2]]; world[i] = tt; (n.children || []).forEach(c => w(c, tt)); })(g.j.scenes[0].nodes[0], [0, 0, 0]);
  const NAME = { 'leg-left': 'legL', 'leg-right': 'legR', torso: 'torso', 'arm-left': 'armL', 'arm-right': 'armR', head: 'head', root: 'torso' };
  const ROT = { armL: -Math.PI / 4, armR: Math.PI / 4 };
  const parts = {};
  N.forEach((n, ni) => {
    if (n.mesh == null) return;
    const skin = g.j.skins[n.skin];
    g.j.meshes[n.mesh].primitives.forEach(pr => {
      const pos = acc(g, pr.attributes.POSITION), uv = acc(g, pr.attributes.TEXCOORD_0), jt = acc(g, pr.attributes.JOINTS_0), wt = acc(g, pr.attributes.WEIGHTS_0);
      const idx = acc(g, pr.indices), cnt = pos.length / 3, vjoint = new Array(cnt), nrm = acc(g, pr.attributes.NORMAL);
      // Kenney marks these double-sided and some triangles are wound backwards: turn each to agree with its normals
      for (let k = 0; k < idx.length; k += 3) {
        const [a0, a1, a2] = [idx[k], idx[k + 1], idx[k + 2]], v = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
        const p0 = v(a0), p1 = v(a1), p2 = v(a2), e1 = p1.map((x, i) => x - p0[i]), e2 = p2.map((x, i) => x - p0[i]);
        const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        let dot = 0; [a0, a1, a2].forEach(i => { dot += fn[0] * nrm[i * 3] + fn[1] * nrm[i * 3 + 1] + fn[2] * nrm[i * 3 + 2]; });
        if (dot < 0) { idx[k + 1] = a2; idx[k + 2] = a1; }
      }
      for (let k = 0; k < cnt; k++) {
        let best = 0; for (let c = 1; c < 4; c++) if (wt[k * 4 + c] > wt[k * 4 + best]) best = c;
        vjoint[k] = skin.joints[jt[k * 4 + best]];
      }
      const maps = {};
      // each triangle goes whole to the bone most of its corners belong to (no holes at the joints)
      for (let k = 0; k < idx.length; k += 3) {
        const js = [vjoint[idx[k]], vjoint[idx[k + 1]], vjoint[idx[k + 2]]];
        const jn = js[1] === js[2] ? js[1] : js[0], name = NAME[N[jn].name];
        const P = parts[name] || (parts[name] = { pv: world[jn], P: [], C: [], I: [] });
        const vm = maps[name] || (maps[name] = new Map());
        for (let c = 0; c < 3; c++) {
          const vi = idx[k + c];
          if (!vm.has(vi)) {
            let x = pos[vi * 3] - P.pv[0], y = pos[vi * 3 + 1] - P.pv[1], z = pos[vi * 3 + 2] - P.pv[2];
            if (ROT[name]) { const a = ROT[name], cx = x * Math.cos(a) - y * Math.sin(a), cy = x * Math.sin(a) + y * Math.cos(a); x = cx; y = cy; }
            vm.set(vi, P.P.length / 3); P.P.push(x, y, z); P.C.push(sample(uv[vi * 2], uv[vi * 2 + 1]));
          }
          P.I.push(vm.get(vi));
        }
      }
    });
  });
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  const out = {};
  Object.entries(parts).forEach(([name, P]) => {
    const r = Math.max(...P.P.map(Math.abs)) * 2 * 1.001;
    const q = Uint16Array.from(P.P.map(v => Math.round((v / r + 0.5) * 65535)));
    const pal = [], pm = new Map(), ci = Uint8Array.from(P.C.map(c => { const k = c.join(','); if (!pm.has(k)) { pm.set(k, pal.length / 4); pal.push(c[0], c[1], c[2], 0); } return pm.get(k); }));
    if (pal.length / 4 > 255) throw new Error('palette');
    out[name] = { pv: P.pv.map(v => +v.toFixed(4)), r: +r.toFixed(4), v: P.P.length / 3, w: 16, pal, p: b64(q), c: b64(ci), i: b64(Uint16Array.from(P.I)), t: P.I.length / 3 };
  });
  return out;
}
if (process.argv[4]) {
  const chars = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
  let js = fs.readFileSync(process.argv[3], 'utf8') + '// Kenney Mini Characters (CC0), split into rigid parts: pv = pivot (joint), positions centred on it.\nSNOW.CHARS = {\n';
  chars.forEach(c => { const r = bakeRig(c); js += JSON.stringify(c.key) + ':' + JSON.stringify(r) + ',\n'; console.log(c.key, Object.entries(r).map(([n, p]) => n + ':' + p.t).join(' ')); });
  js += '};\n';
  fs.writeFileSync(process.argv[3], js);
  console.log('bytes', js.length);
}
