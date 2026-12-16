// Your business: the Snow Day Co. depot across the street from your yard (a landmark; the Shop works anywhere).
(function () {
  let D = null;

  function signTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d');
    const draw = () => {
      g.fillStyle = '#ff5a4a'; g.fillRect(0, 0, 512, 96);
      g.fillStyle = '#fff'; g.font = '600 58px Fredoka, Arial Rounded MT Bold, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('❄ SNOW DAY CO. ❄', 256, 52);
    };
    draw();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    // redraw once the bundled font is ready
    if (document.fonts && document.fonts.load) document.fonts.load('600 58px Fredoka').then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
    return t;
  }

  function build() {
    const W = SNOW.world, b = D.bld, rbx = W.rbx, bx = W.bx, mtx = W.mtx;
    // modelled with its front at local -z, then turned round so the front faces the camera (+z)
    const w = b.w, d = b.d, h = 7, F = -d / 2;
    const SNOWC = 0xf3f7fd, WALL = 0x4a9cf0, TRIM = 0xffffff, DOOR = 0xffb43a, DARK = 0x2a3a52;
    const parts = [
      rbx(w, h, d, 0, 0, 0, WALL),
      rbx(w + 0.6, 0.5, d + 0.6, 0, h - 0.1, 0, TRIM),           // roof trim
      rbx(w + 0.4, 0.5, d + 0.4, 0, h + 0.35, 0, SNOWC),         // snow on the roof
      rbx(w + 0.3, 0.6, d + 0.3, 0, 0, 0, 0x3577c4),             // base band
      // sign board on the roof edge
      rbx(19, 3.6, 0.6, 0, h + 0.6, F + 0.6, TRIM),
      bx(0.3, 1.2, 0.3, -8, h + 0.3, F + 1.2, DARK), bx(0.3, 1.2, 0.3, 8, h + 0.3, F + 1.2, DARK),
      // roof vents
      rbx(2.2, 1.4, 2.2, -10, h + 0.5, 3, 0xd7dfea), rbx(2.4, 0.3, 2.4, -10, h + 1.9, 3, SNOWC),
      rbx(1.6, 1.0, 1.6, 6, h + 0.5, 4, 0xd7dfea)
    ];
    // three big garage doors with stripes, and lamps above them
    [-11, -4, 3].forEach(x => {
      parts.push(rbx(5.4, 5.2, 0.3, x, 0, F - 0.05, TRIM));
      parts.push(bx(4.8, 4.8, 0.2, x, 0, F - 0.15, DOOR));
      for (let k = 1; k < 5; k++) parts.push(bx(4.8, 0.12, 0.22, x, k * 0.96, F - 0.17, 0xe0902a));
      parts.push(rbx(0.9, 0.4, 0.7, x, 5.6, F - 0.4, DARK), bx(0.7, 0.08, 0.5, x, 5.55, F - 0.5, 0xfff1a8));
    });
    // office: glass door + windows, with an awning
    parts.push(rbx(3.2, 3.6, 0.3, 10.5, 0, F - 0.05, TRIM), bx(2.6, 3.2, 0.2, 10.5, 0, F - 0.15, 0x9fdcff));
    parts.push(bx(0.15, 3.2, 0.24, 10.5, 0, F - 0.17, TRIM));
    parts.push(bx(3.2, 2.2, 0.2, 10.5, 4.0, F - 0.15, 0x9fdcff), rbx(4.6, 0.35, 1.8, 10.5, 3.7, F - 0.9, 0xff5a4a));
    parts.push(rbx(4.8, 0.2, 2.0, 10.5, 4.05, F - 0.9, SNOWC));
    // flagpole + flag at the front corner of the lot, a few traffic cones and a stack of salt bags
    const L = D.lot, fx = -(L.x0 + 2 - b.x), fz = -(L.z0 + 2 - b.z);
    parts.push(bx(0.25, 10, 0.25, fx, 0, fz, 0xdfe6ee), bx(2.6, 1.6, 0.08, fx + 1.4, 8.2, fz, 0x4a9cf0), bx(0.5, 0.5, 0.1, fx + 1.4, 8.75, fz + 0.06, TRIM));
    [[-15, F - 2], [-14, F - 2.6], [15, F - 2.2]].forEach(([x, z]) => {
      parts.push({ geo: new THREE.ConeGeometry(0.35, 0.9, 6), m: mtx(x, 0.45, z, 1), c: 0xff7a2a });
      parts.push(bx(0.7, 0.1, 0.7, x, 0, z, 0xff7a2a));
    });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2 - (i > 1 ? 1 : 0); j++) parts.push(rbx(1.2, 0.5, 0.8, 14 + j * 1.25 - (i > 1 ? -0.6 : 0), i * 0.5, 5.5, i % 2 ? 0xe9e2d0 : 0xd8cfb8));

    const geo = W.merge(parts);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    // sign face (a texture, so it's a separate mesh)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), new THREE.MeshBasicMaterial({ map: signTexture() }));
    sign.position.set(0, h + 2.4, F + 0.28);
    sign.rotation.y = Math.PI;
    const grp = new THREE.Group();
    grp.add(mesh, sign);
    grp.position.set(b.x, 0, b.z);
    grp.rotation.y = Math.PI;
    W.scene.add(grp);
  }

  function init() {
    D = SNOW.terrain.DEPOT;
    build();
  }

  SNOW.depot = { init };
})();
