// 🏆 Goals panel: Achievements (with unlockable hats), today's Daily challenge, and New Winter
// (restart the town for Snowflake Tokens, spent on permanent perks).
(function () {
  const C = SNOW.CONFIG, state = SNOW.state, LG = SNOW.legacy;
  const $ = id => document.getElementById(id);
  const fmt = v => SNOW.ui.fmt(v);
  const panel = $('goals'), body = $('goals-body'), btn = $('goals-btn'), cnt = $('goals-count'), pop = $('ach-pop');
  let tab = 'ach', key = '';

  function setTab(t) {
    tab = t; key = '';
    panel.querySelectorAll('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.gt === t); if (b.dataset.gt === t) b.classList.remove('new'); });
    render();
  }
  panel.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.gt)));
  btn.addEventListener('click', () => { btn.classList.remove('new'); key = ''; render(); panel.hidden = false; SNOW.input.clear(); });
  $('goals-close').addEventListener('click', () => { panel.hidden = true; });
  panel.addEventListener('click', e => { if (e.target === panel) panel.hidden = true; });

  function achHtml() {
    const L = LG.data, n = LG.achCount();
    let h = '<p class="small">Every achievement adds <b>+2% money forever</b>, even after a New Winter. Done: <b>' + n + ' / ' + LG.ACH.length +
      '</b> (now +' + (n * 2) + '%). Some unlock a hat.</p>';
    const owned = LG.hatsOwned();
    h += '<h3 class="sub">Your hat</h3><div class="hats">' + Object.keys(LG.HATS).map(id => {
      const H = LG.HATS[id], has = owned.includes(id);
      return '<button type="button" class="hat' + (L.hat === id ? ' on' : '') + '" data-hat="' + id + '"' + (has ? '' : ' disabled') + ' title="' + H.name + '">' +
        '<i style="background:#' + H.color.toString(16).padStart(6, '0') + '"></i>' + (has ? '' : '🔒') + '</button>';
    }).join('') + '</div>';
    h += '<div class="achs">' + LG.ACH.map(a => {
      const done = !!L.ach[a.id], p = Math.max(0, Math.min(1, a.prog()));
      return '<div class="ach' + (done ? ' done' : '') + '"><span class="ico">' + a.icon + '</span><span class="info"><b>' + a.name + '</b><small>' + a.desc +
        (a.hat ? ' · 🎩 ' + LG.HATS[a.hat].name : '') + '</small>' + (done ? '' : '<i class="abar"><i style="width:' + Math.round(p * 100) + '%"></i></i>') + '</span>' +
        (done ? '<em>✔</em>' : '') + '</div>';
    }).join('') + '</div>';
    return h;
  }
  function dailyHtml() {
    const D = LG.data.daily, K = LG.KINDS[D.kind];
    if (!K) return '<p>No challenge today.</p>';
    const p = LG.dailyProgress();
    let h = '<div class="daily' + (D.done ? ' done' : '') + '"><span class="ico">📅</span><div><b>Today\'s challenge</b><p>' + K.text(D.target) + '</p>' +
      '<i class="abar"><i style="width:' + Math.round(p * 100) + '%"></i></i><small>Reward: about ' + fmt(LG.dailyReward()) + ' + ❄ 2 Snowflake Tokens</small></div></div>';
    h += '<div class="row">' + (D.claimed ? '<button type="button" disabled>Claimed ✔ Come back tomorrow!</button>'
      : '<button type="button" id="daily-claim" class="' + (D.done ? 'buy' : '') + '"' + (D.done ? '' : ' disabled') + '>' + (D.done ? 'Claim reward' : Math.round(p * 100) + '%') + '</button>') + '</div>';
    h += '<p class="small">A new challenge appears every day. Completed so far: <b>' + LG.data.stats.dailies + '</b>.</p>';
    return h;
  }
  function winterHtml() {
    const L = LG.data, can = LG.canPrestige(), gain = LG.tokensFor();
    let h = '<p class="small">Start the whole town again with fresh snow, and earn <b>❄ Snowflake Tokens</b> to spend on perks that last forever. ' +
      'You keep your tokens, perks, achievements and hats. Everything else (money, machines, staff, gadgets, districts) starts over.</p>';
    h += '<div class="tokens">❄ <b>' + L.tokens + '</b> Snowflake Tokens' + (L.winters ? ' · Winter ' + (L.winters + 1) : '') + '</div>';
    h += '<div class="winter-box">' + (can
      ? '<p>Start a New Winter now for <b>❄ ' + gain + ' tokens</b>.<br><small>Tokens = √(money earned this winter ÷ 2,000). Earn more first to get more.</small></p><div class="row"><button type="button" id="winter-go" class="buy">❄ Start a New Winter</button></div>'
      : '<p>🔒 Unlocks when you win the <b>' + C.zones[LG.PRESTIGE_OPEN - 1].name + '</b> contract from the Mayor.</p><small>So far this winter you\'d get ❄ ' + gain + ' tokens.</small>') + '</div>';
    h += '<h3 class="sub">Perks</h3>';
    LG.PERKS.forEach(p => {
      const lv = LG.lv(p.id), max = lv >= p.max, cost = LG.perkCost(p);
      h += '<div class="row-item' + (!max && L.tokens < cost ? ' dim' : '') + '"><span class="tier wk">' + p.icon + '</span><span class="info"><b>' + p.name + ' <span class="lvl">Lv ' + lv + (p.max < 99 ? '/' + p.max : '') + '</span></b><small>' +
        (lv ? 'Now: ' + p.desc(lv) + (max ? '' : ' → next: ' + p.desc(lv + 1)) : p.desc(1)) + '</small></span>' +
        '<button type="button" data-perk="' + p.id + '" class="' + (!max && L.tokens >= cost ? 'buy' : '') + '"' + (max || L.tokens < cost ? ' disabled' : '') + '>' + (max ? 'Max' : '❄ ' + cost) + '</button></div>';
    });
    return h;
  }
  function render() {
    if (panel.hidden && key) return;
    body.innerHTML = tab === 'ach' ? achHtml() : tab === 'daily' ? dailyHtml() : winterHtml();
    body.querySelectorAll('[data-hat]').forEach(b => b.addEventListener('click', () => { LG.setHat(b.dataset.hat); key = ''; render(); }));
    body.querySelectorAll('[data-perk]').forEach(b => b.addEventListener('click', () => {
      if (!LG.buyPerk(b.dataset.perk)) return;
      SNOW.audio.buy(); SNOW.ui.toast('Perk upgraded!'); SNOW.ui.updateMoney(true); key = ''; render();
    }));
    const dc = $('daily-claim');
    if (dc) dc.addEventListener('click', () => {
      const r = LG.claimDaily(); if (!r) return;
      SNOW.audio.reward();
      const rc = dc.getBoundingClientRect();
      for (let i = 0; i < 8; i++) SNOW.ui.flyCoin(rc.left + rc.width / 2, rc.top, i * 0.05);
      SNOW.ui.toast('📅 Daily challenge: +' + fmt(r) + ' and ❄ 2 tokens!', true);
      SNOW.ui.updateMoney(true); key = ''; render(); SNOW.save();
    });
    const wg = $('winter-go');
    if (wg) wg.addEventListener('click', () => {
      if (!confirm('Start a New Winter? The town fills with fresh snow and your money, machines, staff, gadgets and districts start over. You get ❄ ' + LG.tokensFor() + ' Snowflake Tokens for perks that last forever.')) return;
      wg.disabled = true;
      LG.newWinter();
    });
  }

  // achievement unlocked: a card slides down
  let popT = null;
  const queue = [];
  function achievement(a, hat) {
    queue.push([a, hat]);
    if (queue.length === 1) showNext();
    refreshBtn(true);
  }
  function showNext() {
    if (!queue.length) return;
    const [a, hat] = queue[0];
    pop.innerHTML = '<span class="ico">' + a.icon + '</span><div><small>ACHIEVEMENT</small><b></b><span class="d"></span></div>';
    pop.querySelector('b').textContent = a.name;
    pop.querySelector('.d').textContent = '+2% money forever' + (hat ? ' · new hat: ' + hat.name : '');
    pop.classList.remove('show'); void pop.offsetWidth; pop.classList.add('show');
    SNOW.audio.achievement();
    const p = SNOW.player.pos; SNOW.feel.confetti(p.x, 2.5, p.z, 24);
    clearTimeout(popT);
    popT = setTimeout(() => { pop.classList.remove('show'); setTimeout(() => { queue.shift(); showNext(); }, 400); }, 3000);
  }

  function refreshBtn(isNew) {
    const n = LG.achCount(), show = n > 0 || LG.data.winters > 0 || LG.data.tokens > 0 || LG.canPrestige();
    btn.hidden = !show;
    cnt.textContent = n + '/' + LG.ACH.length;
    const ready = LG.data.daily.done && !LG.data.daily.claimed;
    btn.classList.toggle('ready', ready);
    if (isNew) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
  }
  let t = 0, winterSeen = null;
  function update(dt) {
    t += dt; if (t < 1) return; t = 0;
    refreshBtn(false);
    // New Winter just became possible: tell the player once
    const can = LG.canPrestige();
    if (winterSeen === false && can) {
      SNOW.ui.toast('❄ New Winter unlocked! See 🏆 Goals to restart the town for permanent perks.', true);
      const b = panel.querySelector('.tabs [data-gt="winter"]'); if (b) b.classList.add('new');
      btn.classList.add('new');
    }
    winterSeen = can;
    if (!panel.hidden) { const k = tab + JSON.stringify(LG.data) + Math.floor(state.money) + state.totalEarned.toFixed(0); if (k !== key) { key = k; render(); } }
  }
  function winterStarted() {
    const L = LG.data;
    SNOW.ui.toast('❄ Winter ' + (L.winters + 1) + ' begins! Fresh snow everywhere. Your perks are active.', true);
    const p = SNOW.player.pos; SNOW.feel.confetti(p.x, 2.5, p.z, 60); SNOW.audio.fanfare();
  }
  function init() {
    SNOW.player.setHat(LG.hatColor());
    refreshBtn(false);
  }

  SNOW.goals = { init, update, achievement, winterStarted, open: () => btn.click() };
})();
