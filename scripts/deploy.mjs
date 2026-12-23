import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, projectRoot } from './build.mjs';

const source = 'https://github.com/d0ng231/page.git';
const site = 'https://github.com/d0ng231/d0ng231.github.io.git';
const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
}).trim();

if (git(projectRoot, 'branch', '--show-current') !== 'matt' || git(projectRoot, 'status', '--porcelain')) {
  throw new Error('Deploy from a clean, committed matt branch.');
}
const revision = git(projectRoot, 'rev-parse', 'HEAD');
// Sign the published commit like the source commit. A machine's own identity can be a private address.
const [name, email] = git(projectRoot, 'log', '-1', '--format=%an%n%ae').split('\n');
if (!email.endsWith('@users.noreply.github.com')) throw new Error('Commit with the GitHub noreply address first.');
// The source repository is public too. Check the author and committer of every commit that it doesn't have yet.
const [published] = git(projectRoot, 'ls-remote', source, 'refs/heads/matt').split('\t');
const addresses = git(projectRoot, 'log', '--format=%ae%n%ce', published ? published + '..' + revision : revision);
if (addresses && !addresses.split('\n').every(address => /^noreply@github\.com$|@users\.noreply\.github\.com$/.test(address))) {
  throw new Error('An unpublished commit carries another address. Rewrite it with the GitHub noreply address.');
}
const temp = await mkdtemp(join(tmpdir(), 'matt-pages-'));
try {
  // Keep the source repository and its history out of the published site.
  const output = await build(join(temp, 'public'));
  const checkout = join(temp, 'checkout');
  git(temp, 'clone', '--depth=1', '--filter=blob:none', '--no-checkout', site, checkout);
  const publish = (...args) => git(checkout, '--work-tree=' + output, ...args);
  publish('add', '--all', '--force', '--', '.');
  const tree = publish('write-tree');
  const head = publish('branch', '--list', 'main');
  const changed = !head || tree !== publish('rev-parse', 'HEAD^{tree}');
  if (changed) {
    publish('-c', 'user.name=' + name, '-c', 'user.email=' + email,
      'commit', '-m', 'Publish d0ng231/page@' + revision.slice(0, 12));
  }

  // The existing Pages workflow continues to serve /page/ and old bookmarks.
  git(projectRoot, 'push', source, revision + ':refs/heads/matt');
  try {
    if (changed) publish('push', 'origin', 'HEAD:refs/heads/main');
  } catch {
    throw new Error('Only /page/ has this release. Run the command again to update d0ng231.github.io.');
  }
  console.log(changed ? 'Published both branches.' : 'Root site already current.');
} finally {
  await rm(temp, { recursive: true, force: true });
}
