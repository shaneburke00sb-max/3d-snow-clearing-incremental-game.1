// Guided start for new players: a few short tips with a bouncing arrow at the thing to press.
// Steps: move → combo → buy the shovel → treasure → messages → try the first gadget. Skipped for saves from before it existed.
(function () {
  const state = SNOW.state;
  const $ = id => document.getElementById(id);
  const bubble = $('tut'), textEl = $('tut-text');
  let stepT = 0, shownStep = -1, target = null;

  const STEPS = [
    { // 0: move
      text: () => (matchMedia('(pointer: coarse)').matches ? '<b>Drag your finger</b>' : 'Use <b>WASD</b> / arrow keys or <b>hold the mouse</b>') + ' to walk into the snow and clear it!',
      done: () => state.totalEarned >= 3
    },
    { // 1: combo
      text: () => 'Nice! Keep clearing <b>without stopping</b> to build a <b>combo</b> 🔥 and earn more.',
      target: () => $('combo'), done: () => SNOW.combo.level >= 1, timeout: 20
    },
    { // 2: shop (waits until you can afford the shovel)
      wait: () => state.money >= C().tools[1].price || state.owned.shovel,
      text: () => $('shop').hidden ? 'You can afford a <b>Hand Shovel</b>! Open the <b>Shop</b>.' : 'Buy the <b>Hand Shovel</b>: it clears more snow at once.',
      target: () => $('shop').hidden ? $('shop-btn') : document.querySelector('#shop-list .row-item:nth-child(2) button'),
      done: () => !!state.owned.shovel
    },
    { // 3: treasure
      text: () => 'Treasure is buried in the snow! Dig where it <b>sparkles gold</b> ✨',
      done: () => SNOW.treasures.foundCount > 0, timeout: 14
    },
    { // 4: messages (waits for the first message)
      wait: () => !$('msg-badge').hidden,
      text: () => 'You\'ve got a <b>message</b>! Townspeople pay you for jobs.',
      target: () => $('msg-btn'), done: () => !$('messages').hidden
    },
    { // 5: first gadget (Uncle Gus's present)
      wait: () => !!state.gadgets.horn && $('messages').hidden && $('shop').hidden,
      text: () => 'Try your new <b>Air Horn</b>! ' + (matchMedia('(pointer: coarse)').matches ? 'Tap <b>📯</b>' : 'Click <b>📯</b> or press <b>1</b>') + ' to blast the snow away.',
      target: () => SNOW.gadgets.button('horn'), done: () => SNOW.gadgets.cooldown('horn') > 0, timeout: 30
    }
  ];
  const C = () => SNOW.CONFIG;

  function place() {
    if (!target) { bubble.classList.add('free'); bubble.style.left = ''; bubble.style.top = ''; return; }
    bubble.classList.remove('free');
    const r = target.getBoundingClientRect(), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    // above the target if there's room, otherwise below; kept on screen
    let top = r.top - bh - 22, below = false;
    if (top < 70) { top = r.bottom + 22; below = true; }
    let left = r.left + r.width / 2 - bw / 2;
    left = Math.max(8, Math.min(window.innerWidth - bw - 8, left));
    bubble.style.left = left + 'px'; bubble.style.top = top + 'px';
    bubble.classList.toggle('below', below);
    bubble.style.setProperty('--ax', (r.left + r.width / 2 - left) + 'px');
  }

  function update(dt) {
    const s = state.tut;
    if (s == null || s >= STEPS.length) { hide(); return; }
    const st = STEPS[s];
    // skip ahead if this step is already done
    if (st.done()) { next(); return; }
    if (st.wait && !st.wait()) { hide(); return; }
    stepT += dt;
    if (st.timeout && stepT > st.timeout) { next(); return; }
    const html = st.text();
    if (shownStep !== s || textEl.innerHTML !== html) { textEl.innerHTML = html; shownStep = s; }
    const t = st.target ? st.target() : null;
    if (t !== target) {
      if (target) target.classList.remove('tut-target');
      target = t;
      if (target) target.classList.add('tut-target');
    }
    bubble.hidden = false;
    place();
    if (s === 0) $('hint').hidden = true; // the tip replaces the old hint
  }
  function next() { state.tut++; stepT = 0; hide(); }
  function hide() {
    bubble.hidden = true;
    if (target) { target.classList.remove('tut-target'); target = null; }
  }

  SNOW.tutorial = { update };
})();
