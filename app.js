const root = document.documentElement;
const themeToggle = document.querySelector('.theme-toggle');
function syncTheme() {
  const dark = root.dataset.theme === 'dark';
  themeToggle.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
  themeToggle.title = `Switch to ${dark ? 'light' : 'dark'} theme`;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#080808' : '#f8f8f7';
}
themeToggle.hidden = false;
syncTheme();
themeToggle.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('matt-theme', root.dataset.theme); } catch {}
  syncTheme();
});
document.querySelector('#year').textContent = new Date().getFullYear();
const photos = [...document.querySelectorAll('.photo a')];
const lightbox = document.querySelector('.lightbox');
const largeImage = document.querySelector('#lightbox-image');
const imageFrame = largeImage.closest('.lightbox-photo');
const title = document.querySelector('#lightbox-title');
const count = document.querySelector('#lightbox-count');
const galleryName = document.querySelector('.viewer-caption strong');
const galleryDetails = document.querySelector('.viewer-caption small');
const portrait = document.querySelector('.portrait-link');
let activePhoto = null;
let opener = null;
let imageRequest = 0;
let fullImage;
let glass;
let swipe;
let settlePhoto;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function cancelFullImage() {
  if (!fullImage) return;
  fullImage.onload = fullImage.onerror = null;
  fullImage.removeAttribute('src');
  fullImage = null;
}

new ResizeObserver(() => {
  if (lightbox.open && lightbox.hasAttribute('data-portrait')) {
    lightbox.style.setProperty('--caption-height', `${Math.ceil(title.getBoundingClientRect().height)}px`);
  }
}).observe(title);

function loadPhoto(link, name, metadata = '', direction = 0) {
  cancelFullImage();
  const request = ++imageRequest;
  const thumbnail = link.querySelector('img');
  const width = Number(thumbnail.getAttribute('width'));
  const height = Number(thumbnail.getAttribute('height'));
  const full = new Image();
  fullImage = full;
  let fullFailed = false;
  const previewReady = thumbnail.complete && thumbnail.naturalWidth > 0;

  lightbox.style.setProperty('--photo-ratio', String(width / height));
  lightbox.style.setProperty('--photo-width', `${width}px`);
  largeImage.width = width;
  largeImage.height = height;
  largeImage.alt = thumbnail.alt;
  imageFrame.setAttribute('aria-busy', String(!previewReady));
  function setCaption(status = '') {
    const details = [metadata, status].filter(Boolean).join(' · ');
    const caption = details ? name + ' · ' + details : name;
    if (title.textContent === caption) return;
    title.textContent = caption;
    if (activePhoto !== null && galleryName) {
      galleryName.textContent = name;
      galleryDetails.textContent = details;
    }
  }
  setCaption(previewReady ? '' : 'Loading…');

  function imageUnavailable() {
    if (request !== imageRequest) return;
    imageFrame.setAttribute('aria-busy', 'false');
    setCaption('Image unavailable. Please try again.');
  }
  largeImage.onload = () => {
    if (request !== imageRequest) return;
    imageFrame.setAttribute('aria-busy', 'false');
    setCaption();
    // Start on the first visible preview, never replay on the full-size swap.
    if (direction && lightbox.open && !swipe?.dragging) animatePhoto(direction * 9, .91);
    direction = 0;
  };
  largeImage.onerror = () => {
    if (fullFailed) imageUnavailable();
  };
  full.onload = () => {
    if (request !== imageRequest) return;
    fullImage = null;
    largeImage.src = full.src;
    if (activePhoto !== null && lightbox.open && !navigator.connection?.saveData) {
      // Only warm adjacent thumbnails after the current full image has arrived.
      for (const step of [-1, 1]) {
        const neighbor = photos[(activePhoto + step + photos.length) % photos.length].querySelector('img');
        if (!neighbor.complete && neighbor.loading === 'lazy') {
          neighbor.fetchPriority = 'low';
          neighbor.loading = 'eager';
        }
      }
    }
  };
  full.onerror = () => {
    if (request !== imageRequest) return;
    fullImage = null;
    fullFailed = true;
    if (largeImage.complete && !largeImage.naturalWidth) imageUnavailable();
  };
  largeImage.src = thumbnail.currentSrc || thumbnail.src;
  full.src = link.href;
}

