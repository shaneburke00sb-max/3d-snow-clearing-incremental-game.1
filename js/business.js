// Your business growing: a rank that climbs with money earned this winter (each one +5% income and a bigger
// depot), a rank-up celebration, and the company dashboard (stats + an income-over-time graph).
(function () {
  const C = SNOW.CONFIG, state = SNOW.state, B = C.business, R = B.ranks;
  const $ = id => document.getElementById(id);
  const fmt = v => SNOW.ui.fmt(v);

  const rankFor = earned => { let r = 0; for (let i = 0; i < R.length; i++) if (earned >= R[i].at) r = i; return r; };
  const biz = () => state.biz || (state.biz = { rank: null, hist: [], best: 0 });
  let rank = 0;
  const mult = () => (1 + rank * B.perRank) * (1 + 0.03 * (SNOW.research ? SNOW.research.level('brand') : 0));

  // ---------- HUD line under the money ----------
  const line = $('biz-line'), lineName = $('biz-rank');
  function refreshLine() { lineName.textContent = R[rank].name; }

  // ---------- rank up ----------
  const card = $('rankup');
  let cardT = null;
  function rankUp(to) {
    rank = to; biz().rank = to;
    refreshLine();
    SNOW.depot.show(to, true);
    card.innerHTML = '<span class="ico">📈</span><small>YOUR BUSINESS GREW!</small><b></b><span class="d"></span><span class="d2"></span>';
    card.querySelector('b').textContent = 'Snow Day Co. is now a ' + R[to].name;
    card.querySelector('.d').textContent = 'All income +' + Math.round(to * B.perRank * 100) + '% (+' + Math.round(B.perRank * 100) + '% for this rank)';
    card.querySelector('.d2').textContent = '🏢 New depot: ' + R[to].depot;
    card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
    clearTimeout(cardT); cardT = setTimeout(() => card.classList.remove('show'), 5000);
    line.classList.remove('pop'); void line.offsetWidth; line.classList.add('pop');
    const p = SNOW.player.pos;
    SNOW.feel.confetti(p.x, 2.5, p.z, 70); SNOW.feel.shake(0.4); SNOW.feel.punch(0.2);
    SNOW.audio.fanfare();
    SNOW.save();
  }

  // ---------- history for the graph: income per minute, sampled every 20 s of play ----------
  let sampleT = 0;
  function sample() {
    const h = biz().hist, pm = SNOW.quests.perMinute();
    biz().best = Math.max(biz().best || 0, pm);
    h.push([Math.round(state.playTime), Math.round(pm)]);
    if (h.length > 240) biz().hist = h.filter((_, i) => i % 2 === 0 || i === h.length - 1); // keep it small
  }

  // ---------- dashboard ----------
  const panel = $('company'), body = $('company-body');
  function stat(icon, label, value) { return '<div class="cstat"><span class="ico">' + icon + '</span><small>' + label + '</small><b>' + value + '</b></div>'; }
  // Tabs: overview, money (profit + where it comes from / goes), contracts, crew (orders), campus, research
  const TABS = [['overview', '📈 Overview'], ['money', '💵 Money'], ['contracts', '📋 Contracts'], ['crew', '👷 Crew'], ['campus', '🏗️ Campus'], ['research', '🧪 Research']];
  let tab = 'overview';
  const tabsEl = $('company-tabs');
  function drawTabs() {
    tabsEl.innerHTML = TABS.map(([id, label]) => {
      const n = id === 'contracts' && SNOW.contracts.unlocked() ? SNOW.state.con && SNOW.state.con.offers.length : 0;
      return '<button type="button" data-ct="' + id + '" class="' + (tab === id ? 'on' : '') + '">' + label + (n ? ' <i class="tbadge">' + n + '</i>' : '') + '</button>';
    }).join('');
    tabsEl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.ct; render(); }));
  }
  function render() {
    drawTabs();
    if (tab === 'money') { body.innerHTML = SNOW.finance.renderMoney(); return; }
    if (tab === 'contracts') { body.innerHTML = SNOW.contracts.render(); SNOW.contracts.bind(body); return; }
    if (tab === 'crew') { body.innerHTML = SNOW.finance.renderCrew(); SNOW.finance.bindCrew(body); return; }
    if (tab === 'campus') { body.innerHTML = SNOW.facilities.renderCampus(); SNOW.facilities.bind(body); return; }
    if (tab === 'research') { body.innerHTML = SNOW.research.renderResearch(); SNOW.facilities.bind(body); return; }
    renderOverview();
  }
  function renderOverview() {
    const next = R[rank + 1], cur = R[rank], sn = SNOW.snow;
    const crew = SNOW.staffCount('crew'), spec = state.staff.length - crew;
    const cleared = (sn.totalBytes - sn.leftBytes) * sn.BYTE_M * C.tile * C.tile;
    let h = '<div class="crank"><span class="badge">' + (rank + 1) + '</span><div><small>BUSINESS RANK</small><b>' + cur.name + '</b><span>🏢 ' + cur.depot + ' · income +' + Math.round(rank * B.perRank * 100) + '%</span></div></div>';
    if (next) {
      const f = Math.max(0, Math.min(1, (state.totalEarned - cur.at) / (next.at - cur.at)));
      h += '<div class="cnext"><span>Next: <b>' + next.name + '</b> at ' + fmt(next.at) + ' earned</span><i class="abar"><i style="width:' + (f * 100).toFixed(1) + '%"></i></i><small>' + fmt(state.totalEarned) + ' of ' + fmt(next.at) + ' · unlocks: ' + next.depot + '</small></div>';
    } else h += '<div class="cnext"><span>🏆 The biggest snow business there is!</span></div>';
    h += '<h3 class="sub">Income per minute</h3><canvas id="company-graph" width="540" height="170"></canvas>';
    h += '<div class="cstats">' +
      stat('💵', 'Income now', fmt(SNOW.quests.perMinute()) + '/min') +
      stat('📈', 'Profit now', (SNOW.finance.incomePerMin() - SNOW.finance.costPerMin() < 0 ? '−' : '') + fmt(Math.abs(SNOW.finance.incomePerMin() - SNOW.finance.costPerMin())) + '/min') +
      stat('⭐', 'Reputation', SNOW.contracts.unlocked() ? '★★★★★'.slice(0, SNOW.contracts.stars()) + '☆☆☆☆☆'.slice(0, 5 - SNOW.contracts.stars()) : 'Not yet') +
      stat('🚀', 'Best ever', fmt(biz().best || 0) + '/min') +
      stat('💰', 'Earned this winter', fmt(state.totalEarned)) +
      stat('🚜', 'Fleet', C.tools.filter(t => state.owned[t.id]).length + ' / ' + C.tools.length + ' machines') +
      stat('👷', 'Staff', crew + ' crew · ' + spec + ' specialist' + (spec === 1 ? '' : 's')) +
      stat('❄️', 'Snow cleared', Math.round(cleared).toLocaleString('en-US') + ' m³') +
      stat('📜', 'Districts', (state.open || 2) + ' / ' + C.zones.length + ' under contract') +
      stat('🎁', 'Treasures', SNOW.treasures.foundCount + ' found') +
      stat('⏱️', 'In business', fmtTime(state.playTime)) + '</div>';
    h += '<h3 class="sub">The ladder</h3><ol class="ladder">' + R.map((r, i) => '<li class="' + (i < rank ? 'done' : i === rank ? 'on' : '') + '"><b>' + r.name + '</b><span>' + (i ? fmt(r.at) : 'Start') + '</span></li>').join('') + '</ol>';
    body.innerHTML = h;
    drawGraph($('company-graph'));
  }
  function fmtTime(s) { const hh = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return hh ? hh + 'h ' + m + 'm' : m + 'm'; }
  function drawGraph(cv) {
    const g = cv.getContext('2d'), Wd = cv.width, Hd = cv.height, padL = 52, padB = 22, padT = 10;
    const pts = biz().hist.concat([[Math.round(state.playTime), Math.round(SNOW.quests.perMinute())]]).filter(p => p[1] > 0);
    g.clearRect(0, 0, Wd, Hd);
    g.font = '600 12px Fredoka, Arial, sans-serif'; g.fillStyle = '#6b7c93'; g.textBaseline = 'middle';
    if (pts.length < 2) { g.textAlign = 'center'; g.fillText('Keep clearing: your growth will show here.', Wd / 2, Hd / 2); return; }
    const t0 = pts[0][0], t1 = Math.max(t0 + 1, pts[pts.length - 1][0]);
    const lmax = Math.ceil(Math.log10(Math.max(10, ...pts.map(p => p[1])))), lmin = Math.max(0, Math.floor(Math.log10(Math.max(1, Math.min(...pts.map(p => p[1]))))));
    const X = t => padL + (t - t0) / (t1 - t0) * (Wd - padL - 8), Y = v => Hd - padB - (Math.log10(Math.max(1, v)) - lmin) / Math.max(1, lmax - lmin) * (Hd - padB - padT);
    // grid lines at each power of ten
    g.strokeStyle = '#e3eaf3'; g.lineWidth = 1; g.textAlign = 'right';
    const stepL = Math.max(1, Math.ceil((lmax - lmin) / 5));
    for (let l = lmin; l <= lmax; l += stepL) { const y = Y(Math.pow(10, l)); g.beginPath(); g.moveTo(padL, y); g.lineTo(Wd - 8, y); g.stroke(); g.fillText(fmt(Math.pow(10, l)), padL - 6, y); }
    g.textAlign = 'left'; g.fillText(fmtTime(t0), padL, Hd - 8); g.textAlign = 'right'; g.fillText(fmtTime(t1), Wd - 8, Hd - 8);
    // filled area + line
    const grad = g.createLinearGradient(0, padT, 0, Hd - padB); grad.addColorStop(0, 'rgba(53,200,90,0.35)'); grad.addColorStop(1, 'rgba(53,200,90,0.03)');
    g.beginPath(); g.moveTo(X(pts[0][0]), Hd - padB); pts.forEach(p => g.lineTo(X(p[0]), Y(p[1]))); g.lineTo(X(pts[pts.length - 1][0]), Hd - padB); g.closePath(); g.fillStyle = grad; g.fill();
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.strokeStyle = '#22a94a'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
    const lp = pts[pts.length - 1]; g.fillStyle = '#22a94a'; g.beginPath(); g.arc(X(lp[0]), Y(lp[1]), 4.5, 0, 7); g.fill();
  }
  function open(which) { if (typeof which === 'string') tab = which; render(); panel.hidden = false; SNOW.input.clear(); }
  function close() { panel.hidden = true; }
  line.addEventListener('click', () => open());
  $('company-close').addEventListener('click', () => { panel.hidden = true; });
  panel.addEventListener('click', e => { if (e.target === panel) panel.hidden = true; });

  // ---------- per frame (real work twice a second) ----------
  let t = 0, renderT = 0;
  function update(dt) {
    sampleT += dt; t += dt;
    if (sampleT >= 20) { sampleT = 0; sample(); }
    if (t < 0.5) return;
    t = 0;
    const r = rankFor(state.totalEarned);
    if (r > rank) rankUp(r);
    else if (r < rank) { rank = r; biz().rank = r; refreshLine(); SNOW.depot.show(r, false); }
    renderT += 0.5;
    if (!panel.hidden && renderT >= 2 && document.activeElement.tagName !== 'SELECT') { renderT = 0; render(); }
  }
  // after loading: take the rank you already have quietly (no party for old saves)
  function init() {
    const b = biz();
    rank = rankFor(state.totalEarned);
    if (b.rank == null || b.rank > rank) b.rank = rank;
    rank = Math.min(rank, b.rank);     // anything above the saved rank is celebrated on the next check
    if (!Array.isArray(b.hist)) b.hist = [];
    refreshLine();
    SNOW.depot.init(rank);
  }

  SNOW.business = { init, update, mult, open, close, render: () => { if (!panel.hidden && document.activeElement.tagName !== 'SELECT') render(); }, get rank() { return rank; }, rankFor };
})();
