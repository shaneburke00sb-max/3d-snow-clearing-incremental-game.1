// Game feel: screen shake, slow motion, a camera "punch" zoom, MEGA CLEAR pop-ups,
// a district-finished celebration and a big first drive for every new machine.
(function () {
  const W = SNOW.world, state = SNOW.state;
  let shakeT = 0, shakeAmp = 0, slowT = 0, punchT = 0, punchAmt = 0;

  function shake(amp) { amp *= SNOW.settings.motion(); if (amp <= 0) return; shakeAmp = Math.max(shakeAmp * (shakeT > 0 ? 1 : 0), amp); shakeT = 0.45; }
  function slowmo(sec) { slowT = Math.max(slowT, sec); }
  function punch(amt) { punchAmt = amt * SNOW.settings.motion(); punchT = 1; }
  // a quick full-screen flash of light (gold, white, green) for big moments
  const flashEl = document.createElement('div'); flashEl.id = 'flash'; document.body.appendChild(flashEl);
  function flash(color) { if (SNOW.settings.get('motion') === 'off') return; flashEl.style.setProperty('--fc', color || '#fff6d6'); SNOW.replay(flashEl, 'go'); }
  // a big moment: flash, a beat of slow motion, camera punch and confetti
  function moment(color, n) {
    const p = SNOW.player.pos;
    flash(color); slowmo(0.6); punch(0.28); shake(0.3);
    confetti(p.x, 3, p.z, n || 60);
  }
  // time multiplier for the game loop
  function timeScale() { return slowT > 0 ? 0.3 : 1; }

  // MEGA CLEAR: a burst of earnings well above your usual rate
  const win = new Float32Array(10); let wi = 0, acc = 0, accT = 0, avg = 0, megaCd = 0;
  function onEarn(a) { acc += a; }

  function confetti(x, y, z, n) {
    const cols = [[1, 0.36, 0.36], [1, 0.82, 0.24], [0.31, 0.66, 1], [0.25, 0.82, 0.42], [0.7, 0.45, 1]];
    for (let i = 0; i < n; i++) {
      const c = cols[i % cols.length], a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7;
      W.spawnColor(x + (Math.random() - 0.5) * 3, y, z + (Math.random() - 0.5) * 3, Math.cos(a) * sp, 6 + Math.random() * 8, Math.sin(a) * sp, 2, 11, c[0], c[1], c[2]);
    }
  }
  function districtCleared(name) {
    const p = SNOW.player.pos;
    slowmo(1.4); shake(0.7); punch(0.35); flash('#ffe27a');
    confetti(p.x, 3, p.z, 90);
    SNOW.portal.happytime();
    SNOW.gadgets.bubble(name.toUpperCase() + ' CLEARED!', p.x, 4, p.z, 'big');
    SNOW.audio.fanfare();
  }
  // first time you equip a machine you just bought
  function newMachine(t) {
    const p = SNOW.player.pos;
    punch(0.3); shake(0.35); flash('#ffffff'); slowmo(0.5);
    confetti(p.x, 2.5, p.z, 50);
    SNOW.gadgets.bubble('NEW GEAR!', p.x, 3.8, p.z, 'gear');
    setTimeout(() => SNOW.gadgets.bubble(t.name, p.x, 2.2, p.z), 250);
    // a ring of snow bursting outwards
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; W.spawn(p.x, 0.5, p.z, Math.cos(a) * 10, 2, Math.sin(a) * 10, 0.7, 4, 1.2); }
    SNOW.audio.fanfare();
  }

  function update(rdt) {
    // real-time timers (unaffected by slow motion)
    if (slowT > 0) slowT -= rdt;
    if (punchT > 0) punchT = Math.max(0, punchT - rdt * 1.6);
    if (shakeT > 0) shakeT -= rdt;
    W.shakeOffset = shakeT > 0 ? shakeAmp * (shakeT / 0.45) * W.viewSize() / 40 : 0;
    W.zoomMult = 1 - punchAmt * Math.sin(Math.min(1, punchT) * Math.PI) * 0.5;
    // MEGA CLEAR check, once a second
    accT += rdt; megaCd -= rdt;
    if (accT >= 1) {
      accT = 0;
      const sec = acc; acc = 0;
      if (avg > 0 && sec > avg * 4 && sec > 20 && megaCd <= 0 && !document.querySelector('.overlay:not([hidden])')) {
        megaCd = 25;
        const p = SNOW.player.pos;
        SNOW.gadgets.bubble('MEGA CLEAR!', p.x, 3.5, p.z, 'big');
        shake(0.45);
        SNOW.audio.comboUp(5);
      }
      avg = avg ? avg * 0.9 + sec * 0.1 : sec;
    }
  }

  SNOW.feel = { shake, slowmo, punch, flash, moment, timeScale, update, onEarn, districtCleared, newMachine, confetti };
})();
