// Combo meter: keep clearing without stopping and your own earnings climb (×1.25 → ×3).
// Stop clearing and, after a short grace period, the combo drains fast. Panels (shop, map…) pause it.
(function () {
  const C = SNOW.CONFIG;
  const LV = C.combo.levels; // [{ at: seconds of clearing, mult }]
  let t = 0, level = 0, idle = 0, active = false, best = 0;
  const el = document.getElementById('combo'), multEl = document.getElementById('combo-mult'), fillEl = document.getElementById('combo-fill');

  // the player earned something this frame
  function onClear() { active = true; }
  function levelFor(v) { let l = 0; for (let i = 0; i < LV.length; i++) if (v >= LV[i].at) l = i; return l; }
  function panelOpen() { return !!document.querySelector('.overlay:not([hidden])'); }

  let shown = -1, shownFill = -1;
  function update(dt) {
    if (panelOpen()) { active = false; return; }
    if (active) { t += dt; idle = 0; }
    else {
      idle += dt;
      if (idle > C.combo.grace) t = Math.max(0, t - dt * C.combo.drain);
    }
    active = false;
    const l = levelFor(t);
    if (l !== level) {
      if (l > level) { SNOW.audio.comboUp(l); el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
      else if (l === 0) SNOW.audio.comboLost();
      level = l;
      best = Math.max(best, l);
    }
    // meter: level label + progress to the next level
    const next = LV[level + 1];
    const fill = next ? (t - LV[level].at) / (next.at - LV[level].at) : 1;
    if (shown !== level) {
      shown = level;
      multEl.textContent = '×' + LV[level].mult;
      el.className = 'lv' + level;
    }
    const f = Math.round(fill * 50) / 50;
    if (f !== shownFill) { shownFill = f; fillEl.style.width = (f * 100) + '%'; }
    el.hidden = t < 0.6 && level === 0;
  }

  SNOW.combo = {
    onClear, update,
    get mult() { return LV[level].mult; },
    get level() { return level; },
    get best() { return best; }
  };
})();
