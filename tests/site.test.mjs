import test from 'node:test';
import assert from 'node:assert/strict';
import { access, appendFile, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { Script } from 'node:vm';
import { build } from '../scripts/build.mjs';
import { createSiteServer } from '../scripts/serve.mjs';

await test('Selected work has stable project links and consistent ICLR listings', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const projects = new Map([...html.matchAll(/<article\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)]
    .map(([, id, body]) => [id, body]));
  for (const id of ['meld', 'overjet', 'octa-svr', 'adaopd', 'gft', 'ddevenet']) {
    assert.ok(projects.has(id), `Missing project link #${id}`);
  }
  for (const [id, name] of [['meld', 'MELD'], ['overjet', 'Overjet-1']]) {
    const body = projects.get(id);
    assert.ok(body.includes(`<h3>${name}</h3>`));
    assert.match(body, /class="mono work-year">2027<\/span>/);
    assert.match(body, /class="publication">ICLR 2027<\/span>/);
    assert.doesNotMatch(body, /under review/i);
  }
  assert.match(projects.get('overjet'), /Research at Overjet/);
  const demo = html.match(/<a class="demo-link" href="([^"]+)"/)[1];
  assert.ok(projects.get('meld').includes(`href="${demo}"`), 'Both MELD demo links should agree');
});

await test('The gallery starts with six photos and discloses the rest without scripting', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const section = html.match(/<section\b[^>]* id="photos"[^>]*>([\s\S]*?)<\/section>/)[1];
  const details = section.match(/<details\b([^>]*)>([\s\S]*?)<\/details>/);
  assert.ok(details, 'The full collection needs a native disclosure');
  assert.doesNotMatch(details[1], /\bopen\b/);
  const photoCount = markup => [...markup.matchAll(/<figure class="photo">/g)].length;
  assert.equal(photoCount(section.slice(0, details.index)), 6);
  assert.equal(photoCount(section), 6 + photoCount(details[2]));
  assert.match(details[2].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/)[1],
    new RegExp('View all ' + photoCount(section) + ' photographs'));
  const links = [...section.matchAll(/<a href="([^"]+\.jpg)"[^>]*>\s*<img\b[^>]*\bsrcset="([^"]+)"/g)];
  assert.equal(links.length, photoCount(section));
  assert.equal(new Set(links.map(([, url]) => url)).size, links.length, 'Each photo appears once per gallery');
  for (const [image] of section.matchAll(/<img\b[^>]*>/g)) {
    assert.match(image, /loading="lazy"/);
    assert.match(image, /\bwidth="[1-9]\d*"/, 'Reserve image width before laying out the next batch');
    assert.match(image, /\bheight="[1-9]\d*"/, 'Reserve image height before laying out the next batch');
  }
  for (const [, original, candidates] of links) {
    const sources = candidates.split(',').map(candidate => candidate.trim().split(/\s+/)[0]);
    assert.ok(!sources.includes(original), 'Opening the viewer should request the full photograph');
  }
  // A new photograph is usually a copy of an older entry. Every part has to belong to the same picture.
  for (const [, figure] of section.matchAll(/<figure class="photo">([\s\S]*?)<\/figure>/g)) {
    const name = figure.match(/href="assets\/photos\/([^"]+)\.jpg"/)[1], title = figure.match(/<figcaption>\s*<span>([^<]+)/)[1];
    for (const part of [`aria-label="Enlarge ${title}"`, `src="assets/photos/${name}-small.jpg"`, `srcset="assets/photos/${name}-400.jpg 400w, assets/photos/${name}-small.jpg `]) {
      assert.ok(figure.includes(part), `${name}: expected ${part}`);
    }
    assert.match(figure, /\balt="[^"]{20,}"/, `${name} needs a description`);
  }
  // Decorative text inside an image link can obscure its accessible name.
  const credits = section.match(/<span class="watermark" aria-hidden="true"><\/span>/g);
  assert.equal(credits.length, links.length);
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.watermark::before\s*{[^}]*content:\s*"© Matt Li"/);
});

await test('The gallery viewer groups the two navigation buttons around the photo count', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const [dialog] = html.match(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/);
  assert.match(dialog, /aria-labelledby="lightbox-title"/);
  assert.match(dialog, /<figcaption id="lightbox-title" aria-live="polite">/);
  const [, controls] = dialog.match(/<div class="lightbox-controls" role="group" aria-label="Photograph navigation">([\s\S]*?)<\/div>/);
  assert.deepEqual([...controls.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(m => m[1]),
    ['Previous photograph', 'Next photograph']);
  assert.match(controls, /class="photo-prev"[\s\S]*id="lightbox-count"[\s\S]*class="photo-next"/);
  assert.match(controls, /class="dock-surface" aria-hidden="true"/);
});

