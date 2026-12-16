// Unified pointer input (mouse, touch, pen) via Pointer Events.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const canvas = W.renderer.domElement;

  const input = {
    active: false,      // primary pointer is pressed on the yard
    hover: false,       // pointer is over the canvas (mouse) or touching
    pos: new THREE.Vector3(),
    pointerId: null
  };
  const last = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let lastCell = -1;

  function locate(e) {
    return W.screenToWorld(e.clientX, e.clientY, tmp) !== null;
  }

  // Stroke tools: hit every new cell the pointer passes over, even on fast drags.
  function strokeTo(to) {
    const tool = SNOW.tool();
    if (tool.mode !== 'stroke') return;
    const dx = to.x - last.x, dz = to.z - last.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (C.cellSize * 0.5)));
    for (let s = 1; s <= steps; s++) {
      const x = last.x + dx * s / steps, z = last.z + dz * s / steps;
      const cell = SNOW.tools.cellAt(x, z);
      if (cell !== lastCell) {
        lastCell = cell;
        if (cell >= 0) SNOW.tools.applyBrush(x, z, tool.power);
      }
    }
    last.copy(to);
  }

  canvas.addEventListener('pointerdown', e => {
    if (input.active) return; // ignore extra fingers
    if (!locate(e)) return;
    e.preventDefault();
    input.active = true;
    input.hover = true;
    input.pointerId = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    input.pos.copy(tmp);
    last.copy(tmp);
    lastCell = -1;
    strokeTo(tmp);
  });

  canvas.addEventListener('pointermove', e => {
    if (input.active && e.pointerId !== input.pointerId) return;
    if (!locate(e)) return;
    input.pos.copy(tmp);
    if (e.pointerType === 'mouse') input.hover = true;
    if (input.active) strokeTo(tmp);
  });

  function end(e) {
    if (e.pointerId !== input.pointerId) return;
    input.active = false;
    input.pointerId = null;
    if (e.pointerType !== 'mouse') input.hover = false;
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !input.active) input.hover = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Continuous tools (blower) clear every frame while held.
  input.update = function (dt) {
    const tool = SNOW.tool();
    if (input.active && tool.mode === 'continuous') {
      SNOW.tools.applyBrush(input.pos.x, input.pos.z, tool.power * dt);
    }
  };

  SNOW.input = input;
})();
