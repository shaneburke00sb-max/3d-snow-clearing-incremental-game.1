// Gradual unlocks: Shop tabs, specialist roles and gadgets appear one at a time, when they become useful,
// instead of everything being on show from the first second. Saves from before this existed see everything.
(function () {
  const C = SNOW.CONFIG, state = SNOW.state;
  const $ = id => document.getElementById(id);

  const TABS = {
    staff:    { tab: 'workers',  name: 'Staff',    when: () => SNOW.quests.story >= 2 || state.staff.length > 0 },
    upgrades: { tab: 'upgrades', name: 'Upgrades', when: () => !!state.owned.wide || SNOW.quests.story >= 4 || Object.keys(state.toolUp).length > 0 },
    gadgets:  { tab: 'gadgets',  name: 'Gadgets',  when: () => Object.keys(state.gadgets).length > 0 }
  };
  // Specialists: each shows up once it makes sense (a hired role always stays)
  const ROLES = {
    hunter:   { when: () => SNOW.treasures.foundCount >= 2,                         hint: 'Find 2 buried treasures to meet them' },
    scout:    { when: () => SNOW.staffCount('hunter') > 0 || SNOW.treasures.foundCount >= 5, hint: 'Hire a Treasure Hunter (or find 5 treasures)' },
    mechanic: { when: () => !!state.owned.atv,                                       hint: 'Buy the ATV Plow to meet them' },
    agent:    { when: () => (state.open || 0) >= 3,                                  hint: 'Win the Frozen Park contract to meet them' },
    foreman:  { when: () => SNOW.staffCount('crew') >= 3,                           hint: 'Hire 3 crew members to meet them' }
  };
  function role(id) { const r = ROLES[id]; return !r || SNOW.staffCount(id) > 0 || r.when(); }
  function roleHint(id) { return ROLES[id] ? ROLES[id].hint : ''; }
  // Gadgets tab: the ones you own plus the next two to buy
  function gadgetShown(g) {
    if (state.gadgets[g.id]) return true;
    const next = C.gadgets.filter(x => !state.gadgets[x.id]).slice(0, 2);
    return next.includes(g);
  }

  function apply() {
    Object.keys(TABS).forEach(k => {
      const b = document.querySelector('#shop .tabs button[data-tab="' + TABS[k].tab + '"]');
      if (b) b.hidden = !state.unlocks[k];
    });
  }
  function unlock(k) {
    if (state.unlocks[k]) return;
    state.unlocks[k] = true;
    apply();
    const b = document.querySelector('#shop .tabs button[data-tab="' + TABS[k].tab + '"]');
    if (b) b.classList.add('new');
    $('shop-btn').classList.add('new');
    SNOW.ui.toast('🆕 New in the Shop: ' + TABS[k].name + '!', true);
    SNOW.audio.chime();
    SNOW.save();
  }

  let t = 0, roleSeen = null;
  function update(dt) {
    t += dt;
    if (t < 0.5) return;
    t = 0;
    Object.keys(TABS).forEach(k => { if (!state.unlocks[k] && TABS[k].when()) unlock(k); });
    // announce a newly met specialist (only once the Staff tab exists)
    const met = C.staff.roles.filter(r => role(r.id)).map(r => r.id).join();
    if (roleSeen !== null && met !== roleSeen && state.unlocks.staff) {
      const fresh = C.staff.roles.find(r => role(r.id) && !roleSeen.split(',').includes(r.id));
      if (fresh) {
        SNOW.ui.toast('🆕 New specialist for hire: ' + fresh.icon + ' ' + fresh.name + '!', true);
        const b = document.querySelector('#shop .tabs button[data-tab="workers"]');
        if (b) b.classList.add('new');
        $('shop-btn').classList.add('new');
      }
    }
    roleSeen = met;
  }

  SNOW.unlocks = { update, apply, unlock, role, roleHint, gadgetShown };
})();
