// What browsers and search engines read: the home page tags, the icons, robots.txt and the sitemap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SITE = 'https://peerlytics-4367c.web.app';

test('the home page carries a description and the Search Console tag', () => {
  const html = read('index.html');
  assert.match(html, /<meta name="description" content="[^"]{50,160}" \/>/);
  assert.match(html, /<meta name="google-site-verification" content="[\w-]+" \/>/);
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}/" />`));
});

test('the tab icon and the phone icon are linked and are real square images', () => {
  const html = read('index.html');
  const png = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url));
  const size = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  const PNG = '89504e470d0a1a0a';

  const ico = png('favicon.ico');
  assert.equal(ico.readUInt16LE(2), 1, 'an icon file');
  assert.equal(ico.subarray(22, 30).toString('hex'), PNG, 'holding a PNG');
  assert.ok(html.includes('<link rel="icon" href="/favicon.ico" sizes="32x32" />'));

  for (const [file, px] of [['icon-192.png', 192], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]) {
    const buf = png(file);
    assert.equal(buf.subarray(0, 8).toString('hex'), PNG, file);
    assert.deepEqual(size(buf), [px, px], file);
  }
  assert.ok(html.includes('href="/icon-192.png"'));
  assert.ok(html.includes('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />'));
  assert.ok(!html.includes('href="data:,"'), 'no empty icon');
});

test('robots.txt keeps the signed-in app out and names the sitemap', () => {
  const robots = read('public/robots.txt');
  for (const path of ['/dashboard', '/join/', '/reset-password']) assert.ok(robots.includes(`Disallow: ${path}\n`), path);
  assert.ok(robots.includes(`Sitemap: ${SITE}/sitemap.xml`));
});

test('the sitemap lists only public pages on the live address', () => {
  const locs = [...read('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 0);
  for (const loc of locs) {
    assert.ok(loc.startsWith(SITE + '/'), loc);
    assert.doesNotMatch(loc, /dashboard|join|reset-password/);
  }
});
