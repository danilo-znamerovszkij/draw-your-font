'use strict';
// Accented letters from parts: the user draws each accent once and every
// ready-made Latin letter whose base and accents were drawn is put together.
// Outlines are copied, so the font holds plain glyphs and no combining marks.
const svgpath = require('svgpath');

// Printed in the template box; `max` is the tallest the mark may get, in font units.
const MARKS = {
  '\u0300': { name: 'grave', max: 170 },
  '\u0301': { name: 'acute', max: 170 },
  '\u0302': { name: 'circumflex', max: 150 },
  '\u0303': { name: 'tilde', max: 120 },
  '\u0304': { name: 'macron', max: 90 },
  '\u0306': { name: 'breve', max: 140 },
  '\u0307': { name: 'dot above', max: 100 },
  '\u0308': { name: 'diaeresis', max: 100 },
  '\u0309': { name: 'hook above', max: 170 },
  '\u030a': { name: 'ring above', max: 160 },
  '\u030b': { name: 'double acute', max: 170 },
  '\u030c': { name: 'caron', max: 150 },
  '\u031b': { name: 'horn', max: 200, at: 'horn' },
  '\u0323': { name: 'dot below', max: 100, at: 'below' },
  '\u0326': { name: 'comma below', max: 150, at: 'below' },
  '\u0327': { name: 'cedilla', max: 190, at: 'cedilla' },
  '\u0328': { name: 'ogonek', max: 190, at: 'ogonek' },
  '\u0331': { name: 'macron below', max: 90, at: 'below' },
};
const MAX_WIDTH = 380;
const GAP = 45; // between a letter and a detached mark
const STACK_GAP = 25; // between two stacked marks
const EDGE = 20; // least space left and right of the ink

const isMark = (char) => Object.hasOwn(MARKS, char);

function parts(d) {
  return svgpath(d).abs().toString().match(/M[^M]*/g) || [];
}

function bbox(d) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  };
  svgpath(d).abs().unshort().unarc().iterate((seg, i, x, y) => {
    if (seg[0] === 'C') {
      // Control points lie outside the curve, so walk along it instead.
      for (let t = 0; t <= 1; t += 0.125) {
        const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        add(k[0] * x + k[1] * seg[1] + k[2] * seg[3] + k[3] * seg[5], k[0] * y + k[1] * seg[2] + k[2] * seg[4] + k[3] * seg[6]);
      }
    } else if (seg.length > 2) add(seg[seg.length - 2], seg[seg.length - 1]);
  });
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

const move = (d, dx, dy) => svgpath(d).translate(dx, dy).round(1).toString();

// i and j lose their dot under another mark: drop what floats above the stem.
function withoutDot(d) {
  const all = parts(d).map((p) => ({ p, box: bbox(p) }));
  const stem = all.reduce((a, b) => (b.box.h > a.box.h ? b : a));
  return all.filter((c) => c.box.y0 <= stem.box.y1).map((c) => c.p).join('');
}

/**
 * Bring a traced mark to its size in the font. It keeps the scale of the
 * letters, so the pen is as thick as theirs, and only shrinks if drawn too big.
 * @param {string} d mark in letter scale, y up
 */
function fitMark(char, d) {
  const box = bbox(d);
  const s = Math.min(1, MARKS[char].max / box.h, MAX_WIDTH / box.w);
  return svgpath(d).translate(-box.x0, -box.y0).scale(s).round(1).toString();
}

// Unicode names some letters after a mark that is not the one written.
function writtenForm(base, marks) {
  if (marks.length === 1) {
    if (marks[0] === '\u030c' && 'dtlL'.includes(base)) return { apostrophe: true }; // ď ť ľ Ľ
    if (marks[0] === '\u0327' && 'GKLNRklnr'.includes(base)) return { marks: ['\u0326'] }; // Latvian ķ ļ ņ
    if (marks[0] === '\u0327' && base === 'g') return { turned: '\u0326' }; // ģ
  }
  return { marks };
}

function composeOne(base, baseGlyph, marks, drawn, apostrophe) {
  const form = writtenForm(base, marks);
  const needed = form.turned ? [form.turned] : form.marks || [];
  if (needed.some((m) => !drawn.has(m)) || (form.apostrophe && !apostrophe)) return null;

  const above = form.turned || needed.some((m) => !MARKS[m].at);
  const letter = above && 'ij'.includes(base) ? withoutDot(baseGlyph.d) : baseGlyph.d;
  const box = bbox(letter);
  const middle = (box.x0 + box.x1) / 2;
  const out = [letter];
  let right = box.x1;
  let top = box.y1, bottom = Math.min(0, box.y0);
  let stacked = 0;

  const placeAbove = (d) => {
    const s = stacked ? 0.8 : 1; // a second mark is written smaller
    const mark = svgpath(d).scale(s).toString();
    const m = bbox(mark);
    out.push(move(mark, middle - m.w / 2 - m.x0, top + (stacked ? STACK_GAP : GAP) - m.y0));
    top += (stacked ? STACK_GAP : GAP) + m.h;
    stacked++;
  };

  if (form.apostrophe) {
    const a = bbox(apostrophe);
    const x = box.x1 + EDGE;
    out.push(move(apostrophe, x - a.x0, box.y1 - a.y1));
    right = x + a.w;
  } else if (form.turned) {
    placeAbove(svgpath(drawn.get(form.turned)).scale(-1, -1).toString());
  } else {
    for (const char of needed) {
      const d = drawn.get(char);
      const m = bbox(d);
      const at = MARKS[char].at;
      if (!at) placeAbove(d);
      else if (at === 'below') {
        out.push(move(d, middle - m.w / 2, bottom - GAP - m.h));
        bottom -= GAP + m.h;
      } else if (at === 'cedilla') out.push(move(d, middle - m.w / 2, 10 - m.h));
      else if (at === 'ogonek') out.push(move(d, box.x1 - m.w, 10 - m.h));
      else {
        out.push(move(d, box.x1 - 15, box.y1 - m.h * 0.6)); // horn
        right = Math.max(right, box.x1 - 15 + m.w);
      }
    }
  }

  const joined = out.join('');
  const all = bbox(joined);
  const shift = Math.max(0, EDGE - all.x0);
  const advance = Math.max(baseGlyph.advance, right + EDGE, all.x1 + EDGE) + shift;
  return { d: shift ? move(joined, shift, 0) : joined, advance: Math.round(advance) };
}

/**
 * @param {Array<{char:string,d:string,advance:number}>} glyphs placed glyphs
 * @param {Map<string,string>} drawn mark -> outline from fitMark
 * @returns {Array<{char:string,d:string,advance:number,composed:true}>} letters
 *   the user did not draw; a drawn one is never replaced
 */
function composeAccents(glyphs, drawn) {
  const have = new Map(glyphs.map((g) => [g.char, g]));
  const made = [];
  if (!drawn.size) return made;
  const quote = have.get("'") || have.get('’');
  for (const [from, to] of [[0xc0, 0x24f], [0x1e00, 0x1eff]]) {
    for (let code = from; code <= to; code++) {
      const char = String.fromCodePoint(code);
      const [base, ...marks] = char.normalize('NFD');
      if (have.has(char) || !marks.length || !/[A-Za-z]/.test(base) || !have.has(base)) continue;
      const glyph = composeOne(base, have.get(base), marks, drawn, quote && quote.d);
      if (glyph) made.push({ char, ...glyph, composed: true });
    }
  }
  return made;
}

module.exports = { MARKS, isMark, fitMark, composeAccents };