await test('Production site is complete, subpath-safe, and contains no private source', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'matt-page-'));
  const output = join(temporary, 'dist');
  t.after(() => rm(temporary, { recursive: true, force: true }));
  await build(output);
  const html = await readFile(join(output, 'index.html'), 'utf8');
  const homepage = 'https://d0ng231.github.io/';
  assert.ok(html.includes(`rel="canonical" href="${homepage}"`));
  assert.ok(html.includes(`property="og:url" content="${homepage}"`));
  assert.ok(html.includes(`property="og:image" content="${homepage}assets/design/social-card.png"`));
  assert.doesNotMatch(html, /http-equiv="refresh"/i);
  assert.ok((await readFile(join(output, 'robots.txt'), 'utf8')).includes('Sitemap: ' + homepage + 'sitemap.xml'));
  assert.ok((await readFile(join(output, 'sitemap.xml'), 'utf8')).includes(`<loc>${homepage}</loc>`));
  const notFound = await readFile(join(output, '404.html'), 'utf8');
  for (const target of ['/', '/styles.css', '/theme.js']) {
    assert.ok(notFound.includes(`="${target}"`), `404 needs a root link to ${target}`);
  }
  for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const reference = match[1];
    if (/^(https?:|mailto:)/.test(reference)) continue;
    await access(join(output, reference.split('?')[0]));
  }
  for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const candidate of set.split(',')) await access(join(output, candidate.trim().split(/\s+/)[0]));
  }
  const anchors = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  const ids = new Set(anchors);
  assert.equal(ids.size, anchors.length, 'Each fragment should point to exactly one element');
  for (const match of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(match[1]), `Missing anchor ${match[1]}`);
  for (const [link] of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
    assert.match(link, /href="https:\/\//);
    assert.match(link, /rel="noopener noreferrer"/);
  }
  for (const privatePath of ['.git', '.qa', 'archive', 'scripts', 'tests', 'package.json', 'assets/images']) {
    await assert.rejects(access(join(output, privatePath)));
  }
  const font = await readFile(join(output, 'assets/design/manrope-latin.woff2'));
  assert.equal(font.subarray(0, 4).toString(), 'wOF2');
  const expectedLinks = {
    work: ['work', 'research', 'projects', 'blog', 'tags', 'ISMRM-2024-uncertainty'],
    demo: ['demo', 'demos'], photos: ['photos', 'photography', 'gallery'], about: ['about', 'web'],
  };
  const navigation = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...navigation.matchAll(/href="([^"]+)"/g)].map(match => match[1]), ['#work', '#demo', '#photos']);
  for (const [oldId, section] of [['research', 'work'], ['demos', 'demo'], ['photography', 'photos']]) {
    const body = html.match(new RegExp(`<section[^>]* id="${section}"[^>]*>([\\s\\S]*?)</section>`))[1];
    assert.ok(body.includes(`id="${oldId}" data-legacy-anchor`));
  }
  const documents = [html, notFound];
  for (const [section, routes] of Object.entries(expectedLinks)) {
    assert.ok(ids.has(section));
    for (const route of routes) {
      for (const file of [route + '/index.html', route + '.html']) {
        const doc = await readFile(join(output, file), 'utf8');
        const refresh = doc.match(/http-equiv="refresh" content="0;url=([^"]+)"/)[1];
        const fallback = doc.match(/<a href="([^"]+)"/)[1];
        for (const base of [homepage, homepage + 'page/']) {
          const from = new URL(file, base);
          assert.equal(new URL(refresh, from).href, base + '#' + section);
          assert.equal(new URL(fallback, from).href, base + '#' + section);
        }
        documents.push(doc);
      }
    }
  }
  for (const doc of documents) {
    const policy = doc.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1];
    assert.ok(doc.indexOf(policy) < doc.indexOf('<script'));
    for (const rule of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "font-src 'self'", "base-uri 'none'", "form-action 'none'"]) {
      assert.ok(policy.split('; ').includes(rule));
    }
    assert.doesNotMatch(policy, /unsafe-|\*/);
    assert.match(doc, /<meta name="referrer" content="no-referrer">/);
    assert.doesNotMatch(doc, /<script\b(?![^>]*\bsrc=)|<style\b|\son[a-z]+\s*=|\sstyle\s*=/i);
  }
  const server = createSiteServer({ root: output });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/', '/page/', '/page/styles.css', '/page/theme.js', '/page/app.js', '/page/motion.js', '/page/assets/photos/chongqing.jpg', '/page/assets/design/social-card.png', '/page/photos/', '/page/about/', '/page/research.html']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, `Expected public resource ${path}`);
  }
  for (const path of ['/.git/config', '/archive/indigo/_config.yml', '/scripts/serve.mjs', '/not-a-page', '/page/assets/design/../../package.json', '/page/__proto__', '/page/constructor/', '/toString.html', '/page/assets/photos/%2e%2e%2f%2e%2e%2fpackage.json']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, `Should not expose ${path}`);
    assert.match(await response.text(), /Page not found/);
  }
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
  assert.match((await fetch(base + '/page/styles.css')).headers.get('content-type'), /text\/css/);
  for (const script of ['theme.js', 'app.js', 'motion.js']) {
    assert.match((await fetch(base + '/page/' + script)).headers.get('content-type'), /javascript/);
  }
  assert.match((await fetch(base + '/page/assets/design/manrope-latin.woff2')).headers.get('content-type'), /font\/woff2/);
  assert.equal((await fetch(base + '/page/', { method: 'POST' })).status, 405);
});

