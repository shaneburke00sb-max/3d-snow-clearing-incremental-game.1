// Movement input: WASD / arrow keys, mouse hold-to-walk, and a floating touch joystick.
// Produces SNOW.input.move = {x, y}: screen-space direction (x right, y up), length 0..1.
(function () {
  const W = SNOW.world;
  const canvas = W.renderer.domElement;
  const input = { move: { x: 0, y: 0 } };

  // ---------- keyboard ----------
  const keys = new Set();
  const MAP = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  window.addEventListener('keydown', e => {
    if (MAP[e.code]) { keys.add(MAP[e.code]); e.preventDefault(); }
  });
  window.addEventListener('keyup', e => { if (MAP[e.code]) keys.delete(MAP[e.code]); });
  window.addEventListener('blur', () => keys.clear());

  // ---------- mouse: hold to walk toward the cursor ----------
  let mouseDown = false, mouseX = 0, mouseY = 0;
  // ---------- touch: floating joystick ----------
  const joy = document.getElementById('joystick');
  const knob = document.getElementById('joy-knob');
  const JR = 55; // px radius
  let touchId = null, jx = 0, jy = 0, tx = 0, ty = 0;

  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      mouseDown = true; mouseX = e.clientX; mouseY = e.clientY;
    } else {
      if (touchId !== null) return;
      touchId = e.pointerId; jx = tx = e.clientX; jy = ty = e.clientY;
      joy.style.left = jx + 'px'; joy.style.top = jy + 'px';
      joy.classList.add('on');
      knob.style.transform = 'translate(-50%, -50%)';
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { mouseX = e.clientX; mouseY = e.clientY; return; }
    if (e.pointerId !== touchId) return;
    tx = e.clientX; ty = e.clientY;
    let dx = tx - jx, dy = ty - jy;
    const d = Math.hypot(dx, dy);
    if (d > JR) { dx = dx / d * JR; dy = dy / d * JR; }
    knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
  });
  function end(e) {
    if (e.pointerType === 'mouse') { mouseDown = false; return; }
    if (e.pointerId !== touchId) return;
    touchId = null;
    joy.classList.remove('on');
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const scr = { x: 0, y: 0 };
  input.update = function () {
    let x = 0, y = 0;
    if (keys.has('u')) y += 1;
    if (keys.has('d')) y -= 1;
    if (keys.has('l')) x -= 1;
    if (keys.has('r')) x += 1;
    if (x || y) { const l = Math.hypot(x, y); x /= l; y /= l; }
    else if (touchId !== null) {
      const dx = tx - jx, dy = ty - jy, d = Math.hypot(dx, dy);
      if (d > 6) { const m = Math.min(1, d / JR); x = dx / d * m; y = -dy / d * m; }
    } else if (mouseDown) {
      W.worldToScreen(SNOW.player.pos, scr);
      const dx = mouseX - scr.x, dy = mouseY - (scr.y - 20), d = Math.hypot(dx, dy);
      if (d > 12) { const m = Math.min(1, d / 90); x = dx / d * m; y = -dy / d * m; }
    }
    input.move.x = x; input.move.y = y;
  };
  input.clear = () => { keys.clear(); mouseDown = false; touchId = null; joy.classList.remove('on'); };

  SNOW.input = input;
})();
