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
let neighbor;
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

function loadPhoto(link, name, metadata = '', entry) {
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
    if (entry && lightbox.open && !swipe?.dragging) animatePhoto(entry.offset, entry.velocity, .91);
    entry = null;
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

function photoIndex(index) {
  return (index + photos.length) % photos.length;
}
function showGalleryPhoto(index, entry) {
  activePhoto = photoIndex(index);
  const link = photos[activePhoto];
  imageFrame.dataset.watermark = link.dataset.watermark;
  const [name, ...details] = [...link.closest('figure').querySelectorAll('figcaption span')].map(span => span.textContent);
  loadPhoto(link, name, details.join(' · '), entry);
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

// Keep the native disclosure if automatic loading isn't available.
function enablePhotoStream() {
  const gallery = document.querySelector('#photo-gallery > .gallery');
  const disclosure = document.querySelector('.gallery-more');
  const more = document.querySelector('#more-photos');
  if (!gallery?.childElementCount || !more?.childElementCount || !disclosure || disclosure.open ||
      !window.IntersectionObserver || !window.ResizeObserver ||
      !CSS.supports('grid-column', 'min(1, 2)') || !getComputedStyle(gallery).getPropertyValue('--columns')) return;

  const initial = gallery.childElementCount;
  const batchSize = 12;
  function layout() {
    const columns = Number(getComputedStyle(gallery).getPropertyValue('--columns'));
    const bottoms = Array(columns).fill(0);
    const cards = [...gallery.children];
    const gap = parseFloat(getComputedStyle(cards[0]).marginBottom);
    const heights = cards.map(card => card.getBoundingClientRect().height);
    cards.forEach((card, index) => {
      // Preserve the opening six. Later pictures fill the shortest column
      // without rebalancing any photographs already on screen.
      const column = index < initial ? Math.floor(index * columns / initial)
        : bottoms.indexOf(Math.min(...bottoms));
      card.style.setProperty('--column', column + 1);
      card.style.marginTop = bottoms[column] + 'px';
      bottoms[column] += heights[index] + gap;
    });
  }

  // Recalculate if the column count or a caption's line breaks change.
  const sizes = new ResizeObserver(layout);
  const nearEnd = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting && entry.target === gallery.lastElementChild)) append();
  }, { rootMargin: '640px 0px' });

  function append(amount = batchSize) {
    nearEnd.disconnect();
    const batch = [...more.children].slice(0, amount);
    gallery.append(...batch);
    batch.forEach(card => sizes.observe(card));
    // Set the new scroll height before the next wheel or keyboard event.
    layout();
    if (more.childElementCount) nearEnd.observe(gallery.lastElementChild);
  }

  gallery.classList.add('is-stream');
  disclosure.hidden = true;
  [...gallery.children].forEach(card => sizes.observe(card));
  layout();
  nearEnd.observe(gallery.lastElementChild);
  gallery.addEventListener('focusin', event => {
    if (more.childElementCount && gallery.lastElementChild.contains(event.target)) append();
  });

  // A fresh #photos link starts at the top. On reload, restore the visible
  // photograph after the browser has followed the fragment.
  const key = 'matt-photo-position';
  window.addEventListener('pagehide', () => {
    const index = [...gallery.children].findIndex(card => card.getBoundingClientRect().bottom > 0);
    try {
      if (index <= 0) return sessionStorage.removeItem(key);
      const top = gallery.children[index].getBoundingClientRect().top;
      sessionStorage.setItem(key, JSON.stringify({ index, top, count: gallery.childElementCount }));
    } catch { /* Browsing still works with storage disabled. */ }
  });
  if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { return; }
  if (!Number.isInteger(saved?.index) || saved.index < 0 || !Number.isFinite(saved.top) ||
      !Number.isInteger(saved.count) || saved.count <= initial || saved.index >= saved.count) return;
  append(saved.count - initial);
  const card = gallery.children[saved.index];
  if (card) window.addEventListener('pageshow', () => requestAnimationFrame(() => {
    window.scrollBy({ top: card.getBoundingClientRect().top - saved.top, behavior: 'instant' });
  }), { once: true });
}
enablePhotoStream();

