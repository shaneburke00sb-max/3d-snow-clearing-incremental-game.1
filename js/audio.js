// Sound effects and music, all generated with the Web Audio API (no sound files to download).
// Starts on the first tap / click / key press (browsers block audio before that). Sound and music can be
// switched off in the menu; the choice is remembered. Everything goes quiet while the tab is hidden.
(function () {
  let ctx = null, master = null, sfx = null, musicBus = null, noiseBuf = null;
  // volumes 0..1 (master, effects, music); sound/music are the on/off switches
  const prefs = { sound: true, music: true, master: 0.8, sfxVol: 1, musVol: 1 };
  try {
    const p = JSON.parse(localStorage.getItem('snowday.audio') || '{}');
    if (p.sound === false) prefs.sound = false;
    if (p.music === false) prefs.music = false;
    ['master', 'sfxVol', 'musVol'].forEach(k => { if (typeof p[k] === 'number') prefs[k] = Math.max(0, Math.min(1, p[k])); });
  } catch (e) { /* ignore */ }
  const MUSIC = 0.16;
  function sfxGain() { return prefs.sound ? prefs.sfxVol : 0; }
  function musGain() { return prefs.music ? MUSIC * prefs.musVol : 0; }
  function savePrefs() { try { localStorage.setItem('snowday.audio', JSON.stringify(prefs)); } catch (e) { /* ignore */ } }

  function start() {
    if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = prefs.master;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = sfxGain(); sfx.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musGain(); musicBus.connect(master);
    if (ducked || siteMuted) master.gain.value = 0;
    // one second of white noise, reused for crunches and whooshes
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    buildEngine();
    nextBeat = ctx.currentTime + 0.2;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, start, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  // ---------- building blocks ----------
  function tone(freq, t0, dur, type, vol, dest, slideTo) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || sfx);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(t0, dur, vol, freq, q, type, dest) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest || sfx);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }
  const ok = () => ctx && ctx.state === 'running';

  // ---------- effects ----------
  let lastCrunch = 0;
  // Snow being cleared: short crunches for hand tools, a rougher rush for machines
  // depth (m) makes the crunch deeper and longer: light powder squeaks, deep drifts go "whumph"
  function clearing(kind, amount, depth) {
    if (!ok()) return;
    const t = ctx.currentTime;
    const d = Math.min(1.5, depth || 0.3);
    const gap = kind === 'walk' ? 0.11 + d * 0.05 : 0.07;
    if (t - lastCrunch < gap) return;
    lastCrunch = t;
    const v = Math.min(0.35, 0.12 + Math.log10(1 + amount) * 0.05);
    if (kind === 'walk') {
      noise(t, 0.07 + d * 0.05 + Math.random() * 0.04, v, (2400 - d * 900) + Math.random() * 1400, 1.2);
      noise(t + 0.02, 0.05, v * (0.7 - d * 0.3), 4200, 2, 'highpass');
      if (d > 0.5) noise(t, 0.12, v * 0.5 * d, 260, 0.8, 'lowpass');
    } else if (kind === 'flame') {
      noise(t, 0.22, v * 0.9, 500, 0.6, 'lowpass');
    } else {
      noise(t, 0.12, v * 0.8, 700 + Math.random() * 500, 0.8);
    }
  }
  const thump = () => { if (ok()) { const t = ctx.currentTime; noise(t, 0.2, 0.25, 180, 0.7, 'lowpass'); tone(70, t, 0.18, 'sine', 0.12, null, 45); } };
  const poof = () => { if (ok()) { const t = ctx.currentTime; noise(t, 0.35, 0.22, 900, 0.6); tone(520, t + 0.05, 0.15, 'triangle', 0.06, null, 260); } };
  const flutter = () => { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 6; i++) noise(t + i * 0.045, 0.03, 0.06, 2500 + Math.random() * 1500, 3); };
  const honk = () => { if (!ok()) return; const t = ctx.currentTime; tone(392, t, 0.16, 'square', 0.04); tone(392, t + 0.22, 0.2, 'square', 0.04); };
  // Coins: a bright ding that climbs with your combo
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
  let coinStep = 0;
  function coin(level) {
    if (!ok()) return;
    const t = ctx.currentTime, base = 880 * Math.pow(2, (SCALE[coinStep % SCALE.length] + (level | 0) * 2) / 12);
    coinStep++;
    tone(base, t, 0.18, 'sine', 0.13);
    tone(base * 2, t + 0.03, 0.12, 'sine', 0.05);
  }
  function chord(notes, gap, type, vol, dur) {
    if (!ok()) return;
    const t = ctx.currentTime;
    notes.forEach((n, i) => tone(440 * Math.pow(2, n / 12), t + i * gap, dur || 0.25, type || 'triangle', vol || 0.14));
  }
  const buy = () => chord([3, 7, 10, 15, 19], 0.06, 'triangle', 0.15, 0.3);         // bought something
  const chime = () => chord([10, 15], 0.12, 'sine', 0.13, 0.5);                        // new message
  const reward = () => chord([3, 7, 10, 15, 19, 22], 0.05, 'square', 0.05, 0.25);     // claimed a reward
  const click = () => { if (ok()) tone(1400, ctx.currentTime, 0.04, 'sine', 0.05); };
  function comboUp(level) {                                                          // combo level reached
    if (!ok()) return;
    const t = ctx.currentTime, b = 523 * Math.pow(2, level * 2 / 12);
    tone(b, t, 0.12, 'square', 0.05); tone(b * 1.5, t + 0.07, 0.18, 'square', 0.05);
    noise(t, 0.25, 0.06, 6000, 1, 'highpass');
  }
  function comboLost() { if (ok()) tone(440, ctx.currentTime, 0.25, 'triangle', 0.06, null, 220); }
  function treasure(rare) {                                                          // dug up a treasure
    if (!ok()) return;
    const t = ctx.currentTime;
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(660 * Math.pow(2, n / 12), t + i * 0.045, 0.35, 'sine', 0.1));
    noise(t, 0.6, 0.08, 7000, 1, 'highpass');
    if (rare) [12, 16, 19, 24].forEach((n, i) => tone(660 * Math.pow(2, n / 12), t + 0.4 + i * 0.08, 0.5, 'triangle', 0.1));
  }

  // ---------- gadgets ----------
  function gadget(id) {
    if (!ok()) return;
    const t = ctx.currentTime;
    if (id === 'horn') {                       // a big silly air horn
      [233, 294, 350].forEach(f => tone(f, t, 0.9, 'sawtooth', 0.06));
      tone(233, t + 0.95, 0.5, 'sawtooth', 0.06, null, 180);
    } else if (id === 'bomb') {                // whistle, then boom
      tone(1800, t, 0.45, 'sine', 0.06, null, 500);
      noise(t + 0.45, 1.0, 0.5, 120, 0.7, 'lowpass'); noise(t + 0.45, 0.4, 0.2, 2000, 0.8);
    } else if (id === 'flamer' || id === 'dryer') {
      noise(t, id === 'flamer' ? 1.2 : 0.8, 0.25, id === 'flamer' ? 600 : 2500, 0.5, id === 'flamer' ? 'lowpass' : 'bandpass');
    } else if (id === 'boots') {
      noise(t, 0.6, 0.2, 900, 1); tone(200, t, 0.6, 'sawtooth', 0.04, null, 900);
    } else if (id === 'magnet') {
      [0, 7, 12, 19].forEach((n, i) => tone(523 * Math.pow(2, n / 12), t + i * 0.06, 0.4, 'square', 0.05));
    } else if (id === 'tornado') {
      noise(t, 1.6, 0.22, 400, 3); tone(120, t, 1.5, 'sine', 0.06, null, 300);
    } else if (id === 'ready') {
      tone(1320, t, 0.08, 'sine', 0.05); tone(1760, t + 0.06, 0.1, 'sine', 0.05);
    }
  }
  function loop(kind, on) {                    // short repeating roar while a gadget is running
    if (!ok() || !on) return;
    const t = ctx.currentTime;
    if (kind === 'flamer') noise(t, 0.3, 0.12, 500, 0.6, 'lowpass');
    else if (kind === 'dryer') noise(t, 0.3, 0.07, 3000, 0.8);
    else if (kind === 'tornado') noise(t, 0.3, 0.08, 350 + Math.random() * 200, 4);
  }

  // ---------- engine hum for ride-on machines and vehicles ----------
  let eng = null;
  function buildEngine() {
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 50; o2.frequency.value = 25.5;
    f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = 2;
    g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfx);
    o1.start(); o2.start();
    eng = { o1, o2, f, g, level: 0 };
  }
  // called every frame by the player: kind of machine and how hard it's working (0..1)
  function engine(kind, load) {
    if (!eng || !ok()) return;
    const t = ctx.currentTime, on = kind === 'ride' || kind === 'vehicle' || kind === 'flame';
    const want = on ? 0.05 + load * 0.07 : 0;
    eng.level += (want - eng.level) * 0.08;
    eng.g.gain.setTargetAtTime(eng.level, t, 0.05);
    const base = kind === 'flame' ? 36 : kind === 'ride' ? 62 : 42;
    eng.o1.frequency.setTargetAtTime(base * (1 + load * 0.6), t, 0.1);
    eng.o2.frequency.setTargetAtTime(base * 0.51 * (1 + load * 0.6), t, 0.1);
    eng.f.frequency.setTargetAtTime(kind === 'flame' ? 260 + load * 300 : 300 + load * 500, t, 0.1);
  }

  // ---------- music: a gentle, endless winter tune (pentatonic, made up as it plays) ----------
  const BPM = 92, BEAT = 60 / BPM;
  const CHORDS = [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]];   // I - vi - IV - V (in C)
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
  let nextBeat = 0, beat = 0;
  const note = n => 261.63 * Math.pow(2, n / 12);
  function scheduleMusic() {
    if (!ok() || !prefs.music) { if (ctx) nextBeat = ctx.currentTime + 0.1; return; }
    while (nextBeat < ctx.currentTime + 0.25) {
      const t = nextBeat, bar = Math.floor(beat / 4) % CHORDS.length, ch = CHORDS[bar], b = beat % 4;
      if (b === 0) { // bass + soft chord pad at the start of each bar
        tone(note(ch[0] - 24), t, BEAT * 3.6, 'triangle', 0.5, musicBus);
        ch.forEach(n => tone(note(n - 12), t, BEAT * 3.8, 'sine', 0.12, musicBus));
      }
      if (b === 2) tone(note(ch[0] - 17), t, BEAT * 1.6, 'triangle', 0.3, musicBus);
      // melody: a bell-like note on most beats, sometimes an off-beat
      if (Math.random() < 0.75) {
        const pick = Math.random() < 0.5 ? ch[Math.floor(Math.random() * 3)] : PENTA[Math.floor(Math.random() * PENTA.length)];
        tone(note(pick + 12), t, BEAT * 1.4, 'sine', 0.22, musicBus);
        tone(note(pick + 24), t, BEAT * 0.5, 'sine', 0.05, musicBus);
      }
      if (Math.random() < 0.25) tone(note(PENTA[Math.floor(Math.random() * PENTA.length)] + 12), t + BEAT / 2, BEAT * 0.8, 'sine', 0.14, musicBus);
      if (b === 1 || b === 3) noise(t, 0.05, 0.08, 8000, 1, 'highpass', musicBus); // soft shaker
      nextBeat += BEAT; beat++;
    }
  }
  setInterval(scheduleMusic, 100);

  // ---------- big moments + random events ----------
  function fanfare() {
    if (!ok()) return;
    const t = ctx.currentTime;
    [0, 4, 7, 12].forEach((n, i) => tone(523 * Math.pow(2, n / 12), t + i * 0.09, 0.3, 'square', 0.05));
    [12, 16, 19, 24].forEach(n => tone(523 * Math.pow(2, n / 12), t + 0.4, 0.7, 'triangle', 0.06));
    noise(t + 0.38, 0.6, 0.08, 7000, 1, 'highpass');
  }
  function eventStart(kind) {
    if (!ok()) return;
    const t = ctx.currentTime;
    if (kind === 'yeti') { tone(110, t, 0.9, 'sawtooth', 0.08, null, 70); noise(t, 0.9, 0.2, 300, 1, 'lowpass'); }
    else if (kind === 'blizzard') { noise(t, 2.5, 0.2, 500, 2); noise(t + 0.4, 2.2, 0.12, 1200, 3); }
    else if (kind === 'snowball') { [0, 3, 7].forEach((n, i) => tone(196 * Math.pow(2, n / 12), t + i * 0.12, 0.35, 'triangle', 0.08)); }
    else [0, 7, 12, 19, 24].forEach((n, i) => tone(784 * Math.pow(2, n / 12), t + i * 0.06, 0.5, 'sine', 0.07));
  }
  function eventHit(kind) {
    if (!ok()) return;
    const t = ctx.currentTime;
    noise(t, 0.5, 0.35, kind === 'yeti' ? 400 : 900, 0.8, 'lowpass');
    [0, 4, 7, 12, 16].forEach((n, i) => tone(660 * Math.pow(2, n / 12), t + 0.05 + i * 0.05, 0.3, 'sine', 0.09));
  }
  function achievement() {
    if (!ok()) return;
    const t = ctx.currentTime;
    [0, 7, 12, 16, 19].forEach((n, i) => tone(587 * Math.pow(2, n / 12), t + i * 0.07, 0.45, 'triangle', 0.08));
  }
  // ducked while an ad plays; siteMuted when the game site's own mute switch is on
  let ducked = false, siteMuted = false;
  function applyGains() {
    if (!ctx) return;
    master.gain.setTargetAtTime(ducked || siteMuted ? 0 : prefs.master, ctx.currentTime, 0.05);
    sfx.gain.setTargetAtTime(sfxGain(), ctx.currentTime, 0.05);
    musicBus.gain.setTargetAtTime(musGain(), ctx.currentTime, 0.1);
  }
  function duck(on) { ducked = on; applyGains(); }
  function siteMute(on) { siteMuted = on; applyGains(); }
  function setSound(on) { prefs.sound = on; savePrefs(); applyGains(); }
  function setMusic(on) { prefs.music = on; savePrefs(); applyGains(); }
  // kind: 'master' | 'sfxVol' | 'musVol', v: 0..1 (moving a slider above 0 also switches that sound back on)
  function setVolume(kind, v) {
    prefs[kind] = Math.max(0, Math.min(1, v));
    if (kind === 'sfxVol' && v > 0) prefs.sound = true;
    if (kind === 'musVol' && v > 0) prefs.music = true;
    savePrefs(); applyGains();
  }

  SNOW.audio = {
    start, clearing, thump, poof, flutter, honk, gadget, loop, fanfare, eventStart, eventHit, achievement, coin, buy, chime, reward, click, comboUp, comboLost, treasure, engine, setSound, setMusic, setVolume, prefs, duck, siteMute,
    get sound() { return prefs.sound; }, get music() { return prefs.music; }, get running() { return ok(); }
  };
})();
