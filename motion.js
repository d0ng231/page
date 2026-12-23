// Only the surface moves. Text, focus rings and real link targets stay still.
(() => {
  const plain = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

  // Exact solution for an underdamped spring. Keep speed when the goal changes.
  function spring() {
    let value = 0, speed = 0;
    return {
      set(x) { value = x; speed = 0; },
      step(goal, dt, drag, frequency) {
        const x = value - goal, decay = Math.exp(-drag * dt);
        const sin = Math.sin(frequency * dt) / frequency, cos = Math.cos(frequency * dt);
        value = goal + decay * (x * cos + (speed + drag * x) * sin);
        speed = decay * (speed * cos - (speed * drag + (frequency ** 2 + drag ** 2) * x) * sin);
        if (Math.abs(value - goal) < .001 && Math.abs(speed) < .03) this.set(goal);
        return value;
      },
    };
  }

  function connectRow(row) {
    const nav = row.matches('nav');
    const links = [...row.querySelectorAll('a')];
    if (!links.length) return;
    const lens = document.createElement('span');
    lens.className = 'link-lens';
    lens.setAttribute('aria-hidden', 'true');
    const preview = document.createElement('span');
    preview.className = 'touch-preview';
    preview.setAttribute('aria-hidden', 'true');
    let previewDelay;
    const center = spring(), depth = spring(), strain = spring();
    let items, active, focused, press, sample, frame, last = 0, tapUntil = 0, dragged = false;
    let position = 0, start = 0, trace;

    function measure() {
      const host = row.getBoundingClientRect();
      start = host.left;
      items = links.map(link => {
        const b = link.getBoundingClientRect(), { paddingLeft, paddingRight } = getComputedStyle(link);
        // Centre on the words. On phones some links borrow touch area on one side only.
        const shift = (parseFloat(paddingLeft) - parseFloat(paddingRight)) / 2;
        return { link, x: b.left - host.left + b.width / 2 + shift, y: b.top - host.top + b.height / 2,
          width: b.width, box: b };
      });
    }
    // The header has no space above it. Use its empty leading edge instead.
    // Elsewhere keep a full fingertip between the magnified label and contact.
    function hidePreview() {
      clearTimeout(previewDelay);
      preview.removeAttribute('data-contact');
      preview.removeAttribute('data-visible');
    }
    function previewTouch(item, point) {
      if (!item || !point || !press?.touch) return hidePreview();
      if (nav) {
        const fraction = clamp((point.x - items[0].x) / (items.at(-1).x - items[0].x), 0, 1);
        row.style.setProperty('--touch-x', point.x + 'px');
        preview.style.setProperty('--shift', (fraction - .5) * 22 + 'px');
        preview.style.setProperty('--lift', Math.max(0, 20 - item.box.top - item.box.height / 2) + 'px');
        preview.style.setProperty('--shine', (22 + fraction * 56) + '%');
      } else {
        const { left, width, top } = item.box;
        const mid = left + width / 2;
        preview.style.left = item.x + clamp(mid, 49, innerWidth - 49) - mid + 'px';
        const below = top < 76;
        preview.classList.toggle('below', below);
        preview.style.setProperty('--lift', (below ? 60 + Math.max(0, point.dy) : -60 + Math.min(0, point.dy)) + 'px');
      }
      if (item !== active || !preview.isConnected) preview.textContent = item.link.firstChild.textContent.trim();
      if (!preview.isConnected) row.append(preview);
      // Never flash a label while the user is starting a vertical scroll.
      if (dragged) {
        clearTimeout(previewDelay);
        preview.setAttribute('data-visible', '');
      } else if (!preview.hasAttribute('data-contact')) {
        previewDelay = setTimeout(() => preview.setAttribute('data-visible', ''), 110);
      }
      preview.setAttribute('data-contact', '');
    }
    function reset() {
      cancelAnimationFrame(frame);
      active?.link.classList.remove('is-lit');
      frame = last = tapUntil = 0;
      active = focused = press = sample = items = trace = null;
      depth.set(0); strain.set(0);
      lens.remove();
      hidePreview();
      preview.remove();
      if (nav) row.style.removeProperty('--touch-x');
      row.classList.remove('has-lens');
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function draw(time) {
      frame = 0;
      render(Math.max(time, last));
    }
    function render(now) {
      const dt = Math.min(.064, (now - last) / 1000);
      last = now;
      const held = now < tapUntil;
      const target = active ? (press ? 1.17 : 1) : held ? 1 : 0;
      const lift = depth.step(target, dt, 26, 22);
      if (!target && !press && lift < .012) { reset(); return; }

      // The cursor owns the contact point. Only the rim trails the motion.
      const age = sample ? now - sample.time : Infinity;
      const direct = sample && (press || age < 48);
      const goal = active ? active.x + (sample ? 4 * Math.tanh((sample.raw - active.x) / 14) : 0) : position;
      if (direct) center.set(sample.x + sample.bias);
      const x = position = center.step(goal, direct ? 0 : dt, 36, 20);
      const flow = sample ? sample.flow * Math.exp(-age / 44) : 0;
      const shear = strain.step(flow, dt, 29, 24);
      const stretch = .175 * Math.abs(shear);
      const zoom = .8 + .2 * lift;
      const sx = zoom * (1 + stretch);
      const sy = (.74 + .26 * lift) / (1 + .85 * stretch);
      // Hold the last light and offset while the glass fades, and ease them with the press.
      if (sample) trace = { dy: sample.dy, y: sample.dy * (.09 + .53 * Math.max(0, lift - 1)),
        light: .5 + (sample.raw - x) / (sample.width * sx) };
      else if (active || !trace) trace = { dy: 0, y: 0, light: .32 };
      lens.style.opacity = clamp(lift, 0, 1);
      lens.style.transform = `translate3d(${x}px,${trace.y}px,0) translate(-50%, -50%) scale(${sx},${sy})`;
      lens.style.setProperty('--shine', clamp(trace.light + .16 * shear, .08, .92) * 100 + '%');
      lens.style.setProperty('--glance', trace.dy * .7 + '%');
      if (held || (direct && !press) || lift !== target || (active && !direct && x !== goal) ||
          Math.abs(flow) > .001 || Math.abs(shear) > .001) queue();
    }
    function select(item, point = null) {
      if (plain.matches) return;
      if (press?.touch || preview.isConnected) previewTouch(item, point);
      if (nav && item !== active) {
        active?.link.classList.remove('is-lit');
        item?.link.classList.add('is-lit');
      }
      active = item;
      sample = point;
      if (!item) {
        if (lens.isConnected) {
          if (!frame) last = performance.now();
          queue();
        }
        return;
      }
      const now = performance.now();
      if (!lens.isConnected) {
        center.set(item.x);
        row.append(lens);
        row.classList.add('has-lens');
        last = now - 24;
      } else if (!frame) last = now - 12;
      lens.style.top = item.y + 'px';
      lens.style.width = (point?.width ?? item.width) + 'px';
      render(now);
    }
    function point(event) {
      if (plain.matches || !event.isPrimary || (!press && (event.buttons || event.pointerType === 'touch'))) return;
      if (!items) measure();
      const first = items[0], end = items.at(-1);
      const px = event.clientX, py = event.clientY;
      if (press && nav && !dragged && event.type === 'pointermove' &&
          Math.abs(px - press.x) > Math.max(6, Math.abs(py - press.y))) {
        dragged = true;
        if (event.pointerType !== 'touch') row.setPointerCapture(event.pointerId);
      }
      if (px < first.box.left || px > end.box.right || py < first.box.top || py > first.box.bottom) {
        tapUntil = 0;
        if (sample || active !== focused) select(focused);
        return;
      }
      const raw = px - start;
      const right = items.find(i => i.x >= raw) || end;
      const left = items[Math.max(0, items.indexOf(right) - 1)];
      const u = clamp((raw - left.x) / (right.x - left.x || 1), 0, 1);
      // Interpolate the glass, never the hit boundary between unequal links.
      const item = press?.touch && !dragged ? press.origin : items.find(i => px < i.box.right) || end;
      if (press?.touch && !nav && (px < item.box.left || px > item.box.right)) {
        select(null);
        return;
      }
      const width = left.width + (right.width - left.width) * u * u * (3 - 2 * u);
      const edge = clamp(raw, first.x, end.x);
      const x = edge + 5 * Math.tanh((raw - edge) / 18);
      const time = performance.now();
      const elapsed = sample ? time - sample.time : Infinity;
      const flow = elapsed < 85 ? Math.tanh((x - sample.x) / Math.max(5, elapsed) / .82) : 0;
      // A press rests on its label. A move or drag resumes from there without a jump.
      const rest = item.x + 4 * Math.tanh((raw - item.x) / 14) - x;
      const bias = press && !dragged && (press.touch || !sample) ? rest
        : sample ? (position - sample.x) * Math.exp(-Math.abs(x - sample.x) / 9)
        : lens.isConnected ? position - x : 0;
      select(item, { raw, x, width, time, flow, bias, dy: py - item.box.top - item.box.height / 2 });
    }
    row.addEventListener('pointerenter', event => {
      if (!plain.matches && event.pointerType !== 'touch') { measure(); point(event); }
    });
    row.addEventListener('pointermove', point);
    row.addEventListener('pointerdown', event => {
      if (!event.isPrimary) return;
      dragged = false;
      if (plain.matches || event.button || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      const link = event.target.closest('a');
      if (!link) return;
      measure();
      press = { id: event.pointerId, x: event.clientX, y: event.clientY,
        touch: event.pointerType === 'touch', origin: items.find(item => item.link === link) };
      tapUntil = performance.now() + 75;
      point(event);
    });
    row.addEventListener('pointerup', event => {
      if (press?.id !== event.pointerId) return;
      point(event);
      const link = sample && active?.link;
      if (nav && press.touch && !link) dragged = true;
      press = null;
      if (event.pointerType === 'touch' || dragged) select(focused);
      else queue();
      if (dragged && link) link.click();
    });
    if (nav) {
      // A horizontal scrub commits once, on release inside this row only.
      window.addEventListener('pointerdown', event => {
        if (press?.touch && event.pointerType === 'touch' && !event.isPrimary) {
          dragged = true;
          reset();
        }
      }, true);
      window.addEventListener('keydown', event => {
        if (press && event.key === 'Escape') {
          dragged = true;
          reset();
        }
      });
      row.addEventListener('dragstart', event => { if (press) event.preventDefault(); });
      row.addEventListener('click', event => {
        // Firefox reports a click count for Enter too, but no pointer type.
        if (dragged && event.isTrusted && (event.pointerType ?? event.detail)) event.preventDefault();
      }, true);
    }
    row.addEventListener('pointerleave', event => {
      if (!event.isPrimary) return;
      if (!dragged) press = null;
      if (!press) { items = null; select(focused); }
    });
    row.addEventListener('pointercancel', reset);
    row.addEventListener('contextmenu', () => { if (press) reset(); });
    row.addEventListener('lostpointercapture', event => {
      if (press?.id === event.pointerId && !row.hasPointerCapture(event.pointerId)) reset();
    });
    function focus(link) {
      measure();
      focused = items.find(i => i.link === link);
      select(focused);
    }
    row.addEventListener('focusin', e => { if (e.target.matches('a:focus-visible')) focus(e.target); });
    row.addEventListener('focusout', () => {
      focused = null;
      if (!sample) select(null);
    });
    window.addEventListener('blur', reset);
    // The row moves under a resting pointer. Measure again on its next move.
    window.addEventListener('scroll', () => { if (!press) items = null; }, { passive: true });
    window.addEventListener('resize', () => {
      reset();
      if (row.querySelector(':focus-visible')) focus(document.activeElement);
    });
    plain.addEventListener('change', () => {
      reset();
      if (!plain.matches && row.querySelector(':focus-visible')) focus(document.activeElement);
    });
  }
  document.querySelectorAll('.site-header nav, .intro-links, .work-meta .links').forEach(connectRow);
  function connectControl(control) {
    let release, touchId;
    function reflect(event) {
      if (plain.matches || !event.isPrimary || (event.pointerType === 'touch' && event.pointerId !== touchId)) return;
      const box = control.getBoundingClientRect();
      if (event.pointerType === 'touch' && (event.clientX < box.left - 10 || event.clientX > box.right + 10 ||
          event.clientY < box.top - 10 || event.clientY > box.bottom + 10)) return clear();
      const ratio = clamp((event.clientX - box.left) / box.width, 0, 1);
      const height = clamp((event.clientY - box.top) / box.height, 0, 1);
      control.style.setProperty('--shine', (15 + ratio * 70) + '%');
      control.style.setProperty('--glance', (height * 20 - 10) + '%');
    }
    function clear() {
      clearTimeout(release);
      touchId = null;
      control.removeAttribute('data-pressed');
    }
    control.addEventListener('pointermove', reflect);
    control.addEventListener('pointerdown', event => {
      if (plain.matches || !event.isPrimary || event.button) return;
      if (event.pointerType === 'touch') {
        clearTimeout(release);
        touchId = event.pointerId;
        control.setAttribute('data-pressed', '');
      }
      reflect(event);
    });
    control.addEventListener('pointerup', event => {
      if (touchId !== event.pointerId) return;
      touchId = null;
      // Hold through a long press and let even a quick tap finish catching the light.
      clearTimeout(release);
      release = setTimeout(clear, 85);
    });
    control.addEventListener('pointercancel', clear);
    control.addEventListener('lostpointercapture', event => { if (event.pointerId === touchId) clear(); });
    control.addEventListener('contextmenu', clear);
    window.addEventListener('blur', clear);
    plain.addEventListener('change', clear);
    control.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') clear();
    });
  }
  document.querySelectorAll('.theme-toggle, .lightbox-close, .demo-link, .more-background > summary, .gallery-summary, .back-top')
    .forEach(connectControl);
})();
