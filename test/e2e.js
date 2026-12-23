'use strict';
// End-to-end self-check: synthetic handwriting photo -> segment -> trace ->
// metrics -> TTF, validated by parsing the font back. Run: npm test
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const opentype = require('opentype.js');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(__dirname, 'tmp');
const WORK = path.join(TMP, 'work');

// Hand-drawn-looking letters as stroked paths (100x~180 boxes, y down).
const LETTERS = {
  A: 'M15,130 L50,15 L85,130 M30,92 L70,88',
  b: 'M25,10 L26,130 M25,75 C55,60 75,80 73,100 C71,122 45,133 26,118',
  g: 'M78,68 C60,55 30,60 27,90 C25,115 45,125 60,120 C72,116 78,105 78,90 M78,65 L78,150 C76,175 45,180 35,165',
  i: 'M50,42 L51,47 M50,70 L49,130',
  o: 'M50,70 C25,70 20,95 25,112 C32,132 68,132 75,112 C80,95 75,70 50,70',
  x: 'M25,70 L75,130 M75,72 L27,128',
};

async function makeSamplePhoto(file) {
  const place = (char, x, y, rot) =>
    `<g transform="translate(${x},${y}) rotate(${rot})"><path d="${LETTERS[char]}" fill="none" stroke="#1c1c22" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  const svg = `<svg width="900" height="640" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#f2eee6"/>
    <g transform="rotate(1.2, 450, 320)">
      ${place('A', 80, 30, -2)}${place('b', 300, 30, 1.5)}${place('g', 520, 30, -1)}
      ${place('i', 80, 300, 2)}${place('o', 300, 300, -1.5)}${place('x', 520, 300, 1)}
    </g></svg>`;
  await sharp(Buffer.from(svg), { density: 144 }).jpeg({ quality: 88 }).toFile(file);
}

// Letters outside A-z must get a sensible height, not the capital-letter default.
function bandCheck() {
  const { band } = require('../src/metrics');
  const { CHARSETS } = require('../src/charsets');
  const expected = {
    A: [0, 700], Æ: [0, 700], Ñ: [0, 800], ñ: [0, 720], í: [0, 720], // unchanged
    À: [0, 800], è: [0, 720], Ç: [-220, 700], ç: [-220, 480], ÿ: [-220, 720], æ: [0, 480], '«': [120, 420],
    ő: [0, 720], ą: [-220, 480], ł: [0, 720], ấ: [0, 720], ệ: [-220, 720],
    А: [0, 700], Й: [0, 800], а: [0, 480], р: [-220, 480], й: [0, 720], ї: [0, 660], щ: [-120, 480],
  };
  for (const [ch, want] of Object.entries(expected)) assert.deepEqual(band(ch), want, `band for "${ch}"`);
  for (const [name, chars] of Object.entries(CHARSETS)) {
    assert.equal(new Set(chars).size, chars.length, `${name} has no duplicates`);
    for (const ch of chars) {
      if (/\p{Ll}/u.test(ch)) assert.notDeepEqual(band(ch), [0, 700], `${name}: "${ch}" is not capital-sized`);
    }
  }
}

// Ink covering well under 1% of a slightly noisy sheet must still be separated
// from the paper (issue #9).
async function sparsePageCheck() {
  const { segment } = require('../src/segment');
  const width = 1400, height = 1980;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const noise of [0, 4, 12]) {
    const page = Buffer.alloc(width * height);
    for (let i = 0; i < page.length; i++) page[i] = Math.round(225 + noise * (rnd() + rnd() - 1));
    for (let k = 0; k < 79; k++) {
      const x = 80 + (k % 8) * 155, y = 70 + Math.floor(k / 8) * 185;
      for (let dy = 0; dy < 45; dy++) page.fill(30, (y + dy) * width + x, (y + dy) * width + x + 5);
    }
    const file = path.join(TMP, `sparse-${noise}.png`);
    await sharp(page, { raw: { width, height, channels: 1 } }).png().toFile(file);
    const { blobs } = await segment([file], path.join(TMP, `sparse-${noise}`));
    assert.equal(blobs.length, 79, `sparse page, paper noise ${noise}: found ${blobs.length} of 79 marks`);
  }
}

// Accents drawn once are combined with the letters (issue #1).
async function accentCheck() {
  const { orderBlobs } = require('../src/blob-core');
  const marks = {
    '\u0301': 'M40,95 L60,70',
    '\u0308': 'M38,82 L39,87 M60,82 L61,87',
    '\u030b': 'M35,95 L48,70 M55,95 L68,70',
    '\u0327': 'M50,75 C65,85 60,100 42,97',
  };
  const chars = ['A', 'g', 'i', 'o', 'x', 'b', ...Object.keys(marks)];
  const cells = chars.map((c, n) =>
    `<path transform="translate(${60 + (n % 6) * 140},${30 + Math.floor(n / 6) * 260})" d="${LETTERS[c] || marks[c]}" fill="none" stroke="#1c1c22" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`);
  const photo = path.join(TMP, 'accents.png');
  await sharp(Buffer.from(`<svg width="900" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f2eee6"/>${cells.join('')}</svg>`), { density: 144 }).png().toFile(photo);
  const dir = path.join(TMP, 'accents');
  const labels = path.join(TMP, 'accents.json');
  fs.writeFileSync(labels, JSON.stringify(Object.fromEntries(chars.map((c, n) => [n, c]))));
  const cli = (...args) => execFileSync(process.execPath, [path.join(ROOT, 'src/cli.js'), ...args], { encoding: 'utf8' });
  assert.match(cli('segment', photo, '-d', dir), /Found 10 glyph/);
  cli('build', '-d', dir, '--labels', labels, '--name', 'Accents');
  const raw = fs.readFileSync(path.join(dir, 'Accents.ttf'));
  const font = opentype.parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const box = (ch) => {
    assert.ok(font.charToGlyphIndex(ch) > 0, `"${ch}" is in the font`);
    return font.charToGlyph(ch).getBoundingBox();
  };
  const contours = (ch) => font.charToGlyph(ch).path.commands.filter((c) => c.type === 'M').length;
  for (const [ch, base] of [['ó', 'o'], ['ö', 'o'], ['ő', 'o'], ['Á', 'A'], ['Ä', 'A'], ['ǵ', 'g']]) {
    assert.ok(box(ch).y2 > box(base).y2 + 40, `"${ch}" has its accent above`);
    assert.ok(Math.abs(box(ch).y1 - box(base).y1) <= 2, `"${ch}" keeps the letter in place`);
  }
  assert.equal(contours('í'), 2, 'í is a stem and an accent, without the dot');
  assert.ok(box('í').x1 >= 0 && box('ï').x1 >= 0, 'a wide accent stays inside the advance');
  for (const ch of ['ç', 'ñ', 'é', 'ł', '\u0301']) assert.equal(font.charToGlyphIndex(ch), 0, `"${ch}" was not drawn, nor its parts`);

  // A letter the user drew is kept.
  const { composeAccents } = require('../src/compose');
  const o = { char: 'o', d: 'M0 0L100 0L100 100L0 100Z', advance: 120 };
  const made = composeAccents([o, { ...o, char: 'e' }, { ...o, char: 'ó' }], new Map([['\u0301', 'M0 0L20 0L20 50L0 50Z']]));
  assert.deepEqual(made.map((g) => g.char), ['é'], 'drawn ó is not replaced');

  // Small marks at different heights are still one row.
  const row = [[100, 20, 26], [200, 60, 66], [300, 40, 46], [0, 250, 300], [100, 250, 300], [200, 250, 300]]
    .map(([x, y0, y1]) => ({ x0: x, x1: x + 30, y0, y1, area: 1 }));
  assert.deepEqual(orderBlobs(row).map((b) => b.x0), [100, 200, 300, 0, 100, 200]);
}

