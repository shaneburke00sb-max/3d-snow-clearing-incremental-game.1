// Player settings that aren't sound or graphics: screen motion (shake / flashes / camera punch),
// text size and the speed meter. Remembered in this browser. Sound volumes live in audio.js,
// graphics quality in world.js.
(function () {
  const KEY = 'snowday.settings';
  const s = { motion: 'full', text: 'normal', fps: false };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (['full', 'reduced', 'off'].includes(p.motion)) s.motion = p.motion;
    if (['normal', 'large'].includes(p.text)) s.text = p.text;
    s.fps = p.fps === true;
  } catch (e) { /* ignore */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  function apply() {
    const b = document.body;
    if (!b) return;
    b.classList.toggle('big-text', s.text === 'large');
    b.classList.toggle('calm', s.motion !== 'full');
  }
  function set(k, v) { s[k] = v; save(); apply(); }
  // how strong screen shake / camera punch should be
  function motion() { return s.motion === 'full' ? 1 : s.motion === 'reduced' ? 0.35 : 0; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply); else apply();
  SNOW.settings = { get: k => s[k], set, motion, apply };
})();
