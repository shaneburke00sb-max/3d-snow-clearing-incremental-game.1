// Title screen, pause menu, settings and how-to-play.
// The game starts behind the title screen (the world is drawn, the clock is stopped, the camera drifts
// slowly). Play / Continue starts it. Esc, P or the ☰ button pause it. Add ?play to the address to skip the
// title screen (used by the tests).
(function () {
  const $ = id => document.getElementById(id);
  const state = SNOW.state;
  const title = $('title'), menu = $('menu'), settings = $('settings'), help = $('help');
  let onTitle = false;
  SNOW.paused = false;

  // ---------- title screen ----------
  function showTitle() {
    onTitle = true; SNOW.paused = true;
    document.body.classList.add('on-title');
    menu.hidden = true; document.body.classList.remove('is-paused');
    const had = state.totalEarned > 0 || state.playTime > 60;
    $('play-btn').textContent = had ? '▶ Continue' : '▶ Play';
    $('title-save').innerHTML = had
      ? 'Welcome back! <b>' + SNOW.ui.fmt(state.totalEarned) + '</b> earned · ' + SNOW.ui.fmtTime(state.playTime) + ' played'
      : '';
    title.hidden = false;
    requestAnimationFrame(() => title.classList.remove('out'));
    SNOW.portal.gameplayStop();
    SNOW.input.clear();
  }
  function play() {
    if (!onTitle) return;
    onTitle = false; SNOW.paused = false;
    title.classList.add('out');
    document.body.classList.remove('on-title');
    setTimeout(() => { if (!onTitle) title.hidden = true; }, 460);
    SNOW.audio.start();
    SNOW.ads.breakPoint().then(() => SNOW.portal.gameplayStart());
  }
  // a few falling flakes on the title screen (CSS only)
  const fl = title.querySelector('.title-flakes');
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    f.textContent = '❄';
    f.style.left = (Math.random() * 100) + '%';
    f.style.fontSize = (12 + Math.random() * 22) + 'px';
    f.style.animationDuration = (7 + Math.random() * 8) + 's';
    f.style.animationDelay = (-Math.random() * 12) + 's';
    fl.appendChild(f);
  }

  // ---------- pause menu ----------
  function pause() {
    if (onTitle) return;
    SNOW.ui.fillMenuStats();
    menu.hidden = false; SNOW.paused = true;
    document.body.classList.add('is-paused');
    SNOW.input.clear();
    SNOW.portal.gameplayStop();
  }
  function resume() {
    menu.hidden = true;
    document.body.classList.remove('is-paused');
    if (onTitle) return;
    SNOW.paused = false;
    SNOW.ads.breakPoint().then(() => SNOW.portal.gameplayStart());
  }
  $('menu-close').addEventListener('click', resume);
  $('resume-btn').addEventListener('click', resume);
  menu.addEventListener('click', e => { if (e.target === menu) resume(); });
  $('menu-title').addEventListener('click', () => { SNOW.save(); showTitle(); });
  $('menu-settings').addEventListener('click', openSettings);
  $('menu-help').addEventListener('click', () => { help.hidden = false; });

  $('play-btn').addEventListener('click', play);
  $('title-settings').addEventListener('click', openSettings);
  $('title-help').addEventListener('click', () => { help.hidden = false; });

  // ---------- settings ----------
  const A = SNOW.audio, S = SNOW.settings;
  const sliders = [['vol-master', 'master'], ['vol-sfx', 'sfxVol'], ['vol-mus', 'musVol']];
  function markSliders() {
    sliders.forEach(([id, k]) => {
      const off = (k === 'sfxVol' && !A.prefs.sound) || (k === 'musVol' && !A.prefs.music);
      const v = off ? 0 : Math.round(A.prefs[k] * 100);
      $(id).value = v; $(id + '-v').textContent = v + '%';
    });
  }
  sliders.forEach(([id, k]) => $(id).addEventListener('input', () => {
    const v = $(id).value / 100;
    A.setVolume(k, v);
    if (k === 'sfxVol' && v === 0) A.setSound(false);
    if (k === 'musVol' && v === 0) A.setMusic(false);
    $(id + '-v').textContent = Math.round(v * 100) + '%';
  }));
  // a short test sound when you let go of the effects slider
  $('vol-sfx').addEventListener('change', () => A.coin && A.coin(1));
  const opts = Array.from(settings.querySelectorAll('.quality.opt'));
  function markOpts() {
    opts.forEach(row => {
      const cur = String(S.get(row.dataset.set));
      row.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === cur));
    });
  }
  opts.forEach(row => row.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const k = row.dataset.set;
    const v = k === 'fps' ? b.dataset.v === 'true' : b.dataset.v;
    S.set(k, v);
    if (k === 'fps') SNOW.setMeter(v);
    markOpts();
  })));
  function openSettings() {
    markSliders(); markOpts(); SNOW.ui.markQuality();
    $('settings-save').textContent = SNOW.canSave()
      ? 'Your progress saves automatically in this browser.'
      : 'Saving is not available in this browser (private mode?).';
    settings.hidden = false;
  }
  $('settings-close').addEventListener('click', () => { settings.hidden = true; });
  settings.addEventListener('click', e => { if (e.target === settings) settings.hidden = true; });
  $('help-close').addEventListener('click', () => { help.hidden = true; });
  help.addEventListener('click', e => { if (e.target === help) help.hidden = true; });

  // ---------- keys: Esc closes the top panel or pauses; P pauses; Enter / Space starts from the title ----------
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'Escape') {
      if (!settings.hidden) { settings.hidden = true; return; }
      if (!help.hidden) { help.hidden = true; return; }
      if (onTitle) return;
      if (!menu.hidden) { resume(); return; }
      const open = document.querySelector('.overlay:not([hidden])');
      if (open) { open.hidden = true; return; }
      pause();
    } else if (e.code === 'KeyP') {
      if (onTitle || !settings.hidden || !help.hidden) return;
      if (!menu.hidden) resume(); else if (!document.querySelector('.overlay:not([hidden])')) pause();
    } else if ((e.code === 'Enter' || e.code === 'Space') && onTitle && settings.hidden && help.hidden) {
      e.preventDefault(); play();
    }
  });

  function init() {
    if (/[?&]play\b/.test(location.search)) { title.hidden = true; return; }
    showTitle();
  }

  SNOW.title = { init, pause, resume, play, show: showTitle, get onTitle() { return onTitle; } };
})();
