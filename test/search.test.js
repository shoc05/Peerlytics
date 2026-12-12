// What search engines read: the home page tags, robots.txt and the sitemap.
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
