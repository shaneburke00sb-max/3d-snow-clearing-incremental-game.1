// The character you control: model, equipment models, movement, collision and snow clearing.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const state = SNOW.state;
  const { mat, box } = W;

  const root = new THREE.Group();     // positioned at the player, rotated to heading
  W.scene.add(root);

  // ---------- character ----------
  const person = new THREE.Group();
  root.add(person);
  // Chunky, toy-like proportions: big round head, rounded body, short legs
  const COAT = 0xff5a4e, PANTS = 0x3d5a9e, SKIN = 0xffd1a8, HAT = 0x3fa2ff, BOOT = 0x6b4430, SCARF = 0xffc93c, MITT = 0x3fd06a;
  const { roundBox } = W;
  function limb(w, h, d, color, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const m = new THREE.Mesh(roundBox(w, h, d, Math.min(w, d) * 0.45), mat(color));
    m.position.y = -h / 2;
    pivot.add(m);
    person.add(pivot);
    return pivot;
  }
  const legL = limb(0.24, 0.55, 0.26, PANTS, -0.15, 0.62, 0);
  const legR = limb(0.24, 0.55, 0.26, PANTS, 0.15, 0.62, 0);
  box(0.3, 0.2, 0.4, BOOT, 0, 0, 0.05, legL.children[0]).position.y = -0.22;
  box(0.3, 0.2, 0.4, BOOT, 0, 0, 0.05, legR.children[0]).position.y = -0.22;
  const torso = new THREE.Mesh(roundBox(0.7, 0.66, 0.5, 0.2), mat(COAT));
  torso.position.set(0, 0.86, 0); person.add(torso);
  box(0.16, 0.16, 0.04, 0xffffff, 0, 0.72, 0.25, person); // coat button strip
  const scarf = new THREE.Mesh(roundBox(0.74, 0.16, 0.56, 0.07), mat(SCARF));
  scarf.position.set(0, 1.22, 0); person.add(scarf);
  box(0.14, 0.34, 0.06, SCARF, 0.18, 0.92, 0.3, person).rotation.x = -0.15; // scarf tail
  const head = new THREE.Group(); head.position.set(0, 1.52, 0); person.add(head);
  head.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), mat(SKIN)));
  [-0.12, 0.12].forEach(x => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), mat(0x23344d));
    eye.position.set(x, 0.02, 0.32); eye.scale.set(1, 1.3, 0.6); head.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), mat(0xff9e9e));
    cheek.position.set(x * 1.6, -0.1, 0.28); cheek.scale.set(1, 0.7, 0.4); head.add(cheek);
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), mat(0xff8a6a));
  nose.position.set(0, -0.04, 0.36); head.add(nose);
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.385, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(HAT));
  beanie.position.y = 0.04; beanie.rotation.x = -0.12; head.add(beanie);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 6, 16), mat(0xffffff));
  brim.rotation.x = Math.PI / 2 - 0.12; brim.position.set(0, 0.06, 0.01); head.add(brim);
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), mat(0xffffff));
  pom.position.set(0, 0.48, -0.05); head.add(pom);
  const armL = limb(0.18, 0.5, 0.2, COAT, -0.42, 1.12, 0);
  const armR = limb(0.18, 0.5, 0.2, COAT, 0.42, 1.12, 0);
  [armL, armR].forEach(a => {
    const mitt = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), mat(MITT));
    mitt.position.y = -0.3; a.children[0].add(mitt);
  });
  legL.name = 'legL'; legR.name = 'legR'; armL.name = 'armL'; armR.name = 'armR';
  // A copy of the character for workers, with its own coat and hat colours (geometry is shared)
  // the player's own hat gets its own material so it can be recoloured (unlockable hats)
  const hatMat = mat(HAT).clone();
  person.traverse(o => { if (o.isMesh && o.material === mat(HAT)) o.material = hatMat; });
  function setHat(color) { hatMat.color.setHex(color); }
  const LIMBS = { legL: 1, legR: 1, armL: 1, armR: 1 };
  const personTemplate = person.clone();   // unmerged copy: crew get their own coat and hat colours from it
  // your character: body and scarf in one draw call (head wobbles, limbs swing, the hat can be recoloured)
  W.bakeStatic(person, o => LIMBS[o.name] || o === head);
  function makePerson(coat, hat) {
    const c = personTemplate.clone();
    c.traverse(o => {
      if (!o.isMesh) return;
      if (o.material === mat(COAT)) o.material = mat(coat);
      else if (o.material === mat(HAT) || o.material === hatMat) o.material = mat(hat);
    });
    c.position.set(0, 0, 0); c.scale.set(1, 1, 1); c.visible = true;
    // head, body and hat in one draw call; arms and legs swing, so they stay separate
    W.bakeStatic(c, o => LIMBS[o.name]);
    return c;
  }
  let lastDepth = 0;       // snow depth at the blade last frame (for Rocket Boots)
  let popT = 0;            // squash-and-stretch "pop" when you equip something new
  function pop() { popT = 0.6; }

  // ---------- equipment models (forward = +z) ----------
  // Each model can register moving parts in userData:
  //   spin: [{o, axis, rate, when}]  wheels ('move') and augers/drums/fans ('work')
  //   flash: [mesh]                 beacons that blink
  //   exhaust: [{x, y, z, shade}]   points (local) that puff smoke or steam
  function g() { const m = new THREE.Group(); m.userData = { spin: [], flash: [], exhaust: [] }; return m; }
  const models = {};
  const B = (grp, w, h, d, c, x, y, z) => box(w, h, d, c, x, y, z, grp);
  const basicCache = {};
  function lit(c) { return basicCache[c] || (basicCache[c] = new THREE.MeshBasicMaterial({ color: c })); }
  function L(grp, w, h, d, c, x, y, z) { // unlit (glowing) box: lights, lamps
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lit(c));
    m.position.set(x, y + h / 2, z); grp.add(m); return m;
  }
  function cyl(grp, r, len, c, x, y, z, axis, seg, r2) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2 == null ? r : r2, r, len, seg || 10), mat(c));
    if (axis === 'x') m.rotation.z = Math.PI / 2; else if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); grp.add(m); return m;
  }
  // Wheel with tyre, rim and a hub cross (so you can see it turn)
  function wheel(grp, x, z, r, w, rim) {
    const wg = new THREE.Group(); wg.position.set(x, r, z); grp.add(wg);
    cyl(wg, r, w, 0x1e1e1e, 0, 0, 0, 'x', 12);
    const side = x < 0 ? -1 : 1;
    cyl(wg, r * 0.6, w + 0.02, rim || 0xbdc3c7, 0, 0, 0, 'x', 10);
    B(wg, 0.04, r * 1.1, r * 0.18, 0x7f8c8d, side * (w / 2 + 0.015), -r * 0.55, 0);
    B(wg, 0.04, r * 0.18, r * 1.1, 0x7f8c8d, side * (w / 2 + 0.015), -r * 0.09, 0);
    grp.userData.spin.push({ o: wg, axis: 'x', rate: 1 / r, when: 'move' });
    return wg;
  }
  function wheels(grp, xs, zs, r, w, rim) { xs.forEach(x => zs.forEach(z => wheel(grp, x, z, r, w, rim))); }
  // Crawler track with tread blocks
  function track(grp, x, len, h, w, z) {
    B(grp, w, h, len, 0x2b2b2b, x, 0, z);
    const n = Math.floor(len / 0.9);
    for (let i = 0; i < n; i++) B(grp, w + 0.08, 0.12, 0.35, 0x3d3d3d, x, h, z - len / 2 + 0.45 + i * 0.9);
    [-1, 1].forEach(e => cyl(grp, h / 2, w + 0.1, 0x555555, x, h / 2, z + e * (len / 2 - h / 2), 'x', 12));
  }
  // Plough blade: curved face (3 angled strips), rubber edge, hazard stripes along the top
  function blade(grp, width, h, z, c, y0) {
    const b = new THREE.Group(); b.position.set(0, y0 || 0, z); grp.add(b);
    const seg = h / 3;
    [[0, -0.35], [seg, 0], [seg * 2, 0.35]].forEach(([yy, tilt], i) => {
      const s = B(b, width, seg + 0.02, 0.12, c, 0, yy, -i * 0.08); s.rotation.x = tilt;
    });
    B(b, width, 0.12, 0.2, 0x1a1a1a, 0, 0, 0.05);
    const n = Math.max(4, Math.round(width / 0.5));
    for (let i = 0; i < n; i++) B(b, width / n - 0.02, 0.1, 0.14, i % 2 ? 0x1c1c1c : 0xf1c40f, -width / 2 + (i + 0.5) * width / n, h - 0.05, -0.2);
    [-width * 0.3, width * 0.3].forEach(x => { const a = B(b, 0.16, 0.16, 1.4, 0x555555, x, h * 0.35, -0.8); a.rotation.x = 0.15; });
    return b;
  }
  // Truck-style cab: body, windscreen, side windows, roof snow, mirrors, headlights, grille
  function cab(grp, w, h, d, c, x, y, z) {
    B(grp, w, h, d, c, x, y, z);
    B(grp, w * 0.86, h * 0.42, 0.04, 0x9fd3f0, x, y + h * 0.45, z + d / 2 + 0.01);
    [-1, 1].forEach(sd => B(grp, 0.04, h * 0.38, d * 0.6, 0x9fd3f0, x + sd * (w / 2 + 0.01), y + h * 0.48, z + d * 0.08));
    B(grp, w + 0.06, 0.12, d + 0.06, 0xf3f7fd, x, y + h, z);
    [-1, 1].forEach(sd => { B(grp, 0.08, 0.5, 0.08, 0x222222, x + sd * (w / 2 + 0.2), y + h * 0.45, z + d / 2 - 0.2); B(grp, 0.06, 0.35, 0.22, 0x7f8c8d, x + sd * (w / 2 + 0.24), y + h * 0.6, z + d / 2 - 0.2); });
    return grp;
  }
  function lights(grp, w, y, z, size) {
    const s = size || 0.25;
    [-1, 1].forEach(sd => { B(grp, s * 1.3, s * 1.1, 0.06, 0x4a6a9a, sd * (w / 2 - s), y - s * 0.05, z); L(grp, s, s * 0.8, 0.06, 0xfff6d5, sd * (w / 2 - s), y, z + 0.03); });
  }
  function grille(grp, w, h, y, z) {
    B(grp, w, h, 0.05, 0x2c2c2c, 0, y, z);
    for (let i = 1; i < 5; i++) B(grp, w * 0.9, 0.03, 0.06, 0x8a8a8a, 0, y + h * i / 5, z + 0.01);
  }
  function beacon(grp, x, y, z, s) {
    s = s || 1;
    B(grp, 0.24 * s, 0.08 * s, 0.24 * s, 0x333333, x, y, z);
    const b = L(grp, 0.18 * s, 0.2 * s, 0.18 * s, 0xff8c1a, x, y + 0.08 * s, z);
    grp.userData.flash.push(b);
  }
  function stack(grp, x, y, z, h, r, shade) {
    cyl(grp, r, h, 0x6b6b6b, x, y + h / 2, z, 'y', 8);
    cyl(grp, r * 1.15, 0.12, 0x333333, x, y + h, z, 'y', 8);
    grp.userData.exhaust.push({ x, y: y + h + 0.1, z, shade: shade == null ? 0.42 : shade });
  }
  function ladder(grp, x, y, z, h) {
    [-0.2, 0.2].forEach(dz => B(grp, 0.05, h, 0.05, 0xbdc3c7, x, y, z + dz));
    for (let k = 0.3; k < h; k += 0.35) B(grp, 0.05, 0.04, 0.4, 0xbdc3c7, x, y + k, z);
  }
  function rail(grp, x0, x1, y, z, h) {
    B(grp, Math.abs(x1 - x0), 0.06, 0.06, 0xf1c40f, (x0 + x1) / 2, y + h, z);
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 0.01; x += 1) B(grp, 0.06, h, 0.06, 0xf1c40f, x, y, z);
  }
  // A rotating drum/auger along x with helical fins
  function drum(grp, r, len, c, x, y, z, fins) {
    const d = new THREE.Group(); d.position.set(x, y, z); grp.add(d);
    cyl(d, r * 0.35, len, 0x7f8c8d, 0, 0, 0, 'x', 10);
    const n = fins || Math.round(len * 3);
    for (let i = 0; i < n; i++) {
      const f = B(d, 0.08, r * 1.6, r * 0.5, c, -len / 2 + (i + 0.5) * len / n, -r * 0.8, 0);
      const holder = new THREE.Group(); d.add(holder); holder.add(f); holder.rotation.x = i * 0.9;
    }
    grp.userData.spin.push({ o: d, axis: 'x', rate: 9, when: 'work' });
    return d;
  }

  models.hands = g();

  models.shovel = (() => {
    const m = g();
    const shaft = B(m, 0.06, 0.06, 1.3, 0x9a6a3a, 0, 0.75, 0.55); shaft.rotation.x = 0.55;
    B(m, 0.28, 0.06, 0.06, 0x4a6a9a, 0, 1.05, 0.02); B(m, 0.06, 0.18, 0.06, 0x4a6a9a, -0.13, 0.9, 0.02); B(m, 0.06, 0.18, 0.06, 0x4a6a9a, 0.13, 0.9, 0.02);
    B(m, 0.8, 0.32, 0.05, 0xa7b1ba, 0, 0, 1.25); B(m, 0.8, 0.04, 0.38, 0xa7b1ba, 0, 0, 1.06);
    [-1, 1].forEach(sd => B(m, 0.04, 0.2, 0.36, 0x8e979f, sd * 0.4, 0, 1.06));
    B(m, 0.12, 0.2, 0.12, 0x8e979f, 0, 0.05, 0.86);
    return m;
  })();

  models.wide = (() => {
    const m = g();
    const shaft = B(m, 0.07, 0.07, 1.45, 0x9a6a3a, 0, 0.75, 0.5); shaft.rotation.x = 0.55;
    B(m, 0.5, 0.06, 0.06, 0x4a6a9a, 0, 1.05, -0.05);
    const b = blade(m, 1.6, 0.45, 1.32, 0x2e86c1);
    b.children.slice(-2).forEach(a => { a.visible = false; });
    [-0.5, 0.5].forEach(x => { const s = B(m, 0.04, 0.04, 0.5, 0x555555, x, 0.25, 1.05); s.rotation.y = -x * 0.6; });
    return m;
  })();

  models.blower = (() => {
    const m = g();
    B(m, 2.3, 0.62, 0.5, 0xd35400, 0, 0.05, 1.62);                    // auger housing
    B(m, 2.36, 0.1, 0.56, 0x4a6a9a, 0, 0.67, 1.62);
    drum(m, 0.26, 2.1, 0xbdc3c7, 0, 0.32, 1.82, 6);                    // spinning auger, visible at the front
    B(m, 1.4, 0.55, 0.9, 0xe67e22, 0, 0.2, 1.0);                        // body
    B(m, 0.8, 0.45, 0.6, 0x5677a8, 0, 0.75, 0.95);                      // engine
    cyl(m, 0.09, 0.1, 0xc0392b, 0.25, 1.25, 0.9, 'y', 8);              // fuel cap
    B(m, 0.5, 0.25, 0.3, 0x2c2c2c, -0.3, 0.75, 0.6);                    // muffler
    const ch = new THREE.Group(); ch.position.set(0.55, 0.6, 1.45); ch.rotation.z = -0.45; m.add(ch);
    B(ch, 0.3, 1.0, 0.3, 0xd35400, 0, 0, 0); const cap = B(ch, 0.36, 0.14, 0.45, 0x4a6a9a, 0, 1.0, 0.08); cap.rotation.x = 0.5;
    [-1, 1].forEach(sd => { const h = B(m, 0.06, 0.06, 1.0, 0x95a5a6, sd * 0.38, 0.75, 0.42); h.rotation.x = -0.65; });
    B(m, 0.86, 0.07, 0.07, 0x2c2c2c, 0, 1.08, -0.02);
    L(m, 0.22, 0.12, 0.05, 0xfff6d5, 0, 0.95, 1.26);
    wheels(m, [-0.82, 0.82], [0.85], 0.26, 0.22, 0xc0392b);
    m.userData.exhaust.push({ x: -0.3, y: 1.05, z: 0.6, shade: 0.55 });
    return m;
  })();

  models.rider = (() => {
    const m = g();
    B(m, 1.2, 0.55, 2.1, 0x27ae60, 0, 0.42, -0.2);                     // chassis
    const hood = B(m, 1.05, 0.5, 0.95, 0x2ecc71, 0, 0.95, 0.35); hood.rotation.x = 0.12;
    grille(m, 0.9, 0.4, 0.55, 0.88); lights(m, 1.0, 1.05, 0.84, 0.16);
    B(m, 0.65, 0.14, 0.6, 0x222222, 0, 0.97, -0.6); B(m, 0.65, 0.6, 0.12, 0x222222, 0, 1.05, -0.92); // seat
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 14), mat(0x222222));
    sw.position.set(0, 1.55, -0.05); sw.rotation.x = -1.0; m.add(sw); cyl(m, 0.03, 0.5, 0x555555, 0, 1.33, 0.05, 'y', 6).rotation.x = 0.55;
    [-0.6, 0.6].forEach(x => B(m, 0.08, 1.3, 0.08, 0x4a6a9a, x, 0.95, -1.0)); B(m, 1.28, 0.08, 0.08, 0x4a6a9a, 0, 2.2, -1.0); // roll bar
    beacon(m, 0, 2.28, -1.0, 1.1);
    wheel(m, -0.72, -0.85, 0.45, 0.34); wheel(m, 0.72, -0.85, 0.45, 0.34);
    wheel(m, -0.62, 0.6, 0.3, 0.24); wheel(m, 0.62, 0.6, 0.3, 0.24);
    [-0.65, 0.65].forEach(x => B(m, 0.5, 0.08, 0.6, 0x1e8449, x, 0.9, -0.85));       // mudguards
    stack(m, 0.35, 1.2, 0.55, 0.55, 0.05);
    blade(m, 3.5, 0.75, 1.65, 0xf1c40f);
    return m;
  })();

  models.truck = (() => {
    const m = g();
    B(m, 2.2, 0.5, 6.4, 0x2c2c2c, 0, 0.75, -1.4);                      // frame
    cab(m, 2.4, 1.6, 2.0, 0xe67e22, 0, 1.25, 0.55);
    B(m, 2.3, 0.9, 1.2, 0xd35400, 0, 1.0, 2.05);                        // hood
    grille(m, 1.6, 0.6, 1.1, 2.66); lights(m, 2.2, 1.3, 2.66, 0.22);
    L(m, 1.4, 0.1, 0.1, 0xfff6d5, 0, 2.9, 1.0);                         // roof light bar
    beacon(m, -0.85, 2.92, 0.4); beacon(m, 0.85, 2.92, 0.4);
    B(m, 2.4, 1.3, 3.6, 0x95a5a6, 0, 1.3, -2.45);                       // salt hopper
    const hop = B(m, 2.0, 0.5, 3.2, 0x7f8c8d, 0, 2.6, -2.45); hop.scale.set(1, 1, 1);
    B(m, 2.5, 0.12, 3.7, 0xf3f7fd, 0, 2.62, -2.45);
    const spin = new THREE.Group(); spin.position.set(0, 0.55, -4.4); m.add(spin);    // spinner disc at the back
    cyl(spin, 0.4, 0.06, 0x555555, 0, 0, 0, 'y', 12); B(spin, 0.8, 0.08, 0.06, 0x333333, 0, 0.02, 0); B(spin, 0.06, 0.08, 0.8, 0x333333, 0, 0.02, 0);
    m.userData.spin.push({ o: spin, axis: 'y', rate: 12, when: 'work' });
    [-1, 1].forEach(sd => B(m, 0.06, 0.2, 2.4, 0xf1c40f, sd * 1.21, 1.6, -2.4));  // reflective stripes
    stack(m, 1.05, 1.6, -0.6, 1.5, 0.09);
    wheels(m, [-1.1, 1.1], [-3.4, -2.2, 1.5], 0.55, 0.45);
    const b = blade(m, 5, 1.2, 0, 0xf1c40f); b.position.set(0, 0, 2.75); b.rotation.y = 0.15;
    return m;
  })();

  models.rotary = (() => {
    const m = g();
    B(m, 2.8, 0.6, 7.8, 0x2c2c2c, 0, 0.95, -1.6);
    cab(m, 3.0, 2.0, 2.4, 0xf39c12, 0, 1.55, 1.2);
    lights(m, 2.8, 1.9, 2.42, 0.26);
    B(m, 3.0, 1.8, 4.6, 0xe67e22, 0, 1.55, -3.0);                       // engine housing
    for (let i = 0; i < 5; i++) B(m, 3.04, 0.06, 0.3, 0x2c2c2c, 0, 2.0 + i * 0.22, -1.6);   // vents
    ladder(m, 1.52, 0.6, -0.4, 2.6);
    beacon(m, -1.1, 3.67, 0.6); beacon(m, 1.1, 3.67, 0.6);
    stack(m, -1.1, 3.3, -4.2, 1.5, 0.14); stack(m, 1.1, 3.3, -4.2, 1.5, 0.14);
    wheels(m, [-1.4, 1.4], [-4.4, -2.8, 0.9], 0.78, 0.55);
    B(m, 7, 2.3, 1.4, 0xd35400, 0, 0.05, 3.3);                          // drum housing
    B(m, 7.1, 0.15, 1.6, 0x4a6a9a, 0, 2.35, 3.3);
    drum(m, 0.95, 6.6, 0xbdc3c7, 0, 1.05, 4.05, 14);                    // the big spinning drum
    [-3.45, 3.45].forEach(x => B(m, 0.12, 2.2, 1.6, 0xd35400, x, 0.05, 3.9));
    const ch = new THREE.Group(); ch.position.set(0.6, 2.2, 3.0); m.add(ch);
    const tube = B(ch, 0.8, 3.0, 0.8, 0x4a6a9a, 0, 0, 0); tube.rotation.z = -0.5;
    m.userData.chute = ch;
    return m;
  })();

  models.jet = (() => {
    const m = g();
    B(m, 3.4, 0.7, 9.4, 0x2c2c2c, 0, 1.0, -1.6);
    cab(m, 3.4, 2.1, 2.4, 0x16a085, 0, 1.7, 2.3);
    lights(m, 3.2, 2.1, 3.52, 0.28); grille(m, 2.0, 0.7, 1.75, 3.51);
    beacon(m, 0, 3.92, 1.8, 1.2);
    // jet engine on a turret
    B(m, 1.6, 1.2, 2.2, 0x5d6d7e, 0, 1.7, -1.8);
    const eng = new THREE.Group(); eng.position.set(0, 4.2, -1.8); eng.rotation.x = 0.12; m.add(eng);
    cyl(eng, 1.35, 4.6, 0xd0d6db, 0, 0, 0, 'z', 16, 1.1);
    cyl(eng, 1.42, 0.35, 0x95a5a6, 0, 0, 2.2, 'z', 16);
    cyl(eng, 0.75, 1.2, 0x5677a8, 0, 0, -2.8, 'z', 12, 0.95);            // exhaust cone
    const fan = new THREE.Group(); fan.position.set(0, 0, 2.3); eng.add(fan);
    cyl(fan, 0.3, 0.2, 0x4a6a9a, 0, 0, 0.05, 'z', 10);
    for (let i = 0; i < 8; i++) { const h = new THREE.Group(); h.rotation.z = i * Math.PI / 4; fan.add(h); const bl = B(h, 0.14, 1.15, 0.05, 0x3d4b58, 0, 0.12, 0); bl.rotation.y = 0.5; }
    m.userData.spin.push({ o: fan, axis: 'z', rate: 25, when: 'work' });
    [-1, 1].forEach(sd => B(m, 0.1, 0.3, 4, 0xf1c40f, sd * 1.71, 1.25, -2.5));
    wheels(m, [-1.6, 1.6], [-5, -3.2, 1.9], 0.82, 0.6);
    B(m, 10, 0.4, 0.5, 0x555555, 0, 0, 3.8); B(m, 10, 0.08, 0.5, 0xf1c40f, 0, 0.4, 3.8);
    m.userData.exhaust.push({ x: 0, y: 4.0, z: -4.9, shade: 0.75 });
    return m;
  })();

  models.melter = (() => {
    const m = g();
    track(m, -4.4, 15, 1.7, 1.6, -3); track(m, 4.4, 15, 1.7, 1.6, -3);
    B(m, 7.4, 2.6, 13, 0x8e44ad, 0, 1.7, -3);
    for (let z = -9; z <= 3; z += 2) B(m, 7.5, 0.08, 0.08, 0x6c3483, 0, 3.0, z);
    [-2.6, 2.6].forEach(x => {                                         // melt tanks with bands
      cyl(m, 1.8, 9, 0xc0392b, x, 6.1, -4.5, 'z', 14);
      [-7.5, -4.5, -1.5].forEach(z => cyl(m, 1.86, 0.25, 0x7b241c, x, 6.1, z, 'z', 14));
      B(m, 1.6, 0.1, 8.6, 0xf3f7fd, x, 7.88, -4.5);                    // snow on top of the tank
    });
    cab(m, 4.6, 2.6, 3.4, 0xecf0f1, 0, 4.3, 2.2);
    lights(m, 4.4, 5.2, 3.92, 0.35);
    rail(m, -3.6, 3.6, 4.3, -9.4, 0.9); ladder(m, 3.75, 0.2, 0.5, 4.1);
    beacon(m, -1.8, 7.0, 1.6, 1.3); beacon(m, 1.8, 7.0, 1.6, 1.3);
    stack(m, -2.6, 7.9, -8.6, 2.2, 0.35, 0.92); stack(m, 2.6, 7.9, -8.6, 2.2, 0.35, 0.92);   // steam vents
    stack(m, 0, 4.3, -7, 3.2, 0.3, 0.92);
    B(m, 14, 2.4, 2.4, 0x4a6a9a, 0, 0, 5.0);                          // intake scoop
    B(m, 14.2, 0.3, 2.6, 0xe67e22, 0, 2.4, 5.0);
    drum(m, 0.9, 13.4, 0xbdc3c7, 0, 1.0, 6.1, 20);
    [-7, 7].forEach(x => B(m, 0.2, 2.6, 2.4, 0x4a6a9a, x, 0, 5.4));
    return m;
  })();

  models.titan = (() => {
    const m = g();
    track(m, -7, 22, 3.4, 3.4, -4); track(m, 7, 22, 3.4, 3.4, -4);
    B(m, 10.6, 5.6, 18, 0xf1c40f, 0, 3.6, -4);
    for (let z = -12; z <= 4; z += 4) B(m, 10.7, 4.6, 0.15, 0xd4ac0d, 0, 4.0, z);           // panel seams
    [-1, 1].forEach(sd => { for (let i = 0; i < 6; i++) B(m, 0.12, 0.35, 2.2, i % 2 ? 0x1c1c1c : 0xf1c40f, sd * 5.33, 8.2, -11 + i * 2.6); });
    B(m, 8, 1.2, 9, 0x7f8c8d, 0, 9.2, -6);
    cab(m, 7, 4.2, 6, 0x4a6a9a, 0, 9.2, 0);
    lights(m, 6.6, 11.5, 3.02, 0.5);
    L(m, 5, 0.3, 0.3, 0xfff6d5, 0, 13.6, 1.5);                          // floodlight bar
    rail(m, -5, 5, 9.2, -10.4, 1.2); ladder(m, 5.4, 3.6, -1, 5.6);
    beacon(m, -3.2, 13.5, -1.5, 2); beacon(m, 3.2, 13.5, -1.5, 2); beacon(m, 0, 10.4, -10, 2);
    stack(m, -3, 10.4, -9, 5, 0.7); stack(m, 3, 10.4, -9, 5, 0.7);
    for (let k = -2; k <= 2; k++) {                                     // five spinning cutter drums
      const z = 8.6 - Math.abs(k) * 0.8;
      B(m, 0.5, 4.4, 3.6, 0x555555, k * 4 - 1.9, 0, z - 1);
      drum(m, 1.6, 3.6, 0x95a5a6, k * 4, 1.8, z, 9);
    }
    B(m, 20.4, 0.8, 1.4, 0xe67e22, 0, 4.4, 7.0);
    B(m, 20.4, 0.25, 1.4, 0x1c1c1c, 0, 5.2, 7.0);
    return m;
  })();

  // ---- the massive flamethrower truck: six axles, twin fuel tanks, a turret nozzle and a jet of fire ----
  models.flame = (() => {
    const m = g();
    B(m, 4.4, 1.0, 17, 0x2c2c2c, 0, 1.4, -2.5);                        // chassis
    wheels(m, [-2.3, 2.3], [-9.5, -7.4, -5.3, 0.5, 2.6, 4.4], 1.25, 0.9, 0xff5a4e);
    cab(m, 4.6, 3.0, 3.2, 0xc0392b, 0, 2.4, 4.6);
    B(m, 4.6, 1.4, 1.6, 0xa93226, 0, 2.4, 6.6);                         // nose
    grille(m, 3.0, 1.0, 2.6, 7.42); lights(m, 4.2, 3.2, 7.42, 0.4);
    L(m, 3.4, 0.2, 0.2, 0xfff6d5, 0, 5.55, 5.4);                        // roof light bar
    beacon(m, -1.8, 5.5, 3.4, 1.6); beacon(m, 1.8, 5.5, 3.4, 1.6);
    [-1.2, 1.2].forEach(x => {                                          // fuel tanks with hazard bands
      cyl(m, 1.15, 9.5, 0xe8e8e8, x, 3.6, -5.5, 'z', 16);
      for (let i = 0; i < 5; i++) cyl(m, 1.2, 0.35, i % 2 ? 0x1c1c1c : 0xffc93c, x, 3.6, -9.5 + i * 2, 'z', 16);
      cyl(m, 0.5, 0.3, 0x555555, x, 3.6, -10.4, 'z', 10);
    });
    B(m, 3.6, 0.6, 2.4, 0x555555, 0, 4.7, -1.2);                        // turret base
    const tur = new THREE.Group(); tur.position.set(0, 5.6, -1.2); m.add(tur);
    B(tur, 2.4, 1.6, 2.6, 0x7b241c, 0, 0, 0);
    cyl(tur, 0.55, 7.5, 0x4a4a4a, 0, 0.8, 4.6, 'z', 12, 0.45);          // barrel
    for (let i = 0; i < 4; i++) cyl(tur, 0.68, 0.22, 0x2c2c2c, 0, 0.8, 1.8 + i * 1.6, 'z', 12);
    cyl(tur, 0.75, 0.6, 0x1c1c1c, 0, 0.8, 8.5, 'z', 12, 0.6);           // nozzle
    const pilot = L(tur, 0.35, 0.35, 0.35, 0x6fc3ff, 0, 0.62, 8.95);    // blue pilot light
    tur.rotation.x = 0.16;                                              // aimed a little down at the snow
    // the jet of fire: two glowing cones from the nozzle out over the snow (shown while working)
    const fire = new THREE.Group(); fire.position.set(0, 0.8, 8.9); tur.add(fire);
    const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const outer = new THREE.Mesh(new THREE.ConeGeometry(7, 24, 18, 1, true), fm(0xff5a1a, 0.42));
    outer.rotation.x = -Math.PI / 2; outer.position.z = 12; fire.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(3.2, 20, 14, 1, true), fm(0xffe27a, 0.55));
    inner.rotation.x = -Math.PI / 2; inner.position.z = 10; fire.add(inner);
    fire.visible = false;
    m.userData.fire = fire; m.userData.pilot = pilot;
    stack(m, -1.9, 5.4, 2.6, 1.6, 0.25); stack(m, 1.9, 5.4, 2.6, 1.6, 0.25);
    [-1, 1].forEach(sd => B(m, 0.1, 0.4, 7, 0xffc93c, sd * 2.22, 1.6, -5));
    return m;
  })();

  // ---- in-between machines ----
  models.sled = (() => {                                                // walk-behind push plow on skids
    const m = g();
    [-1, 1].forEach(sd => { const h = B(m, 0.06, 0.06, 1.2, 0x9a6a3a, sd * 0.35, 0.72, 0.55); h.rotation.x = 0.6; });
    B(m, 0.86, 0.07, 0.07, 0x2c2c2c, 0, 1.08, 0.06);
    blade(m, 2.6, 0.62, 1.3, 0xff6b9e);
    [-1.1, 1.1].forEach(x => B(m, 0.1, 0.08, 1.0, 0x7f8c8d, x, 0.0, 0.85));
    B(m, 2.0, 0.08, 0.08, 0x7f8c8d, 0, 0.3, 0.95);
    return m;
  })();
  models.atv = (() => {                                                 // quad bike with a front blade
    const m = g();
    B(m, 1.1, 0.4, 1.9, 0x2e86c1, 0, 0.55, -0.1);
    B(m, 1.2, 0.18, 0.7, 0x1b4f72, 0, 0.95, 0.55); B(m, 1.2, 0.18, 0.6, 0x1b4f72, 0, 0.95, -0.75);   // racks
    B(m, 0.5, 0.2, 0.8, 0x222222, 0, 1.0, -0.25);                       // seat
    B(m, 0.9, 0.06, 0.06, 0x222222, 0, 1.35, 0.45); cyl(m, 0.04, 0.5, 0x555555, 0, 1.15, 0.45, 'y', 6);
    L(m, 0.18, 0.12, 0.05, 0xfff6d5, -0.3, 0.8, 0.86); L(m, 0.18, 0.12, 0.05, 0xfff6d5, 0.3, 0.8, 0.86);
    wheels(m, [-0.65, 0.65], [-0.7, 0.55], 0.36, 0.32, 0xf1c40f);
    blade(m, 3.4, 0.6, 1.55, 0xf39c12);
    stack(m, 0.3, 0.7, -0.95, 0.3, 0.05);
    return m;
  })();
  models.pickup = (() => {                                              // pickup truck with a plow
    const m = g();
    B(m, 2.0, 0.45, 5.2, 0x2c2c2c, 0, 0.6, -0.4);
    cab(m, 2.1, 1.3, 1.9, 0x3fd06a, 0, 1.05, 0.2);
    B(m, 2.1, 0.8, 1.4, 0x2fae55, 0, 1.0, 1.8); grille(m, 1.4, 0.5, 1.05, 2.51); lights(m, 1.9, 1.35, 2.51, 0.2);
    B(m, 2.1, 0.7, 2.4, 0x2fae55, 0, 1.0, -2.1);                        // bed
    B(m, 1.8, 0.1, 2.2, 0x1e1e1e, 0, 1.62, -2.1);
    B(m, 1.7, 0.5, 1.0, 0x95a5a6, 0, 1.65, -2.3);                       // salt bags
    beacon(m, 0, 2.43, 0.2, 1.1);
    wheels(m, [-0.95, 0.95], [-2.0, 1.4], 0.48, 0.38);
    const b = blade(m, 4.6, 0.9, 0, 0xf1c40f); b.position.set(0, 0, 2.75); b.rotation.y = -0.12;
    m.userData.exhaust.push({ x: 0.8, y: 0.5, z: -3.1, shade: 0.5 });
    return m;
  })();
  models.loader = (() => {                                              // wheel loader with a big bucket
    const m = g();
    B(m, 2.6, 1.3, 3.0, 0xf1c40f, 0, 1.0, -1.8);                        // engine body
    for (let i = 0; i < 4; i++) B(m, 2.64, 0.06, 0.3, 0x2c2c2c, 0, 1.6 + i * 0.18, -2.6);
    B(m, 2.2, 1.0, 1.6, 0xf1c40f, 0, 1.0, 0.6);
    cab(m, 2.0, 1.9, 1.8, 0xf4d03f, 0, 2.0, -0.4);
    beacon(m, 0, 4.02, -0.4, 1.2);
    stack(m, 0.8, 2.3, -2.8, 1.0, 0.12);
    wheels(m, [-1.35, 1.35], [-2.2, 1.1], 0.9, 0.6);
    [-0.85, 0.85].forEach(x => { const a = B(m, 0.25, 0.3, 2.6, 0x2c2c2c, x, 1.4, 2.4); a.rotation.x = 0.35; });
    const bk = new THREE.Group(); bk.position.set(0, 0, 3.7); m.add(bk);
    B(bk, 6.2, 0.15, 1.4, 0x7f8c8d, 0, 0, 0);                           // bucket floor
    B(bk, 6.2, 1.5, 0.15, 0xd4ac0d, 0, 0, -0.65);                       // back
    [-3.05, 3.05].forEach(x => B(bk, 0.12, 1.3, 1.4, 0xd4ac0d, x, 0, 0));
    for (let i = 0; i < 9; i++) B(bk, 0.18, 0.12, 0.3, 0x555555, -2.8 + i * 0.7, 0, 0.8);   // teeth
    return m;
  })();
  models.snowcat = (() => {                                             // tracked groomer: front blade, rear tiller
    const m = g();
    track(m, -1.9, 6.2, 1.1, 1.3, -0.6); track(m, 1.9, 6.2, 1.1, 1.3, -0.6);
    B(m, 3.0, 1.1, 5.4, 0xe74c3c, 0, 1.1, -0.6);
    cab(m, 2.8, 1.8, 2.4, 0xff6b5e, 0, 2.2, 0.9);
    lights(m, 2.6, 2.75, 2.11, 0.24); L(m, 2.2, 0.15, 0.15, 0xfff6d5, 0, 4.15, 1.4);
    beacon(m, -1.0, 4.1, 0.2); beacon(m, 1.0, 4.1, 0.2);
    stack(m, 1.1, 2.2, -2.2, 1.2, 0.12);
    const b = blade(m, 8.5, 1.4, 0, 0x4fc3ff); b.position.set(0, 0, 3.4);
    B(m, 4.4, 0.8, 1.2, 0x2c2c2c, 0, 0.3, -4.3);                        // tiller housing
    drum(m, 0.4, 4.2, 0xbdc3c7, 0, 0.45, -4.9, 10);
    B(m, 4.6, 0.06, 1.0, 0xf3f7fd, 0, 0.02, -5.6);                      // groomed "corduroy" flap
    return m;
  })();
  // One draw call for each machine's fixed parts; wheels, drums, fans, beacons, the chute and fire stay separate
  Object.keys(models).forEach(k => {
    const ud = models[k].userData, moving = new Set();
    (ud.spin || []).forEach(s => moving.add(s.o));
    (ud.flash || []).forEach(o => moving.add(o));
    ['chute', 'fire', 'pilot'].forEach(n => { if (ud[n]) moving.add(ud[n]); });
    W.bakeStatic(models[k], o => moving.has(o));
  });
  Object.keys(models).forEach(k => { models[k].visible = false; root.add(models[k]); });
  // Solid parts cast shadows (glowing/transparent parts don't)
  root.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = true; });

  // Body radius (collision + where the footprint starts) per tool
  const BODY = { hands: 0.35, shovel: 0.35, wide: 0.35, sled: 0.4, blower: 0.4, atv: 1.0, rider: 1.1, pickup: 1.3, truck: 1.4, loader: 1.6, rotary: 1.8, snowcat: 2.0, jet: 2.2, melter: 3.0, titan: 4.0, flame: 4.0 };
  // Distance from the player to the centre of the clearing footprint (matches where each model's blade is)
  const BLADE = { hands: 0.45, shovel: 1.1, wide: 1.2, sled: 1.35, blower: 1.6, atv: 1.9, rider: 1.8, pickup: 2.9, truck: 3.0, loader: 4.2, rotary: 4.3, snowcat: 4.6, jet: 4.8, melter: 7.0, titan: 10, flame: 20 };

  // ---------- state ----------
  const pos = new THREE.Vector3();
  let heading = Math.PI, speed = 0, walkPhase = 0, zoneIdx = -1, puffT = 0;
  const tmp = { x: 0, z: 0 };

  function tool() { return SNOW.tool(); }

  function equipVisuals() {
    const t = tool();
    Object.keys(models).forEach(k => { models[k].visible = k === t.id; });
    const inside = t.kind === 'vehicle';
    person.visible = !inside;
    person.position.set(0, t.kind === 'ride' ? 0.75 : 0, t.kind === 'ride' ? -0.55 : 0);
    // Width upgrades make machines a little wider (walking tools stay as they are)
    const wm = SNOW.toolStats().width / t.width;
    models[t.id].scale.x = t.kind === 'walk' ? 1 : 1 + (wm - 1) * 0.5;
    W.setView(t.view);
  }

  function init() {
    pos.set(state.x, 0, state.z);
    heading = state.heading;
    equipVisuals();
    W.setView(tool().view, true);
  }

  function onPuff(x, y, z) {
    const t = tool();
    if (t.flame) {                                                       // burst of steam and embers
      W.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.2, -1, 0.82);
      if (Math.random() < 0.5) W.spawnColor(x, y + 0.3, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, -2, 1, 0.45 + Math.random() * 0.4, 0.1);
    } else if (t.id === 'jet' || t.id === 'melter') {
      W.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.2, -1, 0.82); // steam
    } else if (t.id === 'blower' || t.id === 'rotary' || t.id === 'titan') {
      // thrown out to the right of the machine
      const rx = Math.cos(heading), rz = -Math.sin(heading);
      const sp = t.id === 'blower' ? 5 : 10;
      W.spawn(x, y + 0.5, z, rx * sp + (Math.random() - 0.5) * 2, 6 + Math.random() * 5, rz * sp + (Math.random() - 0.5) * 2, 0.9, 16, 1);
    } else {
      W.spawn(x, y + 0.1, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, 18, 1);
    }
  }

  // ---------- per-frame update ----------
  let workLoad = 0;
  function update(dt, t, input) {
    const tl = tool();
    const mag = Math.min(1, Math.hypot(input.x, input.y));
    let dirX = 0, dirZ = 0;
    if (mag > 0.08) {
      dirX = W.screenRight.x * input.x + W.screenUp.x * input.y;
      dirZ = W.screenRight.z * input.x + W.screenUp.z * input.y;
      const l = Math.hypot(dirX, dirZ); dirX /= l; dirZ /= l;
      // turn toward the input direction (vehicles turn slower)
      const want = Math.atan2(dirX, dirZ);
      let d = want - heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const turn = (tl.kind === 'vehicle' ? 3.2 : 12) * dt;
      heading += Math.max(-turn, Math.min(turn, d));
    }
    const hx = Math.sin(heading), hz = Math.cos(heading);

    // Clear snow in front while trying to move
    const body = BODY[tl.id];
    let slow = 1;
    if (mag > 0.08) {
      const st = SNOW.toolStats();
      // Rocket Boots: you move 2.5× faster and ignore deep-snow slow-down, so the blade digs harder to match;
      // otherwise each patch would get less time under the blade and be left half-cleared
      const boost = SNOW.gadgets.noSlow() ? SNOW.gadgets.speedMult() * (1 + lastDepth / tl.push) : 1;
      const mm = SNOW.finance.machineMult();
      const power = st.power * dt * boost * mm * (SNOW.facilities.has('saltbarn') ? 1.1 : 1) * (1 + 0.08 * SNOW.research.level('blades'));
      let earned;
      const fd = BLADE[tl.id];
      earned = SNOW.snow.clearFootprint('rect', pos.x + hx * fd, pos.z + hz * fd, hx, hz, st.width, tl.length, power, onPuff);
      if (earned > 0) { SNOW.earn(earned, pos.x + hx * Math.min(fd, body * 2), pos.z + hz * Math.min(fd, body * 2)); SNOW.audio.clearing(tl.flame ? 'flame' : tl.kind, earned, SNOW.snow.stats.avgDepth); }
      SNOW.polish.onClear(tl, pos.x, pos.z, hx, hz, st.width, fd, SNOW.snow.stats.avgDepth, earned);
      workLoad = earned > 0 ? 1 : 0.4;
      SNOW.finance.onDrive(dt, earned > 0);
      lastDepth = SNOW.snow.stats.avgDepth;
      slow = SNOW.gadgets.noSlow() ? 1 : 1 / (1 + lastDepth / tl.push);
    }
    // facing alignment: vehicles must turn before they drive off
    const align = mag > 0.08 ? Math.max(0, hx * dirX + hz * dirZ) : 0;
    const target = SNOW.toolStats().speed * SNOW.gadgets.speedMult() * SNOW.legacy.speedMult() * SNOW.finance.machineMult() * mag * slow * (tl.kind === 'vehicle' ? align : Math.max(0.3, align));
    speed += (target - speed) * Math.min(1, dt * 8);
    if (mag <= 0.08) workLoad = 0;
    SNOW.audio.engine(tl.flame ? 'flame' : tl.kind, Math.min(1, speed / Math.max(0.1, SNOW.toolStats().speed)) * 0.6 + workLoad * 0.4);
    if (speed > 0.01) {
      pos.x += hx * speed * dt;
      pos.z += hz * speed * dt;
      const ox = pos.x - hx * speed * dt, oz = pos.z - hz * speed * dt, br = Math.min(body, 3);
      SNOW.terrain.resolve(pos.x, pos.z, br, tmp);
      // districts without a contract: slide along the barrier, never through it
      const P = SNOW.permits;
      if (P.blocked(tmp.x, tmp.z, br)) {
        if (!P.blocked(tmp.x, oz, br)) tmp.z = oz;
        else if (!P.blocked(ox, tmp.z, br)) tmp.x = ox;
        else { tmp.x = ox; tmp.z = oz; }
        P.bump(tmp.x, tmp.z, br);
      }
      pos.x = tmp.x; pos.z = tmp.z;
    }

    // Stand on whatever snow is under you (mostly bare ground on your own paths)
    const gy = tl.kind === 'vehicle' ? 0 : Math.max(0, SNOW.snow.heightAt(pos.x, pos.z) - 0.25);
    pos.y += (gy - pos.y) * Math.min(1, dt * 10);
    root.position.copy(pos);
    root.rotation.y = heading;

    // Animation
    walkPhase += speed * dt * 5;
    const sw = Math.sin(walkPhase) * Math.min(1, speed * 0.8);
    if (tl.kind === 'ride') { legL.rotation.x = legR.rotation.x = -1.3; }
    else { legL.rotation.x = sw * 0.7; legR.rotation.x = -sw * 0.7; }
    const holding = tl.kind !== 'vehicle' && tl.id !== 'hands';
    if (holding || tl.kind === 'ride') { armL.rotation.x = armR.rotation.x = -1.0 + Math.sin(walkPhase * 2) * 0.05; }
    else if (tl.id === 'hands' && mag > 0.08) { armL.rotation.x = -1.3 + Math.sin(t * 12) * 0.4; armR.rotation.x = -1.3 - Math.sin(t * 12) * 0.4; }
    else { armL.rotation.x = -sw * 0.6; armR.rotation.x = sw * 0.6; }
    // Squash and stretch: a little bounce in every step, a springy pop when equipping
    const bounce = tl.kind === 'walk' ? Math.abs(Math.sin(walkPhase)) * Math.min(1, speed * 0.6) : 0;
    let sq = 1 + bounce * 0.07 - (mag > 0.08 && speed < 0.3 ? 0.04 * Math.abs(Math.sin(t * 10)) : 0);
    person.position.y = (tl.kind === 'ride' ? 0.75 : 0) + bounce * 0.1;
    head.rotation.z = Math.sin(walkPhase) * 0.08 * Math.min(1, speed);
    let rs = 1;
    if (popT > 0) {
      popT = Math.max(0, popT - dt);
      const k = popT / 0.6;
      rs = 1 + Math.sin((1 - k) * Math.PI * 3) * 0.18 * k;
    }
    person.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    root.scale.set(rs, 2 - rs, rs);
    const mdl = models[tl.id];
    if (tl.kind === 'vehicle' || tl.kind === 'ride') {
      // engine rumble while working, a little squash over bumps
      mdl.position.y = mag > 0.08 ? Math.abs(Math.sin(t * 22)) * 0.06 : Math.sin(t * 40) * 0.008;
      mdl.scale.y = 1 + (mag > 0.08 ? Math.sin(t * 22) * 0.015 : 0);
    }
    if (tl.flame) {
      // the fire jet flickers while you drive; the pilot light glows when idle
      const fire = mdl.userData.fire, on = mag > 0.08;
      fire.visible = on;
      if (on) {
        const f = 0.9 + Math.sin(t * 31) * 0.06 + Math.random() * 0.06;
        fire.scale.set(f, f, 0.95 + Math.sin(t * 23) * 0.05);
        const wm = SNOW.toolStats().width / tl.width, d0 = BLADE.flame - tl.length / 2;
        for (let k = 0; k < 4; k++) {
          const d = d0 + Math.random() * tl.length, sx = (Math.random() - 0.5) * tl.width * wm * (d - d0 + 4) / (tl.length + 4);
          const fx = pos.x + hx * d + Math.cos(heading) * sx, fz = pos.z + hz * d - Math.sin(heading) * sx;
          W.spawnColor(fx, 0.6 + Math.random() * 1.5, fz, hx * 4, 2 + Math.random() * 3, hz * 4, 0.7, -3, 1, 0.35 + Math.random() * 0.5, 0.05);
        }
      }
      mdl.userData.pilot.visible = !on;
    }
    // Moving parts: wheels turn with speed, augers/drums/fans spin while working, beacons blink
    const ud = mdl.userData, working = mag > 0.08;
    for (let i = 0; i < ud.spin.length; i++) {
      const sp = ud.spin[i];
      const rate = sp.when === 'move' ? speed * sp.rate : (working ? sp.rate : sp.rate * 0.15);
      sp.o.rotation[sp.axis] += rate * dt;
    }
    for (let i = 0; i < ud.flash.length; i++) ud.flash[i].visible = Math.sin(t * 9 + i * Math.PI) > -0.3;
    if (ud.chute) ud.chute.rotation.y = Math.sin(t * 0.7) * 0.35;
    // Exhaust smoke / steam (more when working)
    puffT -= dt;
    if (ud.exhaust.length && puffT <= 0) {
      puffT = working ? 0.06 : 0.22;
      const ch = Math.cos(heading), sh = Math.sin(heading);
      for (let i = 0; i < ud.exhaust.length; i++) {
        const e = ud.exhaust[i];
        const wx = pos.x + e.x * ch + e.z * sh, wz = pos.z - e.x * sh + e.z * ch;
        W.spawn(wx, pos.y + e.y + mdl.position.y, wz, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, 1.4, -0.4, e.shade);
      }
    }

    // Persist position
    state.x = pos.x; state.z = pos.z; state.heading = heading;

    // Zone change
    const zi = SNOW.terrain.zoneAt(pos.x, pos.z);
    if (zi !== zoneIdx) { if (zoneIdx !== -1) SNOW.ui.zoneBanner(zi); zoneIdx = zi; }
  }

  // Copy of an equipment model for a worker, merged into a single mesh (one draw call; its parts don't move)
  const mergedCache = {};
  const workerMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  function cloneModel(id) {
    if (!mergedCache[id]) {
      const m = models[id];
      const sx = m.scale.x; m.scale.x = 1;
      m.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(m.matrixWorld).invert();
      const parts = [];
      m.traverse(o => {
        if (!o.isMesh || o.material.transparent) return;
        parts.push({ geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), c: o.material.vertexColors ? null : o.material.color.getHex() });
      });
      m.scale.x = sx;
      mergedCache[id] = W.merge(parts);
    }
    return new THREE.Mesh(mergedCache[id], workerMat);
  }
  SNOW.player = { init, update, equipVisuals, pop, setHat, pos, makePerson, cloneModel, BODY, BLADE, get zone() { return zoneIdx; }, get heading() { return heading; } };
})();
