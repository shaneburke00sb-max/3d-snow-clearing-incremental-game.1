// Things that last across New Winters: Snowflake Tokens + perks, achievements, lifetime stats,
// the daily challenge and unlocked hats. Kept in localStorage (separate from the world save,
// which New Winter wipes). "Reset save" wipes this too.
(function () {
  const C = SNOW.CONFIG, state = SNOW.state;
  const KEY = (SNOW.dev ? 'snowday-dev.' : '') + 'snowday-legacy-v1';

  const PERKS = [
    { id: 'pay',    icon: '💰', name: 'Snowflake Fortune', desc: lv => '+' + (lv * 10) + '% money from everything', max: 50, base: 5,  grow: 1.45 },
    { id: 'speed',  icon: '👢', name: 'Quick Feet',        desc: lv => '+' + (lv * 5) + '% walking and driving speed', max: 10, base: 6, grow: 1.6 },
    { id: 'start',  icon: '🏦', name: 'Head Start',        desc: lv => lv ? 'Start each winter with ' + SNOW.ui.fmt(START[lv]) : 'Start each winter with money in the bank', max: 6, base: 8, grow: 2.2 },
    { id: 'crew',   icon: '👷', name: 'Veteran Crew',      desc: lv => lv ? 'New crew start with a ' + SNOW.tool(CREW_TOOL[lv]).name : 'New crew start on a better machine', max: 4, base: 15, grow: 2 },
    { id: 'gadget', icon: '⚡', name: 'Tinkerer',          desc: lv => 'Gadgets recharge ' + (lv * 10) + '% faster', max: 5, base: 10, grow: 1.8 }
  ];
  const START = [0, 1000, 10000, 100000, 1e6, 1e7, 1e8];
  const CREW_TOOL = ['shovel', 'wide', 'sled', 'blower', 'atv'];

  // Hats you can unlock (default is the blue beanie)
  const HATS = { blue: { name: 'Blue beanie', color: 0x3fa2ff }, gold: { name: 'Golden beanie', color: 0xffc93c }, pink: { name: 'Honk-pink beanie', color: 0xff6fb5 },
    fire: { name: 'Flame beanie', color: 0xff6a2a }, white: { name: 'Yeti-fur beanie', color: 0xf4f8ff }, green: { name: 'Treasure-green beanie', color: 0x3fd06a },
    purple: { name: 'Winter-king beanie', color: 0x9b6bff }, black: { name: 'Night-shift beanie', color: 0x2b2f3a } };

  const fresh = () => ({ winters: 0, tokens: 0, tokensTotal: 0, perks: {}, ach: {}, hat: 'blue', fresh: false,
    stats: { clearedPrev: 0, earnedPrev: 0, honks: 0, gadgetUses: 0, treasures: 0, yetis: 0, snowballs: 0, golden: 0, events: 0, dailies: 0, bestCombo: 0 },
    daily: { day: '', kind: '', target: 0, base: 0, done: false, claimed: false } });
  let L = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && typeof raw === 'object') { const f = fresh(); L = Object.assign(f, raw); L.stats = Object.assign(f.stats, raw.stats || {}); L.daily = Object.assign(f.daily, raw.daily || {}); }
  } catch (e) { /* no storage: still playable, nothing carries over */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) { /* ignore */ } }

  // ---------- lifetime numbers ----------
  const S = () => SNOW.snow;
  function clearedNow() { return (S().totalBytes - S().leftBytes) * S().BYTE_M * C.tile * C.tile; } // m³ this winter
  const life = {
    cleared: () => L.stats.clearedPrev + clearedNow(),
    earned: () => L.stats.earnedPrev + state.totalEarned
  };
  function count(k, n) { L.stats[k] = (L.stats[k] || 0) + (n || 1); dirty = true; }
  let dirty = false;

  // ---------- perks ----------
  const lv = id => L.perks[id] | 0;
  const perkCost = p => Math.ceil(p.base * Math.pow(p.grow, lv(p.id)));
  function buyPerk(id) {
    const p = PERKS.find(x => x.id === id);
    if (!p || lv(id) >= p.max || L.tokens < perkCost(p)) return false;
    L.tokens -= perkCost(p);
    L.perks[id] = lv(id) + 1;
    persist();
    if (id === 'speed') SNOW.player.equipVisuals();
    return true;
  }

  // ---------- achievements: each one = +2% money forever; some unlock a hat ----------
  const fmt = v => SNOW.ui.fmt(v);
  const ACH = [
    { id: 'clear1',  icon: '❄️', name: 'First Flakes',     desc: 'Clear 10 m³ of snow',          prog: () => life.cleared() / 10 },
    { id: 'clear2',  icon: '⛄', name: 'Shovel Pro',       desc: 'Clear 2,000 m³ of snow',       prog: () => life.cleared() / 2000, hat: 'gold' },
    { id: 'clear3',  icon: '🏔️', name: 'Mountain Mover',   desc: 'Clear 100,000 m³ of snow',     prog: () => life.cleared() / 1e5 },
    { id: 'clear4',  icon: '🌍', name: 'Snow Eater',       desc: 'Clear 1,000,000 m³ of snow',   prog: () => life.cleared() / 1e6, hat: 'black' },
    { id: 'earn1',   icon: '💵', name: 'Pocket Money',     desc: 'Earn $1,000',                  prog: () => life.earned() / 1e3 },
    { id: 'earn2',   icon: '💰', name: 'Millionaire',      desc: 'Earn $1,000,000',              prog: () => life.earned() / 1e6 },
    { id: 'earn3',   icon: '🏦', name: 'Snow Tycoon',      desc: 'Earn $1,000,000,000',          prog: () => life.earned() / 1e9 },
    { id: 'honk',    icon: '📯', name: 'Honk Honk',        desc: 'Use the Air Horn 100 times',   prog: () => L.stats.honks / 100, hat: 'pink' },
    { id: 'gadget',  icon: '🧰', name: 'Gadgeteer',        desc: 'Own 4 gadgets',                prog: () => Object.keys(state.gadgets).length / 4 },
    { id: 'combo',   icon: '🔥', name: 'On Fire',          desc: 'Reach the top ×3 combo',        prog: () => L.stats.bestCombo / (C.combo.levels.length - 1), hat: 'fire' },
    { id: 'tr1',     icon: '🎁', name: 'Treasure Hunter',  desc: 'Find 10 buried treasures',     prog: () => L.stats.treasures / 10, hat: 'green' },
    { id: 'tr2',     icon: '🏆', name: 'Hoarder',          desc: 'Find 100 buried treasures',    prog: () => L.stats.treasures / 100 },
    { id: 'crew',    icon: '👷', name: 'Full Crew',        desc: 'Have 8 crew members',          prog: () => SNOW.staffCount('crew') / 8 },
    { id: 'blower',  icon: '🌀', name: 'Power Tools',      desc: 'Buy the Snow Blower',          prog: () => state.owned.blower ? 1 : 0 },
    { id: 'truck',   icon: '🚛', name: 'Big Rig',          desc: 'Buy the Plow Truck',           prog: () => state.owned.truck ? 1 : 0 },
    { id: 'flame',   icon: '🔥', name: 'Inferno',          desc: 'Buy the Inferno Flamethrower Truck', prog: () => state.owned.flame ? 1 : 0 },
    { id: 'town',    icon: '🏙️', name: 'Town Contractor',  desc: 'Win the Town Square contract',  prog: () => (state.open || 0) >= 4 ? 1 : 0 },
    { id: 'glacier', icon: '🧊', name: 'Across the River', desc: 'Win the Westbrook Village contract', prog: () => (state.open || 0) >= C.zones.length ? 1 : 0 },
    { id: 'yeti',    icon: '🦍', name: 'Yeti Wrangler',    desc: 'Catch the yeti 3 times',       prog: () => L.stats.yetis / 3, hat: 'white' },
    { id: 'balls',   icon: '⚪', name: 'Snowball Smasher', desc: 'Smash 25 giant snowballs',     prog: () => L.stats.snowballs / 25 },
    { id: 'golden',  icon: '🌟', name: 'Gold Rush',        desc: 'Clear golden snow in 5 events', prog: () => L.stats.golden / 5 },
    { id: 'daily',   icon: '📅', name: 'Regular',          desc: 'Complete 5 daily challenges',  prog: () => L.stats.dailies / 5 },
    { id: 'winter',  icon: '👑', name: 'New Winter',       desc: 'Start a New Winter',           prog: () => L.winters ? 1 : 0, hat: 'purple' },
    { id: 'won',     icon: '🏁', name: 'Clean Sweep',      desc: 'Clear the whole town',         prog: () => state.won ? 1 : 0 }
  ];
  const achCount = () => ACH.filter(a => L.ach[a.id]).length;
  const PER_ACH = 0.02;
  function checkAch() {
    ACH.forEach(a => {
      if (L.ach[a.id] || a.prog() < 1) return;
      L.ach[a.id] = true; dirty = true;
      SNOW.goals.achievement(a, a.hat ? HATS[a.hat] : null);
    });
  }

  // ---------- daily challenge (one per calendar day, sized to how far along you are) ----------
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const KINDS = {
    earn:     { text: t => 'Earn ' + fmt(t) + ' today',                     val: () => life.earned() },
    treasure: { text: t => 'Find ' + t + ' buried treasures',                val: () => L.stats.treasures },
    gadgets:  { text: t => 'Use gadgets ' + t + ' times',                    val: () => L.stats.gadgetUses },
    combo:    { text: () => 'Reach a ×2 combo',                              val: () => (SNOW.combo.level >= 3 ? 1 : 0), abs: true },
    event:    { text: t => 'Join ' + t + ' random events (golden snow, snowballs, the yeti…)', val: () => L.stats.events }
  };
  function newDaily() {
    const d = today();
    let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const kinds = Object.keys(KINDS).filter(k => k !== 'gadgets' || Object.keys(state.gadgets).length);
    const kind = kinds[h % kinds.length];
    const pm = Math.max(40, SNOW.quests.perMinute());
    const target = kind === 'earn' ? Math.round(pm * 12 / 10) * 10 : kind === 'treasure' ? 3 : kind === 'gadgets' ? 12 : kind === 'event' ? 2 : 1;
    L.daily = { day: d, kind, target, base: KINDS[kind].abs ? 0 : KINDS[kind].val(), done: false, claimed: false };
    persist();
  }
  function dailyProgress() {
    const D = L.daily, K = KINDS[D.kind]; if (!K) return 0;
    return Math.min(1, (K.val() - D.base) / D.target);
  }
  function dailyReward() { return Math.max(500, Math.round(SNOW.quests.perMinute() * 10)); }
  function claimDaily() {
    const D = L.daily;
    if (!D.done || D.claimed) return 0;
    D.claimed = true;
    const r = dailyReward();
    state.money += r; state.totalEarned += r; SNOW.finance.income('bonus', r);
    L.tokens += 2; L.tokensTotal += 2;
    count('dailies');
    persist();
    return r;
  }

  // ---------- New Winter ----------
  const PRESTIGE_OPEN = 4;   // available once Town Square's contract is won
  const canPrestige = () => (state.open || 0) >= PRESTIGE_OPEN;
  const tokensFor = () => Math.floor(Math.sqrt(state.totalEarned / 2000));
  function newWinter() {
    const gain = tokensFor();
    L.tokens += gain; L.tokensTotal += gain;
    L.winters++;
    L.stats.clearedPrev += clearedNow();
    L.stats.earnedPrev += state.totalEarned;
    L.fresh = true;
    persist();
    return SNOW.resetSave().then(() => location.reload());
  }
  // called after the world save loads: set up the first moments of a new winter
  let startedWinter = false;
  function afterLoad(hadSave) {
    if (L.fresh) {
      L.fresh = false;
      if (!hadSave) {
        startedWinter = true;
        state.money = START[lv('start')];
        state.tut = 99;
        state.unlocks = { upgrades: true, staff: true, gadgets: true };
        state.gadgets.horn = true;
        state.quests.gift = true;
        state.fin.told = true;          // they already know about fuel, wear and wages
      }
      persist();
    }
    if (L.daily.day !== today()) newDaily();
  }

  // ---------- per-frame (cheap; real work every 1 s) ----------
  let t = 0;
  function update(dt) {
    L.stats.bestCombo = Math.max(L.stats.bestCombo, SNOW.combo.level);
    t += dt;
    if (t < 1) return;
    t = 0;
    if (L.daily.day !== today()) newDaily();
    if (!L.daily.done && dailyProgress() >= 1) { L.daily.done = true; dirty = true; SNOW.ui.toast('📅 Daily challenge complete! Claim it in 🏆 Goals.', true); SNOW.audio.chime(); }
    checkAch();
    if (dirty) { dirty = false; persist(); }
  }

  SNOW.legacy = {
    PERKS, ACH, HATS, START, life, count, update, afterLoad, persist, buyPerk, perkCost, lv, achCount,
    canPrestige, tokensFor, newWinter, dailyProgress, dailyReward, claimDaily, KINDS, PRESTIGE_OPEN,
    get data() { return L; },
    get startedWinter() { return startedWinter; },
    payMult: () => (1 + lv('pay') * 0.10) * (1 + achCount() * PER_ACH),
    speedMult: () => 1 + lv('speed') * 0.05,
    cdMult: () => 1 - lv('gadget') * 0.10,
    crewTool: () => CREW_TOOL[lv('crew')],
    hatColor: () => (HATS[L.hat] || HATS.blue).color,
    setHat(id) { if (HATS[id]) { L.hat = id; persist(); SNOW.player.setHat(HATS[id].color); } },
    hatsOwned: () => ['blue'].concat(ACH.filter(a => a.hat && L.ach[a.id]).map(a => a.hat)),
    wipe() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  };
})();
