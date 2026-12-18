// Ads on game sites (CrazyGames, GameDistribution). Nothing here shows anywhere else.
// - Bonus button (📺): watch an ad by choice for 2× earnings for 3 minutes, or instant cash.
// - Break ads: at most one every few minutes, only at natural pauses (leaving the pause menu or the
//   title screen), never in the first minutes of play and never in the middle of clearing.
(function () {
  const $ = id => document.getElementById(id);
  const P = SNOW.CONFIG.portal, portal = SNOW.portal, state = SNOW.state;
  const btn = $('ad-btn'), offer = $('ad-offer');
  let boostT = 0, cooldown = 30, sinceBreak = 0, played = 0;

  function cashAmount() {
    const pm = Math.max(SNOW.finance.incomePerMin(), SNOW.quests.perMinute ? SNOW.quests.perMinute() : 0);
    return Math.max(P.cashMin, Math.round(pm * P.cashMinutes));
  }
  function refresh() {
    const show = !!portal.name && portal.rewardedAvailable() && !SNOW.title.onTitle;
    btn.hidden = !show;
    if (!show) return;
    const ready = cooldown <= 0;
    btn.classList.toggle('wait', !ready);
    btn.querySelector('small').textContent = boostT > 0 ? '2× ' + Math.ceil(boostT) + 's'
      : ready ? 'Bonus' : Math.ceil(cooldown) + 's';
  }
  function open() {
    if (cooldown > 0) { SNOW.ui.toast('Next bonus ready in ' + Math.ceil(cooldown) + ' s'); return; }
    $('ad-cash').textContent = SNOW.ui.fmt(cashAmount());
    $('ad-boost-t').textContent = Math.round(P.boostSeconds / 60) + ' minutes';
    offer.hidden = false; SNOW.input.clear();
  }
  async function watch(kind) {
    offer.hidden = true;
    const cash = cashAmount();
    portal.gameplayStop();
    const ok = await portal.rewarded();
    portal.gameplayStart();
    cooldown = ok ? P.adCooldown : 20;
    sinceBreak = 0; // a bonus ad also counts as a break
    if (!ok) { SNOW.ui.toast('No ad available right now. Try again in a little while.'); return; }
    if (kind === 'boost') {
      boostT = P.boostSeconds;
      SNOW.ui.toast('📺 2× earnings for ' + Math.round(P.boostSeconds / 60) + ' minutes!', true);
    } else {
      state.money += cash; state.totalEarned += cash;
      SNOW.finance.income('bonus', cash, SNOW.player.pos.x, SNOW.player.pos.z);
      SNOW.ui.toast('📺 +' + SNOW.ui.fmt(cash) + ' bonus cash!', true);
    }
    SNOW.audio.reward && SNOW.audio.reward();
    refresh();
  }
  btn.addEventListener('click', open);
  $('ad-boost').addEventListener('click', () => watch('boost'));
  $('ad-cashbtn').addEventListener('click', () => watch('cash'));
  $('ad-close').addEventListener('click', () => { offer.hidden = true; });
  offer.addEventListener('click', e => { if (e.target === offer) offer.hidden = true; });

  // A break ad, if one is due. Called at natural pauses; `then` runs after (with or without an ad).
  async function breakPoint() {
    if (!portal.name || played < P.midgameAfter || sinceBreak < P.midgameEvery) return;
    sinceBreak = 0;
    await portal.midgame();
  }

  let acc = 0;
  function update(dt) {
    if (!portal.name) return;
    played += dt; sinceBreak += dt;
    if (cooldown > 0) cooldown -= dt;
    if (boostT > 0) boostT = Math.max(0, boostT - dt);
    acc += dt;
    if (acc > 0.5) { acc = 0; refresh(); }
  }
  const mult = () => boostT > 0 ? P.boostMult : 1;

  SNOW.ads = { update, mult, breakPoint, refresh, get boost() { return boostT; } };
})();