document.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
// During a swipe the two photographs travel as a single strip. Never fetch an
// original just to populate the edge of the screen.
function removeNeighbor() {
  neighbor?.remove();
  neighbor = null;
}
function placeNeighbor(side, offset, outgoing) {
  if (!side) { removeNeighbor(); return; }
  if (neighbor?.side !== side) {
    removeNeighbor();
    const link = photos[photoIndex(activePhoto + side)];
    const thumbnail = link.querySelector('img');
    if (!outgoing && (!thumbnail.complete || !thumbnail.naturalWidth)) return;
    const img = new Image();
    img.alt = '';
    img.src = outgoing || thumbnail.currentSrc || thumbnail.src;
    const width = Number(thumbnail.getAttribute('width'));
    neighbor = document.createElement('div');
    neighbor.side = side;
    neighbor.className = 'adjacent-photo';
    neighbor.setAttribute('aria-hidden', 'true');
    neighbor.dataset.watermark = link.dataset.watermark;
    neighbor.style.setProperty('--photo-ratio', width / Number(thumbnail.getAttribute('height')));
    neighbor.style.setProperty('--photo-width', width + 'px');
    neighbor.style.translate = `calc(-50% + ${side * 100}vw) -50%`;
    neighbor.append(img, imageFrame.querySelector('.watermark').cloneNode());
    imageFrame.after(neighbor);
  }
  neighbor.style.transform = `translateX(${offset}px)`;
}
function turnPhoto(direction, velocity = 0) {
  if (activePhoto === null || !lightbox.open) return;
  const carry = neighbor?.side === direction && swipe?.dragging && !reduceMotion.matches &&
    imageFrame.animate && largeImage.complete && largeImage.naturalWidth;
  const offset = carry ? swipe.offset + direction * innerWidth : direction * (swipe?.dragging ? 38 : 9);
  const outgoing = largeImage.currentSrc;
  resetSwipe();
  showGalleryPhoto(activePhoto + direction, carry ? null : { offset, velocity });
  if (carry) {
    placeNeighbor(-direction, offset, outgoing);
    animatePhoto(offset, velocity);
  }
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
function animatePhoto(offset, velocity = 0, opacity = 1) {
  if (reduceMotion.matches || !imageFrame.animate) { removeNeighbor(); return; }
  // Sample a damped spring once. Its starting speed matches the release, and the
  // browser can then run the whole return on the compositor.
  const duration = 390;
  const frames = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32 * duration / 1000;
    const x = Math.exp(-16 * t) * (offset * Math.cos(12 * t) +
      (velocity * 1000 + 16 * offset) / 12 * Math.sin(12 * t));
    frames.push({
      transform: `translateX(${i === 32 ? 0 : x}px)`,
      opacity: 1 - (1 - opacity) * Math.max(0, 1 - t / .12),
    });
  }
  settlePhoto?.cancel();
  settlePhoto = imageFrame.animate(frames, { duration });
  if (neighbor) {
    neighbor.style.transform = '';
    neighbor.animate(frames, { duration });
    settlePhoto.onfinish = event => {
      if (event.target === settlePhoto) removeNeighbor();
    };
  }
}
function resetSwipe() {
  removeNeighbor();
  settlePhoto?.cancel();
  settlePhoto = null;
  if (swipe?.dragging) {
    imageFrame.style.removeProperty('transform');
    glass?.pull(0);
  }
  swipe = null;
}
reduceMotion.addEventListener('change', () => {
  // A media query can already match at pointerdown, before its change event.
  if (swipe?.reduced !== reduceMotion.matches) resetSwipe();
});
lightbox.addEventListener('pointerdown', event => {
  if (swipe) releaseSwipe();
  if (activePhoto === null || event.pointerType !== 'touch' || !event.isPrimary ||
      !event.target.closest('.lightbox-stage') || event.clientX < 24 || event.clientX > innerWidth - 24 ||
      window.visualViewport?.scale > 1) return;
  swipe = {
    id: event.pointerId, x: event.clientX, y: event.clientY, reduced: reduceMotion.matches,
    dragging: false, start: 0, offset: 0,
    width: Math.min(innerWidth, 560), lastX: event.clientX, time: event.timeStamp, velocity: 0,
  };
});
// Use the last part of the gesture so braking, reversing and pausing all matter.
function swipeVelocity(event) {
  const dt = Math.max(1, event.timeStamp - swipe.time);
  const speed = Math.max(-1.6, Math.min(1.6, (event.clientX - swipe.lastX) / dt));
  swipe.velocity += (speed - swipe.velocity) * (1 - Math.exp(-dt / 36));
  swipe.time = event.timeStamp;
  swipe.lastX = event.clientX;
}
lightbox.addEventListener('pointermove', event => {
  if (swipe?.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
  swipeVelocity(event);
  if (!swipe.dragging) {
    if (Math.abs(dy) > Math.max(10, Math.abs(dx) * 1.2)) { swipe = null; return; }
    if (Math.abs(dx) < Math.max(5, Math.abs(dy) * 1.4)) return;
    // A tap must not cut off a transition. A new drag takes over from its current position.
    if (settlePhoto?.playState === 'running') {
      const transform = getComputedStyle(imageFrame).transform;
      if (transform !== 'none') swipe.start = new DOMMatrixReadOnly(transform).m41;
      settlePhoto.cancel();
      settlePhoto = null;
      removeNeighbor();
    }
    swipe.dragging = true;
  }
  if (reduceMotion.matches) return;
  // Track the finger directly until the image has moved a fifth of the width.
  // Past that point the extra distance has smoothly increasing resistance.
  const free = swipe.width * .2;
  const extra = Math.max(0, Math.abs(dx) - free);
  const travel = Math.min(Math.abs(dx), free) + extra / (1 + extra / (swipe.width * .32));
  swipe.offset = swipe.start + Math.sign(dx) * travel;
  imageFrame.style.transform = `translateX(${swipe.offset}px)`;
  placeNeighbor(-Math.sign(swipe.offset), swipe.offset);
  glass?.pull(-Math.tanh(swipe.offset / free));
});
function releaseSwipe(velocity = 0) {
  if (!swipe?.dragging) { swipe = null; return; }
  const offset = swipe.offset;
  swipe = null;
  imageFrame.style.removeProperty('transform');
  glass?.pull(0);
  if (offset) animatePhoto(offset, velocity);
}
lightbox.addEventListener('pointercancel', () => releaseSwipe());
window.addEventListener('blur', () => releaseSwipe());
lightbox.addEventListener('pointerup', event => {
  if (swipe?.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
  if (swipe.lastX !== event.clientX) swipeVelocity(event);
  const velocity = swipe.velocity * Math.exp(-Math.max(0, event.timeStamp - swipe.time - 20) / 46);
  const projection = Math.abs(dx) + Math.sign(dx) * velocity * 110;
  if (Math.abs(dx) > Math.max(18, Math.abs(dy) * 1.5) && projection > swipe.width * .17) {
    turnPhoto(dx < 0 ? 1 : -1, velocity);
  } else releaseSwipe(velocity);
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

// Keep the deformation under the finger, but refract the highlight toward
// the visible counter. A mouse or a swipe across the photo tracks one to one.
function touchingArrow(event) {
  return event.pointerType === 'touch' && !!event.target.closest('button');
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
  function pull(amount, pressure = Math.abs(amount), light = amount) {
    if (pressure) stopPulse();
    surface.classList.toggle('is-tracking', pressure > 0);
    surface.style.transform = pressure
      ? `translateX(${amount * 2}px) scale(${1 + .018 * pressure}, ${1 + .08 * pressure})` : '';
    if (pressure) glow.style.transform = `translateX(${light * 73}px)`;
    glow.style.opacity = pressure ? String(Math.sqrt(pressure)) : '0';
  }
  function point(event) {
    if (!event.isPrimary) return;
    const box = dock.getBoundingClientRect();
    const amount = Math.max(-1, Math.min(1, (event.clientX - box.left) / box.width * 2 - 1));
    pull(amount, event.buttons ? 1 : .4, touchingArrow(event) ? amount * .26 : amount);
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
      const glint = getComputedStyle(glow);
      const origin = Number(glint.opacity) > .1 ? glint.transform : `translateX(${step * 54}px)`;
      stopPulse();
      // Do not let a CSS release transition compete with the new animation.
      surface.classList.add('is-pulsing');
      const timing = { duration: 370, easing: 'cubic-bezier(.23,.54,.32,1)' };
      wave = glow.animate([
        { transform: origin, opacity: .78 },
        { opacity: .95, offset: .25 },
        { transform: `translateX(${-step * 64}px)`, opacity: 0 },
      ], timing);
      bounce = surface.animate([
        { transform: start },
        { transform: 'scale(1.016,1.074)', offset: .32 },
        { transform: 'scale(.999,.991)', offset: .78 },
        { transform: 'none' },
      ], timing);
      bounce.onfinish = () => surface.classList.remove('is-pulsing');
    },
    dispose() {
      events.abort();
      stopPulse();
      glow.remove();
      surface.style.removeProperty('transform');
      surface.classList.remove('is-compact', 'is-tracking');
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
  let hovering = false, pressed = false, focused = false, touch = false, pull = 0;
  let lastTime = 0, started = -Infinity, direction = 1;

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
          // Diffuse photograph detail under the counter without softening the
          // glass silhouette, rim or text. Only resample when the photo moves.
          const pw = Math.ceil(w / scale / 2), ph = Math.ceil(h / scale / 2);
          if (patch.width !== pw) patch.width = pw;
          if (patch.height !== ph) patch.height = ph;
          scene.setTransform(pw * scale / w, 0, 0, ph * scale / h, 0, 0);
          scene.imageSmoothingQuality = 'medium';
          scene.fillStyle = backdrop;
          scene.fillRect(0, 0, w / scale, h / scale);
          const fit = Math.min(rect.width / largeImage.naturalWidth, rect.height / largeImage.naturalHeight);
          const width = largeImage.naturalWidth * fit, height = largeImage.naturalHeight * fit;
          scene.drawImage(largeImage, rect.left - b.left + margin + (rect.width - width) / 2,
            rect.top - b.top + margin + (rect.height - height) / 2, width, height);
          if ('filter' in scene) {
            scene.save();
            scene.resetTransform();
            scene.filter = 'blur(2px)';
            scene.drawImage(patch, 0, 0);
            scene.restore();
          }
          backdrop = patch;
        }
      }
      dirty = !!pull || settlePhoto?.playState === 'running';
    }

    // A damped spring makes a held press swell locally and relax when released.
    const dt = Math.min(32, Math.max(0, now - lastTime));
    lastTime = now;
    const goal = pressed ? 1.35 : pull ? Math.abs(pull) * 1.2 : hovering || focused ? .8 : 0;
    if (hovering || pressed || pull) position = target;
    else position += (target - position) * (1 - Math.exp(-dt / 45));
    for (let left = dt; left > 0; left -= 8) {
      const seconds = Math.min(left, 8) / 1000;
      velocity += ((goal - pressure) * 510 - velocity * 32) * seconds;
      pressure += velocity * seconds;
    }
    const moving = Math.abs(pressure - goal) > .002 || Math.abs(velocity) > .035 || Math.abs(position - target) > .001;
    if (!moving) { pressure = goal; velocity = 0; position = target; }
    const t = Math.max(0, Math.min(1, (now - started) / 400));
    const travel = .5 + direction * .45 * Math.cos(t * Math.PI);
    const wave = t < 1 ? Math.sin(t * Math.PI) ** 1.3 : 0;
    lens.setTransform(scale, 0, 0, scale, margin * scale, margin * scale);
    lens.clearRect(-margin, -margin, w / scale, h / scale);
    paintLens(lens, backdrop, b.width, b.height, margin, position, pressure, travel, wave, touch);
    if (moving || t < 1 || settlePhoto?.playState === 'running') queue();
  }

  function point(event) {
    if (!event.isPrimary) return;
    if (pressed) started = -Infinity;
    const b = dock.getBoundingClientRect();
    target = Math.max(.08, Math.min(.92, (event.clientX - b.left) / b.width));
    touch = touchingArrow(event);
    hovering = event.pointerType !== 'touch';
    queue();
  }
  function relax() {
    // Time spent holding still is not part of the return spring.
    if (!frame) lastTime = performance.now();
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
        touch = false;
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
function paintLens(ctx, backdrop, width, height, margin, position, pressure, travel, wave, touch) {
  const half = height / 2, span = width - height;
  const pointer = width * position, crest = width * travel;
  const bulge = (x, center) => Math.exp(-(((x - center) / 34) ** 2));
  const radii = [];
  for (let i = 0; i <= 20; i++) {
    const x = half + span * i / 20;
    radii.push(half + pressure * (.55 + 2.2 * bulge(x, pointer)) + wave * (.8 + 3 * bulge(x, crest)));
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
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#0009';
  ctx.lineWidth = 2.4;
  ctx.stroke(outline);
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
  // Let the reflected light return with the spring, not in one frame on lift.
  const compression = touch ? Math.min(1, Math.max(0, pressure)) : 0;
  const glint = pointer + (width / 2 - pointer) * .74 * compression;
  highlight(glint, -6, 43, .085 + pressure * .16);
  if (wave) highlight(crest, 2, 32, wave * .23);
  ctx.restore();
  const rim = ctx.createLinearGradient(0, 0, 0, height);
  rim.addColorStop(0, '#ffffff75');
  rim.addColorStop(.47, '#d7e2ec38');
  rim.addColorStop(1, '#edf4fa54');
  ctx.lineWidth = 1;
  ctx.strokeStyle = rim;
  ctx.stroke(outline);
  function reflection(x, y, strength) {
    const shine = ctx.createRadialGradient(x, y, 0, x, y, 27);
    shine.addColorStop(0, 'rgba(255,255,255,' + strength + ')');
    shine.addColorStop(1, 'rgba(224,242,255,0)');
    ctx.strokeStyle = shine;
    ctx.lineWidth = 1.5;
    ctx.stroke(outline);
  }
  const shine = glint + (crest - glint) * wave;
  reflection(shine, -3, .72 + Math.min(1, wave + pressure) * .28);
  reflection(width - shine, height + 3, .24 + Math.min(1, wave + pressure) * .5);
}

function followLegacyAnchor() {
  const anchor = document.getElementById(location.hash.slice(1));
  if (anchor?.hasAttribute('data-legacy-anchor')) {
    location.replace('#' + anchor.closest('section').id);
  }
}
window.addEventListener('hashchange', followLegacyAnchor);
followLegacyAnchor();
