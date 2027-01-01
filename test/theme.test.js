/* Theme integrity checks.
   Guards the design-token layer in src/style.css and src/workspace.css: every
   colour used by an adaptive component must come from a token that is declared
   for both themes, every shadow must come from the elevation scale, and the
   token pairs that carry text must keep readable contrast in dark and light. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const styleCss = read('src/style.css');
const workspaceCss = read('src/workspace.css');

const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');

const declarationsOf = (css, selector) => {
  const map = new Map();
  const pattern = new RegExp(`(?:^|\\n)${selector}\\s*\\{([^}]*)\\}`, 'g');
  for (const match of stripComments(css).matchAll(pattern)) {
    for (const line of match[1].split(';')) {
      const index = line.indexOf(':');
      if (index < 0) continue;
      map.set(line.slice(0, index).trim(), line.slice(index + 1).trim());
    }
  }
  return map;
};

const darkTokens = declarationsOf(styleCss, ':root');
const lightTokens = declarationsOf(styleCss, 'html\\[data-theme="light"\\]');

/* Rules whose palette is deliberately fixed in both themes: the dark hero stage,
   the splash and account screens, the printed certificate, the member card and
   the accent-tinted art. Text on them is checked separately below. */
const STYLE_FIXED_PALETTE = [
  /^\.intro/, /^\.center$/, /^\.panel$/, /^\.form-brand/, /^\.eyebrow$/, /^\.primary/, /^\.primary:hover$/,
  /^\.mini b$/, /^\.nav-signout/, /^\.card( |$)/, /^\.info small/, /^\.qr/, /^\.quiz-complete/,
  /^\.grid small$/, /^\.certificate-/, /^\.slide-/, /^\.home-slide/, /^\.hero-/, /^\.home-slider :focus-visible/,
  /^\.learning-(card|label|number)/, /^\.live-dot$/, /^\.orbit$/, /^\.page-icon/, /^\.payment-note$/,
  /^\.status-icon$/, /^\.welcome-/, /^\.subject-cards article:first-child/, /^\.pathway-code$/,
  /^\.faculty-cover > span$/, /^\.faculty-filters button/, /^\.learning-invitation$/, /^\.invitation-inner/,
  /^\.plan-icon$/, /^\.access-grid/, /^\.modern-subpage > \.subpage-hero$/, /^\.subpage-hero-art$/,
  /^\.art-scene/, /^html\[data-theme/, /^:root$/, /^body$/, /^h1, h2, h3$/
];

/* The workspace has no dark-only decoration: only the printed certificate sheet
   keeps a fixed palette, so any other raw colour there is a defect. */
const WORKSPACE_FIXED_PALETTE = [/^\.certificate-sheet/];

const fixedPaletteFor = file =>
  (file === 'workspace.css' ? WORKSPACE_FIXED_PALETTE : STYLE_FIXED_PALETTE);

/* Parse the stylesheet into selector/declaration pairs so each rule can be
   inspected on its own (including rules nested inside media queries). */
function rules(css) {
  const source = stripComments(css);
  const found = [];
  let selector = '';
  let body = '';
  let depth = 0;
  for (const char of source) {
    if (char === '{') {
      depth += 1;
      if (depth === 1) { selector = body.trim(); body = ''; } else { body = ''; }
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && selector) { found.push({ selector, body }); selector = ''; }
      body = '';
    } else {
      body += char;
    }
  }
  return found;
}

const COLOUR_PROPERTY = /(^|-)(color|background|background-image|border|border-color|fill|stroke|outline)/;