function showGalleryPhoto(index, direction) {
  activePhoto = (index + photos.length) % photos.length;
  const link = photos[activePhoto];
  imageFrame.dataset.watermark = link.dataset.watermark;
  const [name, ...details] = [...link.closest('figure').querySelectorAll('figcaption span')].map(span => span.textContent);
  loadPhoto(link, name, details.join(' · '), direction);
  count.textContent = `${String(activePhoto + 1).padStart(2, '0')} / ${String(photos.length).padStart(2, '0')}`;
}

function showPortrait() {
  activePhoto = null;
  count.textContent = '';
  loadPhoto(portrait, 'Matt in the forest');
}

function openPhoto(event, index) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || typeof lightbox.showModal !== 'function') return;
  event.preventDefault();
  // A previous dialog's close event can still be queued during a quick reopen.
  glass?.dispose();
  glass = null;
  resetSwipe();
  opener = event.currentTarget;
  lightbox.toggleAttribute('data-portrait', index === null);
  if (index === null) showPortrait();
  else showGalleryPhoto(index);
  lightbox.showModal();
  if (index !== null && lightbox.hasAttribute('data-gallery-nav')) glass = mountGalleryGlass();
}
portrait.addEventListener('click', event => openPhoto(event, null));
photos.forEach((photo, index) => photo.addEventListener('click', event => openPhoto(event, index)));

document.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
function turnPhoto(direction) {
  if (activePhoto === null || !lightbox.open) return;
  resetSwipe();
  showGalleryPhoto(activePhoto + direction, direction);
  glass?.pulse(direction);
}
document.querySelector('.photo-prev').addEventListener('click', () => turnPhoto(-1));
document.querySelector('.photo-next').addEventListener('click', () => turnPhoto(1));
lightbox.addEventListener('keydown', event => {
  if (activePhoto === null || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    turnPhoto(event.key === 'ArrowLeft' ? -1 : 1);
  }
});

