// One moving reflection per row of links. The links themselves never move.
(() => {
  const plain = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

  function connectRow(row) {
    const primary = row.matches('nav');
    const lens = document.createElement('span');
    lens.className = 'link-lens';
    lens.setAttribute('aria-hidden', 'true');
    let hovered, focused, pressed, active, frame, previous = 0, holdUntil = 0;
    let center = 0, velocity = 0, width = 0, depth = 0, speed = 0, light = .32;
    let goalX, goalWidth, goalLight = .32;

    function queue() {
      if (!frame && !plain.matches) frame = requestAnimationFrame(paint);
    }
    function clear() {
      cancelAnimationFrame(frame);
      frame = previous = holdUntil = depth = speed = velocity = 0;
      goalLight = light = .32;
      hovered = focused = pressed = active = null;
      lens.remove();
      row.classList.remove('has-lens');
    }
    function measure() {
      if (!active) return;
      const box = active.getBoundingClientRect();
      const host = row.getBoundingClientRect();
      goalX = box.left - host.left + box.width / 2;
      goalWidth = box.width + (primary ? 6 : 16);
      lens.style.top = (box.top - host.top + box.height / 2) + 'px';
    }
    function select() {
      if (plain.matches) return;
      const next = pressed || hovered || focused;
      if (next === active) { if (next) queue(); return; }
      active = next;
      if (active) {
        measure();
        if (!lens.isConnected) {
          center = goalX;
          width = goalWidth;
          row.append(lens);
          row.classList.add('has-lens');
          // Paint the first hint in the input event, then hand off to the spring.
          const now = performance.now();
          previous = now - 24;
          paint(now);
          return;
        }
      }
      queue();
    }
    function paint(now) {
      frame = 0;
      const dt = Math.min(32, Math.max(0, now - previous));
      previous = now;
      // A short tap can finish before the first rendered frame.
      const held = now < holdUntil;
      const goalDepth = pressed ? 1.28 : active || held ? 1 : 0;
      // Integrate in small steps so a fast reversal retains the lens's momentum.
      for (let left = dt; left > 0; left -= 8) {
        const t = Math.min(left, 8) / 1000;
        velocity += (680 * (goalX - center) - 39 * velocity) * t;
        center += velocity * t;
        speed += (720 * (goalDepth - depth) - 37 * speed) * t;
        depth += speed * t;
      }
      width += (goalWidth - width) * (1 - Math.exp(-dt / 58));
      light += (goalLight - light) * (1 - Math.exp(-dt / 72));
      const moving = held || Math.abs(goalX - center) > .05 || Math.abs(velocity) > .7 ||
        Math.abs(goalDepth - depth) > .002 || Math.abs(speed) > .04 ||
        Math.abs(goalWidth - width) > .05 || Math.abs(goalLight - light) > .002;
      if (!moving && !active) { clear(); return; }
      if (!moving) {
        center = goalX; width = goalWidth; light = goalLight; depth = goalDepth;
        velocity = speed = 0;
      }
      const flow = clamp(velocity / 800, -1, 1);
      const stretch = Math.abs(flow);
      const length = width * (.76 + .24 * depth) + 12 * stretch;
      const thickness = (primary ? 33 : 28) * (.7 + .3 * depth - .12 * stretch);
      lens.style.opacity = clamp(depth, 0, 1);
      lens.style.width = length + 'px';
      lens.style.height = thickness + 'px';
      lens.style.transform = 'translate3d(' + (center - length / 2) + 'px,-50%,0)';
      lens.style.setProperty('--shine', clamp(light + .22 * flow, .06, .94) * 100 + '%');
      if (moving) queue();
    }
    function point(event) {
      if (plain.matches || (!pressed && event.pointerType === 'touch')) return;
      const link = event.target.closest('a');
      if (!link) {
        if (hovered) {
          // Bridge a narrow gap between two links, then fade if the pointer stops.
          holdUntil = Math.max(holdUntil, performance.now() + 65);
          hovered = null;
          select();
        }
        return;
      }
      if (event.pointerType !== 'touch') hovered = link;
      const box = link.getBoundingClientRect();
      goalLight = clamp((event.clientX - box.left + 4) / (box.width + 8), .1, .9);
      select();
    }
    row.addEventListener('pointerover', point);
    row.addEventListener('pointermove', point);
    row.addEventListener('pointerdown', event => {
      if (plain.matches || event.button !== 0 || !event.isPrimary) return;
      pressed = event.target.closest('a');
      if (pressed) holdUntil = performance.now() + 115;
      point(event);
    });
    row.addEventListener('pointerup', () => { pressed = null; select(); });
    row.addEventListener('pointerleave', () => { hovered = pressed = null; select(); });
    row.addEventListener('pointercancel', clear);
    row.addEventListener('focusin', event => {
      if (!event.target.matches('a:focus-visible')) return;
      focused = event.target;
      hovered = null; goalLight = .32; select();
    });
    row.addEventListener('focusout', () => { focused = null; select(); });
    window.addEventListener('blur', clear);
    window.addEventListener('resize', () => {
      if (active) { measure(); queue(); }
    });
    plain.addEventListener('change', () => {
      clear();
      if (!plain.matches) {
        focused = row.querySelector('a:focus-visible');
        if (!focused && matchMedia('(hover: hover)').matches) hovered = row.querySelector('a:hover');
        if (focused || hovered) select();
      }
    });
  }

  document.querySelectorAll('.site-header nav, .intro-links, .work-meta .links').forEach(connectRow);

  function connectControl(control) {
    let release;
    function reflect(event) {
      if (plain.matches) return;
      const box = control.getBoundingClientRect();
      const ratio = clamp((event.clientX - box.left) / box.width, 0, 1);
      control.style.setProperty('--shine', (15 + ratio * 70) + '%');
    }
    function clear() {
      clearTimeout(release);
      control.removeAttribute('data-pressed');
      control.style.removeProperty('--shine');
    }
    control.addEventListener('pointermove', reflect);
    control.addEventListener('pointerdown', event => {
      if (plain.matches || event.pointerType !== 'touch' || !event.isPrimary) return;
      reflect(event);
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