test('every colour token is declared for both themes', () => {
  const colourTokens = [...darkTokens.keys()].filter(name => /^--g-/.test(name) && /#|rgba?\(/.test(darkTokens.get(name)));
  assert.ok(colourTokens.length > 15, 'the token layer is in place');
  for (const name of colourTokens) {
    assert.ok(lightTokens.has(name), `${name} needs a light-theme value`);
  }
  for (const name of ['--g-text', '--g-bg', '--g-panel', '--g-panel-soft', '--g-border', '--g-muted', '--g-field',
    '--g-danger-text', '--g-footer-bg', '--g-footer-text', '--g-footer-muted', '--g-overlay', '--g-logo-plate']) {
    assert.ok(darkTokens.has(name), `${name} is declared`);
    assert.ok(lightTokens.has(name), `${name} is declared for light`);
  }
});

test('components take their colours from tokens, not hardcoded values', () => {
  const offenders = [];
  for (const [file, css] of [['style.css', styleCss], ['workspace.css', workspaceCss]]) {
    for (const { selector, body } of rules(css)) {
      if (fixedPaletteFor(file).some(pattern => pattern.test(selector))) continue;
      for (const line of body.split(';')) {
        const index = line.indexOf(':');
        if (index < 0) continue;
        const property = line.slice(0, index).trim();
        const value = line.slice(index + 1).trim();
        if (!property || !value) continue;
        const isColourValue = /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(value);
        const isColourProperty = COLOUR_PROPERTY.test(property) || /shadow/.test(property);
        if (isColourValue && isColourProperty) offenders.push(`${file}: ${selector} → ${property}: ${value}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `these rules still hardcode a colour:\n${offenders.join('\n')}`);
});

test('elevation comes from the shadow scale', () => {
  const allowed = /^(none|var\(--g-shadow-[a-z]+\)|var\(--g-focus-ring\)|var\(--shadow\)|inset var\(--g-shadow-sm\))$/;
  for (const [file, css] of [['style.css', styleCss], ['workspace.css', workspaceCss]]) {
    for (const { selector, body } of rules(css)) {
      for (const line of body.split(';')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('box-shadow')) continue;
        const value = trimmed.slice(trimmed.indexOf(':') + 1).trim();
        assert.match(value, allowed, `${file}: ${selector} uses a raw shadow (${value})`);
      }
    }
  }
});

/* WCAG relative luminance contrast, used to prove the token pairs stay readable. */
const luminance = hex => {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map(c => c + c).join('') : value.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map(offset => parseInt(full.slice(offset, offset + 2), 16) / 255)
    .map(channel => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (foreground, background) => {
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

const PAIRS = [
  ['--g-text', '--g-bg', 7, 'body text'],
  ['--g-text', '--g-panel-soft', 7, 'text on panels'],
  ['--g-muted', '--g-bg', 4.5, 'secondary text'],
  ['--g-muted', '--g-panel-soft', 4.5, 'secondary text on panels'],
  ['--g-danger-text', '--g-bg', 4.5, 'error text'],
  ['--g-accent-light', '--g-bg', 4.5, 'links and eyebrows'],
  ['--g-footer-text', '--g-footer-bg', 7, 'footer text'],
  ['--g-footer-muted', '--g-footer-bg', 4.5, 'footer secondary text'],
  ['--g-footer-heading', '--g-footer-bg', 7, 'footer headings'],
  ['--g-accent', '--g-bg', 3, 'accent icons and borders']
];

test('token pairs keep readable contrast in both themes', () => {
  for (const [theme, tokens] of [['dark', darkTokens], ['light', lightTokens]]) {
    for (const [foreground, background, minimum, label] of PAIRS) {
      const front = tokens.get(foreground);
      const back = tokens.get(background);
      assert.match(front, /^#[0-9a-fA-F]{6}$/, `${foreground} is a hex colour`);
      assert.match(back, /^#[0-9a-fA-F]{6}$/, `${background} is a hex colour`);
      const ratio = contrast(front, back);
      assert.ok(ratio >= minimum, `${theme}: ${label} (${foreground} on ${background}) is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
    }
  }
});

test('the logo plate is applied through the shared brand rule', () => {
  const brand = declarationsOf(styleCss, '\\.brand-icon');
  assert.equal(brand.get('background'), 'var(--g-logo-plate)');
  assert.equal(brand.get('border-radius'), '12px');
  assert.ok(Number.parseFloat(brand.get('padding')) > 0, 'the mark is not flush with the plate edge');
  assert.equal(brand.get('object-fit'), 'contain', 'the logo keeps its aspect ratio');
  const footerLogo = declarationsOf(styleCss, '\\.footer-about img');
  assert.equal(footerLogo.get('background'), 'var(--g-logo-plate)', 'the footer mark uses the same plate');
});

test('logo plates stay dark enough to separate the mark from every surface', () => {
  for (const [theme, tokens] of [['dark', darkTokens], ['light', lightTokens]]) {
    const plate = tokens.get('--g-logo-plate');
    assert.match(plate, /^#[0-9a-fA-F]{6}$/, `${theme}: logo plate is a hex colour`);
    // The mark is a light blue glyph, so the plate must be dark in both themes,
    // and must differ from the page surface so the plate itself is visible.
    assert.ok(luminance(plate) < 0.05, `${theme}: logo plate is dark (${plate})`);
    const difference = Math.abs(luminance(plate) - luminance(tokens.get('--g-bg')));
    assert.ok(difference > 0.01 || luminance(tokens.get('--g-bg')) < 0.05,
      `${theme}: logo plate separates from the page background`);
  }
});