// A deliberate single-finger swipe turns one photo. Leave pinch zoom and screen edges to the OS.
function animatePhoto(offset, opacity = 1) {
  if (reduceMotion.matches || !imageFrame.animate) return;
  settlePhoto = imageFrame.animate([
    { transform: `translateX(${offset}px)`, opacity },
    { transform: 'translateX(0)', opacity: 1 },
  ], { duration: 280, easing: 'cubic-bezier(.19,.85,.25,1)' });
}
function resetSwipe() {
  settlePhoto?.cancel();
  settlePhoto = null;
  if (swipe?.dragging) {
    imageFrame.style.removeProperty('transform');
    glass?.pull(0);
  }
  swipe = null;
}
reduceMotion.addEventListener('change', resetSwipe);
lightbox.addEventListener('pointerdown', event => {
  if (swipe) releaseSwipe();
  if (activePhoto === null || event.pointerType !== 'touch' || !event.isPrimary ||
      !imageFrame.contains(event.target) || event.clientX < 24 || event.clientX > innerWidth - 24 ||
      window.visualViewport?.scale > 1) return;
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, start: 0, offset: 0 };
});
lightbox.addEventListener('pointermove', event => {
  if (swipe?.id !== event.pointerId || reduceMotion.matches) return;
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
  if (!swipe.dragging) {
    if (Math.abs(dx) < Math.max(8, Math.abs(dy) * 1.6)) return;
    // A tap must not cut off a transition. A new drag takes over from its current position.
    if (settlePhoto?.playState === 'running') {
      const transform = getComputedStyle(imageFrame).transform;
      if (transform !== 'none') swipe.start = new DOMMatrixReadOnly(transform).m41;
      settlePhoto.cancel();
      settlePhoto = null;
    }
    swipe.dragging = true;
  }
  const progress = Math.tanh((dx + swipe.start * 4) / 88);
  swipe.offset = progress * 22;
  imageFrame.style.transform = `translateX(${swipe.offset}px)`;
  glass?.pull(-progress);
});
function releaseSwipe() {
  if (!swipe?.dragging) { swipe = null; return; }
  const offset = swipe.offset;
  resetSwipe();
  if (offset) animatePhoto(offset);
}
lightbox.addEventListener('pointercancel', releaseSwipe);
window.addEventListener('blur', releaseSwipe);
lightbox.addEventListener('pointerup', event => {
  if (swipe?.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
  if (Math.abs(dx) > Math.max(46, Math.abs(dy) * 1.6)) turnPhoto(dx < 0 ? 1 : -1);
  else releaseSwipe();
});
lightbox.addEventListener('close', () => {
  if (lightbox.open) return;
  glass?.dispose();
  glass = null;
  resetSwipe();
  cancelFullImage();
  imageRequest++;
  opener?.focus({ preventScroll: true });
});

// The controls and their hit areas stay still. Only the shared glass surface deforms.
function mountGalleryGlass() {
  const dock = lightbox.querySelector('.lightbox-controls');
  const surface = dock.querySelector('.dock-surface');
  const solid = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const compact = matchMedia('(max-width: 620px), (max-height: 500px)');
  let renderer;
  function sync() {
    renderer?.dispose();
    renderer = solid.matches ? null : compact.matches ? compactGlass(dock, surface) : photoGlass(dock, surface);
  }
  solid.addEventListener('change', sync);
  compact.addEventListener('change', sync);
  sync();
  return {
    pulse: step => renderer?.pulse(step),
    pull: amount => renderer?.pull(amount),
    dispose() {
      solid.removeEventListener('change', sync);
      compact.removeEventListener('change', sync);
      renderer?.dispose();
    },
  };
}

// Below the photograph there is nothing to refract. Composite two highlights
// and the curved surface independently of the stationary arrows and text.
function compactGlass(dock, surface) {
  const events = new AbortController();
  const { signal } = events;
  const glow = document.createElement('span');
  surface.classList.add('is-compact');
  surface.append(glow);
  let wave, bounce;
  function stopPulse() {
    wave?.cancel();
    bounce?.cancel();
    surface.classList.remove('is-pulsing');
  }
  function pull(amount) {
    if (amount) stopPulse();
    surface.style.transform = amount ? `translateX(${amount * 2}px) scale(1.025, 1.1)` : '';
    glow.style.transform = `translateX(${amount * 57}px)`;
    glow.style.opacity = amount ? '1' : '0';
  }
  function point(event) {
    const box = dock.getBoundingClientRect();
    pull(Math.max(-1, Math.min(1, (event.clientX - box.left) / box.width * 2 - 1)));
  }
  dock.addEventListener('pointerdown', point, { signal });
  dock.addEventListener('pointermove', point, { signal });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
    dock.addEventListener(type, () => pull(0), { signal });
  }
  window.addEventListener('blur', () => pull(0), { signal });
  return {
    pull,
    pulse(step) {
      if (!surface.animate) return;
      const start = getComputedStyle(surface).transform;
      stopPulse();
      // Do not let a CSS release transition compete with the new animation.
      surface.classList.add('is-pulsing');
      const timing = { duration: 510, easing: 'cubic-bezier(.2,.65,.28,1)' };
      wave = glow.animate([
        { transform: `translateX(${-step * 77}px)`, opacity: 0 },
        { opacity: 1, offset: .42 },
        { transform: `translateX(${step * 77}px)`, opacity: 0 },
      ], timing);
      bounce = surface.animate([
        { transform: start },
        { transform: 'scale(1.022,1.10)', offset: .35 },
        { transform: 'scale(.998,.986)', offset: .8 },
        { transform: 'none' },
      ], timing);
      bounce.onfinish = () => surface.classList.remove('is-pulsing');
    },
    dispose() {
      events.abort();
      stopPulse();
      glow.remove();
      surface.style.removeProperty('transform');
      surface.classList.remove('is-compact');
    },
  };
}