(async () => {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  const photo = path.join(TMP, 'sample.jpg');
  await makeSamplePhoto(photo);

  const out = execFileSync(
    process.execPath,
    [path.join(ROOT, 'src/cli.js'), 'make', photo, '--chars', 'Abgiox', '-d', WORK, '--name', 'Test Hand', '--formats', 'ttf,woff,woff2,css'],
    { encoding: 'utf8' }
  );
  console.log(out);
  assert.match(out, /Found 6 glyph candidates/, 'segmentation should find exactly 6 blobs (i-dot merged)');

  const ttfPath = path.join(WORK, 'TestHand.ttf');
  const raw = fs.readFileSync(ttfPath);
  const font = opentype.parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  assert.equal(font.unitsPerEm, 1000);

  for (const ch of 'Abgiox') {
    const glyph = font.charToGlyph(ch);
    assert.ok(glyph && glyph.name !== '.notdef', `glyph for "${ch}" exists`);
    assert.ok(glyph.advanceWidth > 50, `advance for "${ch}" is sane`);
  }
  // Band placement really happened: descender below baseline, ascender above x-height, cap tall.
  const bb = (ch) => font.charToGlyph(ch).getBoundingBox();
  assert.ok(Math.min(bb('g').y1, bb('g').y2) < -100, `g has a descender (yMin=${bb('g').y1})`);
  assert.ok(Math.max(bb('b').y1, bb('b').y2) > 650, 'b is ascender-tall');
  assert.ok(Math.max(bb('o').y1, bb('o').y2) <= 500, 'o stays at x-height');
  assert.ok(Math.max(bb('A').y1, bb('A').y2) > 650, 'A reaches cap height');
  assert.equal(font.charToGlyph(' ').advanceWidth, 300, 'space glyph present');

  // Winding: o must have an outer contour and an opposite-wound hole,
  // or its bowl renders filled in nonzero-winding rasterizers (i.e. everywhere).
  const contours = [];
  let poly = null;
  for (const c of font.charToGlyph('o').path.commands) {
    if (c.type === 'M') { poly = []; contours.push(poly); }
    if (c.type !== 'Z') poly.push([c.x, c.y]);
  }
  const shoelace = (p) => p.reduce((a, [x1, y1], i) => a + x1 * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y1, 0);
  assert.equal(contours.length, 2, 'o has outer + hole contours');
  assert.ok(shoelace(contours[0]) * shoelace(contours[1]) < 0, 'o hole is wound opposite to its outer contour');

  // Extra formats
  const woff2 = fs.readFileSync(path.join(WORK, 'TestHand.woff2'));
  assert.equal(woff2.toString('ascii', 0, 4), 'wOF2');
  assert.equal(fs.readFileSync(path.join(WORK, 'TestHand.woff')).toString('ascii', 0, 4), 'wOFF');
  assert.match(fs.readFileSync(path.join(WORK, 'TestHand.css'), 'utf8'), /@font-face/);
  for (const f of ['preview.png', 'glyphs.png', 'contact-1.png', 'blobs.json', 'manifest.json']) {
    assert.ok(fs.existsSync(path.join(WORK, f)), `${f} exists`);
  }

  bandCheck();
  await accentCheck();
  await sparsePageCheck();

  console.log('e2e OK - synthetic photo became a valid TTF with correct metrics.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
