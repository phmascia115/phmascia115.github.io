/* Intro: attach both electrodes to the heart to "shock" it back to life and enter the site. */
(function () {
  const root = document.documentElement;
  const intro = document.getElementById('intro');
  if (!intro || !root.classList.contains('intro-on')) {
    if (intro) intro.remove();
    return;
  }

  const heart = intro.querySelector('.intro-heart');
  const nodes = Array.from(intro.querySelectorAll('.intro-node'));
  const electrodes = Array.from(intro.querySelectorAll('.intro-electrode'));
  const wires = {
    pos: intro.querySelector('.wire-pos'),
    neg: intro.querySelector('.wire-neg'),
  };
  const status = intro.querySelector('.intro-status');
  const ecg = intro.querySelector('.intro-ecg path');
  const skip = intro.querySelector('.intro-skip');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SNAP = 52; // px: how close an electrode must be dropped to a node
  // Which electrode each stimulation site takes (ECG Lead II: − at the SA node, + at the apex).
  const ACCEPTS = { sa: 'neg', apex: 'pos' };
  const accepts = (node) => ACCEPTS[node.dataset.node];

  // Preload the beating heart so it starts the instant the shock lands.
  const beating = new Image();
  beating.src = heart.dataset.beating;

  // Each lead: where its wire comes from, where it is now, what it is attached to.
  const leads = electrodes.map((el) => ({
    el,
    key: el.dataset.lead,
    side: el.dataset.lead === 'neg' ? 0.18 : 0.82, // − starts under the SA node, + under the apex
    pos: null,          // {fx, fy} as a fraction of the viewport, once moved
    node: null,         // attached node element
  }));

  let done = true;   // locked until the power-on sequence finishes
  let rise = reduceMotion ? 0 : 1; // 1 = electrodes below the screen, 0 = in place

  function center(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function anchor(lead) {
    return { x: window.innerWidth * lead.side, y: window.innerHeight + 30 };
  }

  function restPoint(lead) {
    return { x: window.innerWidth * lead.side, y: window.innerHeight - 70 + rise * 180 };
  }

  function currentPoint(lead) {
    if (lead.node) return center(lead.node);
    if (lead.pos) return { x: lead.pos.fx * window.innerWidth, y: lead.pos.fy * window.innerHeight };
    return restPoint(lead);
  }

  function draw(lead, p) {
    p = p || currentPoint(lead);
    lead.el.style.left = p.x + 'px';
    lead.el.style.top = p.y + 'px';
    const a = anchor(lead);
    const sag = Math.max(80, Math.abs(a.y - p.y) * 0.5);
    wires[lead.key].setAttribute(
      'd',
      `M ${a.x} ${a.y} C ${a.x} ${a.y - sag}, ${p.x} ${p.y + sag}, ${p.x} ${p.y}`
    );
  }

  function drawAll() { leads.forEach((l) => draw(l)); }

  function freeNodes() {
    return nodes.filter((n) => !leads.some((l) => l.node === n));
  }

  function nearestFree(p, maxDist) {
    let best = null;
    let bestD = maxDist;
    freeNodes().forEach((n) => {
      const c = center(n);
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d <= bestD) { best = n; bestD = d; }
    });
    return best;
  }

  function attach(lead, node) {
    lead.node = node;
    node.classList.add('is-attached');
    node.classList.remove('is-hot');
    lead.el.classList.add('is-attached');
    lead.el.setAttribute('aria-disabled', 'true');
    lead.el.setAttribute('aria-label', `${lead.key === 'pos' ? 'Positive' : 'Negative'} electrode, attached to ${node.dataset.name}`);
    draw(lead);
    const count = leads.filter((l) => l.node).length;
    if (count === 1) {
      status.textContent = '1 / 2 leads attached. One more.';
    } else {
      shock();
    }
  }

  // ---- Dragging (mouse, touch and pen) ----
  leads.forEach((lead) => {
    const el = lead.el;
    let dragging = false;
    let moved = false;

    el.addEventListener('pointerdown', (e) => {
      if (lead.node || done) return;
      dragging = true;
      moved = false;
      el.setPointerCapture(e.pointerId);
      el.classList.remove('is-returning');
      el.classList.add('is-dragging');
      e.preventDefault();
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      moved = true;
      const p = {
        x: Math.min(Math.max(e.clientX, 10), window.innerWidth - 10),
        y: Math.min(Math.max(e.clientY, 10), window.innerHeight - 10),
      };
      lead.pos = { fx: p.x / window.innerWidth, fy: p.y / window.innerHeight };
      draw(lead, p);
      const hot = nearestFree(p, SNAP);
      nodes.forEach((n) => n.classList.toggle('is-hot', n === hot));
    });

    function release() {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      nodes.forEach((n) => n.classList.remove('is-hot'));
      const node = nearestFree(currentPoint(lead), SNAP);
      if (node && accepts(node) === lead.key) {
        attach(lead, node);
      } else if (node) {
        reject(lead, node);
      } else if (moved) {
        // Dropped somewhere else: let the lead fall back to its resting spot.
        lead.pos = null;
        el.classList.add('is-returning');
        animateWireBack(lead);
      }
    }
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);

    // Keyboard: Enter/Space on an electrode clips it to its correct node.
    el.addEventListener('click', (e) => {
      if (e.detail !== 0 || lead.node || done) return;
      const node = freeNodes().find((n) => accepts(n) === lead.key);
      if (node) attach(lead, node);
    });
  });

  // Wrong polarity: the node sparks, the heart twitches and the lead springs back.
  function reject(lead, node) {
    status.textContent = `Wrong spot for the ${lead.key === 'pos' ? 'positive' : 'negative'} electrode. Try the other one.`;
    node.classList.remove('is-wrong');
    node.getBoundingClientRect(); // restart the flash if it is already running
    node.classList.add('is-wrong');
    setTimeout(() => node.classList.remove('is-wrong'), 600);
    lead.el.classList.add('is-rejected');
    setTimeout(() => lead.el.classList.remove('is-rejected'), 500);

    if (!reduceMotion) {
      const c = center(node);
      for (let i = 0; i < 9; i++) {
        const spark = document.createElement('span');
        spark.className = 'intro-spark';
        const angle = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
        const dist = 42 + Math.random() * 34;
        spark.style.left = c.x + 'px';
        spark.style.top = c.y + 'px';
        spark.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
        spark.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
        spark.style.setProperty('--rot', (angle * 180) / Math.PI + 'deg');
        intro.appendChild(spark);
        setTimeout(() => spark.remove(), 500);
      }
      intro.classList.remove('is-twitch');
      intro.getBoundingClientRect();
      intro.classList.add('is-twitch');
      setTimeout(() => intro.classList.remove('is-twitch'), 300);
    }

    // Hold a beat on the node so the spark reads, then spring back.
    draw(lead, center(node));
    setTimeout(() => {
      if (lead.node) return;
      lead.pos = null;
      lead.el.classList.add('is-returning');
      animateWireBack(lead);
    }, reduceMotion ? 0 : 260);
  }

  function animateWireBack(lead) {
    const start = performance.now();
    const from = center(lead.el);
    function step(t) {
      const k = Math.min((t - start) / 450, 1);
      const to = restPoint(lead);
      const ease = 1 - Math.pow(1 - k, 3);
      const p = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease };
      draw(lead, p);
      if (k < 1 && !lead.node && !lead.pos) requestAnimationFrame(step);
      else lead.el.classList.remove('is-returning');
    }
    requestAnimationFrame(step);
  }

  // ---- ECG trace ----
  function ecgPath(beats) {
    const W = 600, base = 40;
    if (!beats) return `M 0 ${base} H ${W}`;
    const w = W / beats;
    let d = `M 0 ${base}`;
    for (let i = 0; i < beats; i++) {
      const x = i * w, s = w / 200;
      d += ` L ${x + 40 * s} ${base}` +
        ` Q ${x + 50 * s} ${base - 9} ${x + 60 * s} ${base}` +   // P wave
        ` L ${x + 75 * s} ${base} L ${x + 80 * s} ${base + 6}` + // Q
        ` L ${x + 88 * s} ${base - 36} L ${x + 96 * s} ${base + 20}` + // R, S
        ` L ${x + 102 * s} ${base} L ${x + 125 * s} ${base}` +
        ` Q ${x + 140 * s} ${base - 15} ${x + 155 * s} ${base}` + // T wave
        ` L ${x + w} ${base}`;
    }
    return d;
  }

  const SWEEP = 1600; // ms for one pass of the trace across the monitor
  const SWEEPS = 2;    // passes before the site appears

  function drawRhythm() {
    // About one beat per 180px of monitor, so beats keep their shape on a narrow strip.
    const px = parseFloat(ecg.ownerSVGElement.style.width) || ecg.ownerSVGElement.getBoundingClientRect().width;
    ecg.setAttribute('d', ecgPath(Math.max(1, Math.min(3, Math.round(px / 180)))));
    if (reduceMotion) return;
    const len = ecg.getTotalLength();
    ecg.style.strokeDasharray = len;
    let pass = 0;
    (function sweep() {
      ecg.style.transition = 'none';
      ecg.style.strokeDashoffset = len;
      ecg.getBoundingClientRect(); // commit the start state before transitioning
      ecg.style.transition = `stroke-dashoffset ${SWEEP}ms linear`;
      ecg.style.strokeDashoffset = '0';
      if (++pass < SWEEPS) setTimeout(sweep, SWEEP + 150);
    })();
  }


  // ---- Shock, revive, enter ----
  // Once both leads are on, fit the monitor trace into the gap between the two wires.
  function fitEcg() {
    const svg = ecg.ownerSVGElement;
    svg.style.transition = 'none';
    svg.style.width = '';
    svg.style.transform = '';
    if (!leads.every((l) => l.node)) return;
    const full = svg.getBoundingClientRect();
    const cx = full.left + full.width / 2;
    const top = full.top - 8, bottom = full.bottom + 8;
    const GAP = 18;
    let left = full.left - GAP, right = full.right + GAP;
    Object.values(wires).forEach((w) => {
      const len = w.getTotalLength();
      for (let i = 0; i <= 160; i++) {
        const pt = w.getPointAtLength((len * i) / 160);
        if (pt.y < top || pt.y > bottom) continue;
        if (pt.x < cx) left = Math.max(left, pt.x);
        else right = Math.min(right, pt.x);
      }
    });
    const width = Math.max(120, Math.floor(right - left - GAP * 2));
    if (width >= full.width) return;
    const shift = Math.round((left + right) / 2 - cx);
    svg.style.width = full.width + 'px';
    svg.getBoundingClientRect(); // commit the full width so the shrink animates
    svg.style.transition = reduceMotion ? 'none' : 'width 0.5s ease, transform 0.5s ease';
    svg.style.width = width + 'px';
    svg.style.transform = `translateX(${shift}px)`;
  }

  function shock() {
    done = true;
    // Charging… → Clear! (hands off) → shock → rhythm.
    const CHARGE = reduceMotion ? 500 : 900;  // "Charging…" on its own
    const CLEAR = reduceMotion ? 500 : 700;   // "Clear!" before the jolt lands
    status.textContent = 'Charging…';
    fitEcg();
    intro.classList.add('is-charging');
    setTimeout(() => {
      status.textContent = 'Clear!';
      intro.classList.add('is-clear');
      setTimeout(() => {
        intro.classList.add('is-shocking');
        setTimeout(() => {
          heart.src = beating.src;
          heart.alt = 'Illustration of a beating heart';
          intro.classList.add('is-alive');
          intro.classList.remove('is-charging', 'is-clear', 'is-shocking');
          status.textContent = 'Sinus rhythm restored. Welcome in.';
          drawRhythm();
          setTimeout(() => finish(true), reduceMotion ? 1200 : SWEEPS * (SWEEP + 150) + 400);
        }, 450);
      }, CLEAR);
    }, CHARGE);
  }


  function finish(fly) {
    try { sessionStorage.setItem('introSeen', '1'); } catch (e) { /* private mode */ }
    if (fly && !reduceMotion) flyHeart();
    intro.classList.add('is-leaving');
    setTimeout(() => {
      root.classList.remove('intro-on');
      intro.remove();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onKey);
    }, reduceMotion ? 50 : 800);
  }

  // Carry the beating heart from the middle of the intro to its spot in the hero.
  function flyHeart() {
    const target = document.querySelector('.hero-visual .heart-gif');
    if (!target) return;
    const from = heart.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    if (!to.width || to.bottom < 0 || to.top > window.innerHeight) return; // not on screen

    const flyer = heart.cloneNode();
    flyer.className = 'intro-flyer';
    flyer.alt = '';
    flyer.setAttribute('aria-hidden', 'true');
    Object.assign(flyer.style, {
      left: from.left + 'px',
      top: from.top + 'px',
      width: from.width + 'px',
      height: from.height + 'px',
    });
    document.body.appendChild(flyer);
    heart.style.visibility = 'hidden';
    target.style.visibility = 'hidden';

    flyer.getBoundingClientRect(); // commit the start position before moving
    const scale = to.width / from.width;
    flyer.style.transform =
      `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`;

    let landed = false;
    function land() {
      if (landed) return;
      landed = true;
      target.style.visibility = '';
      flyer.style.opacity = '0';
      setTimeout(() => flyer.remove(), 250);
    }
    flyer.addEventListener('transitionend', land, { once: true });
    setTimeout(land, 1400); // in case transitionend never fires
  }


  function onKey(e) {
    if (e.key === 'Escape') finish(false);
  }

  skip.addEventListener('click', () => { done = true; finish(false); });
  document.addEventListener('keydown', onKey);
  function onResize() { drawAll(); fitEcg(); }
  window.addEventListener('resize', onResize);

  // ---- Power-on: flatline draws in, heart pulls back into focus, nodes appear, leads rise ----
  function powerOn() {
    ecg.setAttribute('d', ecgPath(0));
    drawAll();
    if (reduceMotion) {
      intro.classList.remove('is-booting');
      intro.classList.add('is-ready');
      done = false;
      return;
    }
    // Flatline traces across like a monitor switching on.
    const len = ecg.getTotalLength();
    ecg.style.strokeDasharray = len;
    ecg.style.strokeDashoffset = len;
    ecg.getBoundingClientRect();
    ecg.style.transition = 'stroke-dashoffset 1.1s ease-out';
    ecg.style.strokeDashoffset = '0';

    // Heart and nodes (their delays live in intro.css).
    requestAnimationFrame(() => intro.classList.remove('is-booting'));

    // Electrodes rise from below once the scene is set.
    setTimeout(() => {
      const start = performance.now();
      (function step(t) {
        const k = Math.min((t - start) / 700, 1);
        rise = Math.pow(1 - k, 3);
        drawAll();
        if (k < 1) requestAnimationFrame(step);
        else if (intro.isConnected) {
          ecg.style.strokeDasharray = '';
          ecg.style.transition = '';
          intro.classList.add('is-ready');
          done = false;
        }
      })(start);
    }, 1700);
  }

  // Wait for the still heart so wires and nodes line up with it.
  if (heart.complete) powerOn();
  else heart.addEventListener('load', powerOn, { once: true });
})();