function photoGlass(dock, surface) {
  const stage = lightbox.querySelector('.lightbox-stage');
  const events = new AbortController();
  const { signal } = events;
  const margin = 12;
  let canvas, patch, lens, scene, backdrop, frame = 0, dirty = true;
  let target = .26, position = target, pressure = 0, velocity = 0;
  let hovering = false, pressed = false, focused = false, pull = 0;
  let lastTime = 0, started = performance.now(), direction = 1;

  function queue() {
    if (!frame && lightbox.open && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  function refresh() { dirty = true; queue(); }
  function pulse(step) {
    direction = step;
    started = performance.now();
    refresh();
  }
  function draw(now) {
    frame = 0;
    if (!lightbox.open || activePhoto === null) return;
    if (!canvas) {
      canvas = document.createElement('canvas');
      lens = canvas.getContext('2d');
      if (!lens) return;
      canvas.style.setProperty('--bleed', margin + 'px');
      surface.append(canvas);
      surface.classList.add('is-live');
    }
    if (!lens) return;
    const b = dock.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round((b.width + 2 * margin) * scale), h = Math.round((b.height + 2 * margin) * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      dirty = true;
    }
    if (dirty || pull || settlePhoto?.playState === 'running') {
      const rect = largeImage.getBoundingClientRect();
      // The photo may be narrower than the controls.
      backdrop = getComputedStyle(lightbox).backgroundColor;
      if (largeImage.complete && largeImage.naturalWidth && rect.width && rect.height &&
          rect.bottom > b.top && imageFrame.getAttribute('aria-busy') !== 'true') {
        patch ??= document.createElement('canvas');
        scene ??= patch.getContext('2d');
        if (scene) {
          if (patch.width !== w) patch.width = w;
          if (patch.height !== h) patch.height = h;
          scene.setTransform(scale, 0, 0, scale, 0, 0);
          scene.fillStyle = backdrop;
          scene.fillRect(0, 0, w / scale, h / scale);
          const fit = Math.min(rect.width / largeImage.naturalWidth, rect.height / largeImage.naturalHeight);
          const width = largeImage.naturalWidth * fit, height = largeImage.naturalHeight * fit;
          scene.drawImage(largeImage, rect.left - b.left + margin + (rect.width - width) / 2,
            rect.top - b.top + margin + (rect.height - height) / 2, width, height);
          backdrop = patch;
        }
      }
      dirty = !!pull || settlePhoto?.playState === 'running';
    }

    // A damped spring makes a held press swell locally and relax when released.
    const dt = Math.min(32, Math.max(0, now - lastTime));
    lastTime = now;
    const goal = pressed ? 1.55 : pull ? Math.abs(pull) * 1.3 : hovering || focused ? .85 : 0;
    position += (target - position) * (1 - Math.exp(-dt / 58));
    for (let left = dt; left > 0; left -= 8) {
      const seconds = Math.min(left, 8) / 1000;
      velocity += ((goal - pressure) * 510 - velocity * 32) * seconds;
      pressure += velocity * seconds;
    }
    const moving = Math.abs(pressure - goal) > .002 || Math.abs(velocity) > .035 || Math.abs(position - target) > .001;
    if (!moving) { pressure = goal; velocity = 0; position = target; }
    const t = Math.max(0, Math.min(1, (now - started) / 590));
    const travel = .5 - direction * .54 * Math.cos(t * Math.PI);
    const wave = t < 1 ? Math.sin(t * Math.PI) ** 1.3 : 0;
    lens.setTransform(scale, 0, 0, scale, margin * scale, margin * scale);
    lens.clearRect(-margin, -margin, w / scale, h / scale);
    paintLens(lens, backdrop, b.width, b.height, margin, position, pressure, travel, wave);
    if (moving || t < 1 || settlePhoto?.playState === 'running') queue();
  }

  function point(event) {
    const b = dock.getBoundingClientRect();
    target = Math.max(.08, Math.min(.92, (event.clientX - b.left) / b.width));
    hovering = event.pointerType !== 'touch';
    queue();
  }
  function relax() {
    if (!pressed && !hovering) {
      target = focused ? (document.activeElement.matches('.photo-prev') ? .14 : .86) : .26;
    }
    queue();
  }
  function reset() { pressed = hovering = focused = false; relax(); }
  dock.addEventListener('pointermove', point, { signal });
  dock.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) { pressed = true; point(event); }
  }, { signal });
  dock.addEventListener('pointerup', () => { pressed = false; relax(); }, { signal });
  dock.addEventListener('pointerleave', () => { pressed = hovering = false; relax(); }, { signal });
  dock.addEventListener('pointercancel', reset, { signal });
  dock.addEventListener('focusin', event => {
    focused = event.target.matches(':focus-visible');
    relax();
  }, { signal });
  dock.addEventListener('focusout', () => { focused = false; relax(); }, { signal });
  window.addEventListener('blur', reset, { signal });
  const geometry = new ResizeObserver(refresh);
  for (const el of [dock, imageFrame, stage]) geometry.observe(el);
  largeImage.addEventListener('load', refresh, { signal });
  stage.addEventListener('animationend', refresh, { signal });
  window.addEventListener('resize', refresh, { signal });
  refresh();
  return {
    pulse,
    pull(amount) {
      pull = amount;
      if (amount) {
        target = .5 + .39 * amount;
        started = -Infinity;
        queue();
      } else relax();
    },
    dispose() {
      events.abort();
      geometry.disconnect();
      cancelAnimationFrame(frame);
      surface.classList.remove('is-live');
      canvas?.remove();
    },
  };
}

