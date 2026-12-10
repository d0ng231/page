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
let stopGlass;

new ResizeObserver(() => {
  if (lightbox.open && lightbox.hasAttribute('data-portrait')) {
    lightbox.style.setProperty('--caption-height', `${Math.ceil(title.getBoundingClientRect().height)}px`);
  }
}).observe(title);

function loadPhoto(link, name, metadata = '') {
  const request = ++imageRequest;
  const thumbnail = link.querySelector('img');
  const width = Number(thumbnail.getAttribute('width'));
  const height = Number(thumbnail.getAttribute('height'));
  const full = new Image();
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
    title.textContent = details ? name + ' · ' + details : name;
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
  };
  largeImage.onerror = () => {
    if (fullFailed) imageUnavailable();
  };
  full.onload = () => {
    if (request !== imageRequest) return;
    largeImage.src = full.src;
  };
  full.onerror = () => {
    fullFailed = true;
    if (largeImage.complete && !largeImage.naturalWidth) imageUnavailable();
  };
  largeImage.src = thumbnail.currentSrc || thumbnail.src;
  full.src = link.href;
}

function showGalleryPhoto(index) {
  activePhoto = (index + photos.length) % photos.length;
  const link = photos[activePhoto];
  imageFrame.dataset.watermark = link.dataset.watermark;
  const [name, ...details] = [...link.closest('figure').querySelectorAll('figcaption span')].map(span => span.textContent);
  loadPhoto(link, name, details.join(' · '));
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
  opener = event.currentTarget;
  lightbox.toggleAttribute('data-portrait', index === null);
  if (index === null) showPortrait();
  else showGalleryPhoto(index);
  lightbox.showModal();
  if (index !== null && lightbox.hasAttribute('data-gallery-nav')) stopGlass = mountGalleryGlass();
}
portrait.addEventListener('click', event => openPhoto(event, null));
photos.forEach((photo, index) => photo.addEventListener('click', event => openPhoto(event, index)));

document.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
document.querySelector('.photo-prev').addEventListener('click', () => showGalleryPhoto(activePhoto - 1));
document.querySelector('.photo-next').addEventListener('click', () => showGalleryPhoto(activePhoto + 1));
lightbox.addEventListener('keydown', event => {
  if (activePhoto === null) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); showGalleryPhoto(activePhoto - 1); }
  if (event.key === 'ArrowRight') { event.preventDefault(); showGalleryPhoto(activePhoto + 1); }
});
lightbox.addEventListener('close', () => {
  stopGlass?.();
  stopGlass = undefined;
  imageRequest++;
  opener?.focus({ preventScroll: true });
});

// Only an open gallery needs a lens. The portrait and homepage never create a canvas.
function mountGalleryGlass() {
  const dock = lightbox.querySelector('.lightbox-controls');
  const surface = dock.querySelector('.dock-surface');
  const stage = lightbox.querySelector('.lightbox-stage');
  const solid = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const events = new AbortController();
  const { signal } = events;
  let canvas, patch, lens, scene, pending = 0, dirty = true, pointer = .26;

  function draw() {
    pending = 0;
    if (solid.matches || !lightbox.open || activePhoto === null) return;
    if (!canvas) {
      canvas = document.createElement('canvas');
      patch = document.createElement('canvas');
      lens = canvas.getContext('2d');
      scene = patch.getContext('2d');
      if (lens?.roundRect && scene) surface.append(canvas);
    }
    if (!lens?.roundRect || !scene) return;
    const b = dock.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(b.width * scale), h = Math.round(b.height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = patch.width = w;
      canvas.height = patch.height = h;
      dirty = true;
    }
    if (dirty) {
      // Sample only the small part of the photograph under the controls.
      const rect = largeImage.getBoundingClientRect();
      scene.setTransform(scale, 0, 0, scale, 0, 0);
      scene.fillStyle = getComputedStyle(lightbox).backgroundColor;
      scene.fillRect(0, 0, b.width, b.height);
      if (largeImage.complete && largeImage.naturalWidth && rect.width && rect.height && imageFrame.getAttribute('aria-busy') !== 'true') {
        const fit = Math.min(rect.width / largeImage.naturalWidth, rect.height / largeImage.naturalHeight);
        const width = largeImage.naturalWidth * fit, height = largeImage.naturalHeight * fit;
        scene.drawImage(largeImage, rect.left - b.left + (rect.width - width) / 2,
          rect.top - b.top + (rect.height - height) / 2, width, height);
      }
      dirty = false;
    }
    lens.setTransform(scale, 0, 0, scale, 0, 0);
    lens.clearRect(0, 0, b.width, b.height);
    // Gradually increase magnification toward the curved, eight-pixel rim.
    const layers = 14;
    for (let i = 0; i <= layers; i++) {
      const inset = 8 * i / layers, curve = (1 - i / layers) ** 2;
      const sx = 1.009 + .145 * curve, sy = 1.014 + .57 * curve;
      lens.save();
      lens.beginPath();
      lens.roundRect(inset, inset, b.width - 2 * inset, b.height - 2 * inset, b.height / 2 - inset);
      lens.clip();
      lens.drawImage(patch, b.width * (1 - sx) / 2 + (pointer - .5) * 2 * curve,
        b.height * (1 - sy) / 2, b.width * sx, b.height * sy);
      lens.restore();
    }
  }
  function queue() {
    if (!pending && !solid.matches && lightbox.open && activePhoto !== null) pending = requestAnimationFrame(draw);
  }
  function refresh() { dirty = true; queue(); }
  const geometry = new ResizeObserver(refresh);
  for (const el of [dock, imageFrame, stage]) geometry.observe(el);
  const loading = new MutationObserver(refresh);
  loading.observe(imageFrame, { attributes: true, attributeFilter: ['aria-busy'] });
  largeImage.addEventListener('load', refresh, { signal });
  stage.addEventListener('animationend', refresh, { signal });
  window.addEventListener('resize', refresh, { signal });
  solid.addEventListener('change', refresh, { signal });
  dock.addEventListener('pointermove', event => {
    if (solid.matches || event.pointerType === 'touch') return;
    const b = dock.getBoundingClientRect();
    pointer = Math.max(0, Math.min(1, (event.clientX - b.left) / b.width));
    surface.style.setProperty('--glint', pointer * 100 + '%');
    queue();
  }, { signal });
  dock.addEventListener('pointerleave', () => {
    pointer = .26;
    surface.style.removeProperty('--glint');
    queue();
  }, { signal });
  refresh();
  return () => {
    events.abort();
    geometry.disconnect();
    loading.disconnect();
    cancelAnimationFrame(pending);
    surface.style.removeProperty('--glint');
    canvas?.remove();
  };
}

function followLegacyAnchor() {
  const anchor = document.getElementById(location.hash.slice(1));
  if (anchor?.hasAttribute('data-legacy-anchor')) {
    location.replace('#' + anchor.closest('section').id);
  }
}
window.addEventListener('hashchange', followLegacyAnchor);
followLegacyAnchor();
