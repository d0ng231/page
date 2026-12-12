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
    const center = spring(), depth = spring(), strain = spring();
    let items, active, focused, press, sample, frame, last = 0, tapUntil = 0, dragged = false;
    let position = 0;

    function measure() {
      const host = row.getBoundingClientRect();
      items = links.map(link => {
        const b = link.getBoundingClientRect();
        return { link, x: b.left - host.left + b.width / 2, y: b.top - host.top + b.height / 2,
          width: b.width, box: b };
      });
    }
    function reset() {
      cancelAnimationFrame(frame);
      active?.link.classList.remove('is-lit');
      frame = last = tapUntil = 0;
      active = focused = press = sample = items = null;
      depth.set(0); strain.set(0);
      lens.remove();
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
      const target = press ? 1.21 : active || held ? 1 : 0;
      const lift = depth.step(target, dt, 26, 22);
      if (!target && lift < .012) { reset(); return; }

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
      const offsetY = sample ? sample.dy * (press ? .18 : .09) : 0;
      const light = sample ? .5 + (sample.raw - x) / (sample.width * sx) : .32;
      lens.style.opacity = clamp(lift, 0, 1);
      lens.style.transform = `translate3d(${x}px,${offsetY}px,0) translate(-50%, -50%) scale(${sx},${sy})`;
      lens.style.setProperty('--shine', clamp(light + .16 * shear, .08, .92) * 100 + '%');
      lens.style.setProperty('--glance', (sample?.dy ?? 0) * .7 + '%');
      if (held || (direct && !press) || lift !== target || (active && !direct && x !== goal) ||
          Math.abs(flow) > .001 || Math.abs(shear) > .001) queue();
    }
    function select(item, point = null) {
      if (plain.matches) return;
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
        if (sample || active !== focused) select(focused);
        return;
      }
      const raw = px - first.box.left + first.x - first.box.width / 2;
      const right = items.find(i => i.x >= raw) || end;
      const left = items[Math.max(0, items.indexOf(right) - 1)];
      const u = clamp((raw - left.x) / (right.x - left.x || 1), 0, 1);
      const item = u < .5 ? left : right;
      const width = left.width + (right.width - left.width) * u * u * (3 - 2 * u);
      const edge = clamp(raw, first.x, end.x);
      const x = edge + 5 * Math.tanh((raw - edge) / 18);
      const time = performance.now();
      const elapsed = sample ? time - sample.time : Infinity;
      const flow = elapsed < 85 ? Math.tanh((x - sample.x) / Math.max(5, elapsed) / .82) : 0;
      // Resume from the resting position without a jump on a one-pixel move.
      const bias = sample && !press ? (position - sample.x) * Math.exp(-Math.abs(x - sample.x) / 9) : 0;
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
      if (!event.target.closest('a')) return;
      measure();
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      tapUntil = performance.now() + 75;
      point(event);
    });
    row.addEventListener('pointerup', event => {
      if (press?.id !== event.pointerId) return;
      point(event);
      const link = sample && active?.link;
      press = null;
      if (event.pointerType === 'touch' || dragged) select(focused);
      else queue();
      if (dragged && link) link.click();
    });
    if (nav) {
      // A horizontal scrub commits once, on release inside this row only.
      window.addEventListener('keydown', event => {
        if (press && event.key === 'Escape') {
          dragged = true;
          reset();
        }
      });
      row.addEventListener('dragstart', event => { if (press) event.preventDefault(); });
      row.addEventListener('click', event => {
        if (dragged && event.isTrusted && event.detail) event.preventDefault();
      }, true);
    }
    row.addEventListener('pointerleave', () => {
      if (!dragged) press = null;
      if (!press) { items = null; select(focused); }
    });
    row.addEventListener('pointercancel', reset);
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
    let release;
    function reflect(event) {
      if (plain.matches) return;
      const box = control.getBoundingClientRect();
      const ratio = clamp((event.clientX - box.left) / box.width, 0, 1);
      const height = clamp((event.clientY - box.top) / box.height, 0, 1);
      control.style.setProperty('--shine', (15 + ratio * 70) + '%');
      control.style.setProperty('--glance', (height * 20 - 10) + '%');
    }
    function clear() {
      clearTimeout(release);
      control.removeAttribute('data-pressed');
      control.style.removeProperty('--shine');
      control.style.removeProperty('--glance');
    }
    control.addEventListener('pointermove', reflect);
    control.addEventListener('pointerdown', event => {
      if (plain.matches || !event.isPrimary || event.button) return;
      reflect(event);
      if (event.pointerType !== 'touch') return;
      // Keep quick taps visible without delaying navigation or the native click.
      control.setAttribute('data-pressed', '');
      clearTimeout(release);
      release = setTimeout(clear, 150);
    });
    control.addEventListener('pointercancel', clear);
    control.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') clear();
    });
  }
  document.querySelectorAll('.theme-toggle, .demo-link, .more-background > summary, .gallery-summary, .back-top')
    .forEach(connectControl);
})();
