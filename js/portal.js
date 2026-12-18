// Game-site (portal) support: CrazyGames and GameDistribution.
// One copy of the game works everywhere. It picks the site's SDK by where it is running:
//   - on a crazygames.* host, or with ?portal=crazygames in the address  -> CrazyGames SDK v3
//   - with ?portal=gamedistribution, or when SNOW.CONFIG.portal.gdGameId is set and the game runs on a
//     gamedistribution host                                               -> GameDistribution SDK
//   - anywhere else (GitHub Pages, double-click)                          -> no SDK, no ads
// The rest of the game only talks to SNOW.portal:
//   loadingStart/loadingStop, gameplayStart/gameplayStop, happytime, rewarded(), midgame(),
//   storage (getItem/setItem/removeItem, or null), name, ready (a Promise)
(function () {
  const P = SNOW.CONFIG.portal || {};
  const q = new URLSearchParams(location.search);
  const host = location.hostname;
  let name = q.get('portal') || '';
  if (!name && /(^|\.)crazygames\./.test(host)) name = 'crazygames';
  if (!name && P.gdGameId && /gamedistribution|gamemonetize|html5\.gamedistribution/.test(host)) name = 'gamedistribution';
  if (name !== 'crazygames' && name !== 'gamedistribution') name = '';

  const noop = () => {};
  const portal = {
    name, storage: null, adPlaying: false,
    ready: Promise.resolve(),
    loadingStart: noop, loadingStop: noop, gameplayStart: noop, gameplayStop: noop, happytime: noop,
    rewardedAvailable: () => false,
    rewarded: () => Promise.resolve(false),
    midgame: () => Promise.resolve(false)
  };
  SNOW.portal = portal;
  if (!name) return;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = resolve; s.onerror = () => reject(new Error('could not load ' + src));
      document.head.appendChild(s);
    });
  }
  // While an ad plays: pause the game and mute it; afterwards put both back as they were.
  let wasPaused = false;
  function adStarted() {
    portal.adPlaying = true;
    wasPaused = !!SNOW.paused;
    SNOW.paused = true;
    if (SNOW.audio) SNOW.audio.duck(true);
  }
  function adEnded() {
    portal.adPlaying = false;
    SNOW.paused = wasPaused;
    if (SNOW.audio) SNOW.audio.duck(false);
  }
  const safe = fn => { try { const r = fn(); if (r && r.catch) r.catch(noop); } catch (e) { /* ignore */ } };

  // ---------- CrazyGames (SDK v3) ----------
  if (name === 'crazygames') {
    let sdk = null;
    portal.ready = loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js')
      .then(() => window.CrazyGames.SDK.init())
      .then(() => {
        sdk = window.CrazyGames.SDK;
        safe(() => sdk.game.loadingStart());
        // their cloud save: works like localStorage, synced to the player's CrazyGames account
        if (sdk.data && sdk.environment !== 'disabled') portal.storage = sdk.data;
        // the site's own mute switch
        const applyMute = () => { if (SNOW.audio && sdk.game.settings) SNOW.audio.siteMute(!!sdk.game.settings.muteAudio); };
        if (sdk.game.addSettingsChangeListener) sdk.game.addSettingsChangeListener(applyMute);
        applyMute();
      })
      .catch(e => { console.warn('CrazyGames SDK unavailable:', e); sdk = null; });
    const g = fn => () => { if (sdk) safe(() => fn(sdk.game)); };
    // (loadingStart is sent as soon as the SDK is ready, above)
    portal.loadingStop = g(x => x.loadingStop());
    // tell the site only about real changes: start -> stop -> start ...
    let inPlay = false;
    portal.gameplayStart = g(x => { if (!inPlay) { inPlay = true; x.gameplayStart(); } });
    portal.gameplayStop = g(x => { if (inPlay) { inPlay = false; x.gameplayStop(); } });
    portal.happytime = g(x => x.happytime());
    portal.rewardedAvailable = () => !!sdk && !portal.adPlaying;
    function ad(type) {
      return new Promise(resolve => {
        if (!sdk || portal.adPlaying) return resolve(false);
        let started = false;
        try {
          sdk.ad.requestAd(type, {
            adStarted: () => { started = true; adStarted(); },
            adFinished: () => { if (started) adEnded(); resolve(true); },
            adError: () => { if (started) adEnded(); resolve(false); }
          });
        } catch (e) { resolve(false); }
      });
    }
    portal.rewarded = () => ad('rewarded');
    portal.midgame = () => ad('midgame');
  }

  // ---------- GameDistribution ----------
  if (name === 'gamedistribution') {
    let sdkReady = false, pending = null;
    window.GD_OPTIONS = {
      gameId: P.gdGameId || '',
      onEvent(ev) {
        switch (ev.name) {
          case 'SDK_READY': sdkReady = true; break;
          case 'SDK_GAME_PAUSE': adStarted(); break;
          case 'SDK_GAME_START': if (portal.adPlaying) adEnded(); break;
          case 'SDK_REWARDED_WATCH_COMPLETE': if (pending) pending.done = true; break;
        }
      }
    };
    portal.ready = loadScript('https://html5.api.gamedistribution.com/main.min.js')
      .catch(e => { console.warn('GameDistribution SDK unavailable:', e); });
    const gd = () => (sdkReady && window.gdsdk) ? window.gdsdk : null;
    portal.rewardedAvailable = () => !!gd() && !portal.adPlaying;
    portal.rewarded = () => {
      const s = gd();
      if (!s) return Promise.resolve(false);
      pending = { done: false };
      const me = pending;
      return Promise.resolve(s.showAd('rewarded'))
        .then(() => me.done, () => false)
        .finally(() => { if (portal.adPlaying) adEnded(); });
    };
    portal.midgame = () => {
      const s = gd();
      if (!s) return Promise.resolve(false);
      return Promise.resolve(s.showAd()).then(() => true, () => false)
        .finally(() => { if (portal.adPlaying) adEnded(); });
    };
  }
})();