await test('Only referenced photos and approved regular files can be served or published', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'matt-page-assets-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const source = await build(join(temporary, 'source'));
  const output = join(temporary, 'second-build');
  const privateFile = join(temporary, 'private-fixture');
  await writeFile(privateFile, 'unpublished test fixture');
  await appendFile(join(source, 'index.html'), '<!-- <img src="assets/photos/unpublished.jpg"> -->');
  for (const name of ['assets/photos/.notes', 'assets/photos/unpublished.jpg', 'assets/design/notes.txt']) {
    await writeFile(join(source, name), 'unpublished test fixture');
  }
  await build(output, source);
  const server = createSiteServer({ root: source });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port + '/page/';
  for (const name of ['assets/photos/.notes', 'assets/photos/unpublished.jpg', 'assets/design/notes.txt']) {
    await assert.rejects(access(join(output, name)), { code: 'ENOENT' });
    assert.equal((await fetch(origin + name)).status, 404);
  }
  const approved = 'assets/photos/chongqing.jpg';
  await rm(join(source, approved));
  await symlink(privateFile, join(source, approved));
  assert.equal((await fetch(origin + approved)).status, 404);
  await assert.rejects(build(output, source), /Refusing a linked or external site file/);
});

await test('Nothing broken, hidden from search or private is published', async t => {
  const temporary = await mkdtemp(join(tmpdir(), 'matt-page-release-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const output = await build(join(temporary, 'dist'));
  const text = name => readFile(join(output, name), 'utf8');
  const [html, css, robots] = await Promise.all(['index.html', 'styles.css', 'robots.txt'].map(text));

  assert.match(html, /<script src="theme\.js[^"]*"><\/script>/, 'The saved theme has to apply before the first paint');
  for (const script of ['theme.js', 'app.js', 'motion.js']) {
    assert.match(html, new RegExp(`<script src="${script}[^"]*"${script === 'theme.js' ? '' : ' defer'}>`), `${script} is not loaded as before`);
    assert.ok((await text(script)).trim(), `${script} is empty`);
    new Script(await text(script), { filename: script }); // Throws on a syntax error.
  }
  const versions = [...html.matchAll(/(?:src|href)="(?:theme|styles|app|motion)\.(?:js|css)\?v=([^"]+)"/g)].map(match => match[1]);
  assert.equal(versions.length, 4);
  assert.equal(new Set(versions).size, 1, 'Raise the version of all four files together');
  assert.equal(css.split('{').length, css.split('}').length, 'Unbalanced braces in styles.css');
  assert.equal(css.split('/*').length, css.split('*/').length, 'A comment is left open in styles.css');
  for (const [, file] of css.matchAll(/url\(['"]?([^'")]+)/g)) await access(join(output, file));

  const card = await readFile(join(output, 'assets/design/social-card.png'));
  for (const [side, at] of [['width', 16], ['height', 20]]) {
    assert.ok(html.includes(`property="og:image:${side}" content="${card.readUInt32BE(at)}"`), 'The preview card has another size');
  }
  assert.doesNotMatch(html, /<meta name="robots"/, 'The homepage belongs in search results');
  assert.doesNotMatch(robots, /^disallow:\s*\S/im);
  for (const file of await readdir(output, { recursive: true })) {
    if (/\.(html|js|css|txt|svg)$/.test(file)) {
      assert.doesNotMatch(await text(file), /(?:docs|drive)\.google\.com|\btel:|(?:\+\d{1,3}[ (.-]*\d{2,4}[ ).-]*|\(\d{3}\) ?|\b\d{3}[ .-])\d{3}[ .-]*\d{4}\b/, `Private contact details in ${file}`);
    }
    if (file.endsWith('.jpg')) jpegSize(await readFile(join(output, file)), file);
  }
  for (const [, file, width, height] of html.matchAll(/<a [^>]*href="([^"]+\.jpg)"[^>]*>\s*<img[^>]*\bwidth="(\d+)" height="(\d+)"/g)) {
    assert.deepEqual(jpegSize(await readFile(join(output, file)), file), [Number(width), Number(height)], file);
  }
});

// Walk the JPEG segments. Exif, XMP and IPTC can hold a location or a camera's serial number.
function jpegSize(data, name) {
  assert.equal(data.subarray(0, 2).toString('hex'), 'ffd8', `${name} is not a JPEG`);
  assert.equal(data.subarray(-2).toString('hex'), 'ffd9', `${name} is cut off`);
  for (let at = 2; at + 9 < data.length; at += 2 + data.readUInt16BE(at + 2)) {
    const marker = data[at + 1];
    assert.ok(marker !== 0xe1 && marker !== 0xed, `${name} still carries camera metadata`);
    if (marker >= 0xc0 && marker <= 0xc2) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  }
  assert.fail(`${name} is incomplete`);
}