// Follow the same curved profile for the silhouette, refracted photo and moving reflections.
function paintLens(ctx, backdrop, width, height, margin, position, pressure, travel, wave) {
  const half = height / 2, span = width - height;
  const pointer = width * position, crest = width * travel;
  const bulge = (x, center) => Math.exp(-(((x - center) / 34) ** 2));
  const radii = [];
  for (let i = 0; i <= 20; i++) {
    const x = half + span * i / 20;
    radii.push(half + pressure * (.65 + 2.8 * bulge(x, pointer)) + wave * (1 + 3.8 * bulge(x, crest)));
  }
  function contour(inset) {
    const path = new Path2D();
    path.arc(half, half, radii[0] - inset, Math.PI / 2, 1.5 * Math.PI);
    for (let i = 1; i < 20; i++) path.lineTo(half + span * i / 20, half - radii[i] + inset);
    path.arc(width - half, half, radii[20] - inset, -Math.PI / 2, Math.PI / 2);
    for (let i = 19; i > 0; i--) path.lineTo(half + span * i / 20, half + radii[i] - inset);
    path.closePath();
    return path;
  }
  const outline = contour(0);
  const flat = typeof backdrop === 'string';
  ctx.save();
  ctx.shadowColor = '#0008';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = flat ? backdrop : '#131517';
  ctx.fill(outline);
  ctx.restore();

  // Reuse a small, cached piece of the image. Bending increases at the rim and under pressure.
  const focus = pointer + (crest - pointer) * wave;
  const force = pressure * .055 + wave * .11;
  for (let i = 0; !flat && i <= 12; i++) {
    const rim = (1 - i / 12) ** 2;
    const sx = 1.012 + force + .16 * rim, sy = 1.018 + force * 1.4 + .55 * rim;
    ctx.save();
    ctx.clip(i ? contour(i * .7) : outline);
    ctx.drawImage(backdrop, -margin * sx + focus * (1 - sx), -margin * sy + half * (1 - sy),
      (width + 2 * margin) * sx, (height + 2 * margin) * sy);
    ctx.restore();
  }
  ctx.save();
  ctx.clip(outline);
  const shade = ctx.createLinearGradient(0, -4, 0, height + 4);
  shade.addColorStop(0, '#2b3036ba');
  shade.addColorStop(.28, '#13161bbd');
  shade.addColorStop(.78, '#14171ab6');
  shade.addColorStop(1, '#303438b8');
  ctx.fillStyle = shade;
  ctx.fill(outline);
  function highlight(x, y, radius, alpha) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, 'rgba(231,243,255,' + alpha + ')');
    glow.addColorStop(1, 'rgba(224,236,248,0)');
    ctx.fillStyle = glow;
    ctx.fill(outline);
  }
  highlight(pointer, -6, 43, .085 + pressure * .16);
  if (wave) highlight(crest, 2, 32, wave * .23);
  ctx.restore();
  const rim = ctx.createLinearGradient(0, 0, 0, height);
  rim.addColorStop(0, '#ffffff90');
  rim.addColorStop(.47, '#d7e2ec40');
  rim.addColorStop(1, '#edf4fa68');
  ctx.lineWidth = 1;
  ctx.strokeStyle = rim;
  ctx.stroke(outline);
  function reflection(x, y, strength) {
    const shine = ctx.createRadialGradient(x, y, 0, x, y, 34);
    shine.addColorStop(0, 'rgba(255,255,255,' + strength + ')');
    shine.addColorStop(1, 'rgba(224,242,255,0)');
    ctx.strokeStyle = shine;
    ctx.lineWidth = 1.5;
    ctx.stroke(outline);
  }
  reflection(focus, -3, .55 + Math.min(1, wave + pressure) * .45);
  reflection(width - focus, height + 3, .24 + Math.min(1, wave + pressure) * .5);
}

function followLegacyAnchor() {
  const anchor = document.getElementById(location.hash.slice(1));
  if (anchor?.hasAttribute('data-legacy-anchor')) {
    location.replace('#' + anchor.closest('section').id);
  }
}
window.addEventListener('hashchange', followLegacyAnchor);
followLegacyAnchor();
