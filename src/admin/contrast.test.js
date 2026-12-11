// WCAG AA contrast (4.5:1 for normal text) for every text colour the admin screens put on a
// background, in light and dark. Reads the variables straight from admin.css.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./admin.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing ${selector}`);
  return css.slice(start, css.indexOf('}', start));
}

function vars(text) {
  const out = {};
  for (const m of text.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
  return out;
}

const light = vars(block('.pl-admin'));
const dark = { ...light, ...vars(block('.pl-admin[data-theme="dark"]')) };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text, background] as variable names or literal colours.
const SHARED_PAIRS = [
  ['fg', 'bg'], ['fg', 'surface'], ['fg', 'surface-2'], ['fg', 'chip'],
  ['muted', 'bg'], ['muted', 'surface'], ['muted', 'surface-2'], ['muted', 'chip'], ['muted', 'wave'],
  ['accent', 'surface'], ['on-accent', 'accent'], ['on-accent', 'accent-2'],
  ['warn', 'warn-soft'], ['danger', 'danger-soft'], ['danger', 'surface'], ['info', 'info-soft'],
  ['bg', 'fg'], // toast
  ['fg', 'warn-soft'], ['fg', 'danger-soft'], ['fg', 'info-soft'], ['fg', 'accent-soft'], // banner body text
];
const LIGHT_ONLY = [['accent-2', 'accent-soft'], ['#ffffff', 'danger'], ['#ffffff', 'accent-2']];
const DARK_ONLY = [['accent', 'accent-soft'], ['#2a0c08', 'danger']];

const color = (theme, name) => (name.startsWith('#') ? name : theme[name]);

for (const [label, theme, extra] of [['light', light, LIGHT_ONLY], ['dark', dark, DARK_ONLY]]) {
  test(`admin colours meet WCAG AA contrast (${label})`, () => {
    for (const [text, bg] of [...SHARED_PAIRS, ...extra]) {
      const ratio = contrast(color(theme, text), color(theme, bg));
      assert.ok(ratio >= 4.5, `${label}: ${text} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test('every admin.css rule is scoped to the admin layout', () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = withoutComments
    .replace(/@keyframes[^{]+\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '')
    .split('}')
    .map((chunk) => {
      const parts = chunk.split('{');
      return parts.length >= 2 ? parts[parts.length - 2].trim() : '';
    })
    .filter((s) => s && !s.startsWith('@'));
  for (const sel of selectors.flatMap((s) => s.split(',').map((x) => x.trim())).filter(Boolean)) {
    if (/^(from|to|\d+%)$/.test(sel)) continue;
    assert.match(sel, /^\.pl-admin\b/, `unscoped selector: ${sel}`);
  }
});
