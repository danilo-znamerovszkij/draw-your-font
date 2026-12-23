'use strict';
const { MARKS } = require('./compose');

const MINIMAL = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  ...'abcdefghijklmnopqrstuvwxyz',
  ...'0123456789',
  ...`.,;:!?'"-()@#&+/$`,
];
const SPANISH = [...MINIMAL, ...'ÑñÁÉÍÓÚáéíóúü¿¡'];
const FRENCH = [...MINIMAL, ...'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸÆŒàâäçéèêëîïôöùûüÿæœ«»°%'];
const UKRAINIAN = [
  ...MINIMAL,
  ...'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ',
  ...'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя',
];
// Each accent once, for compose.js. They are split in two groups so that letters
// and digits outnumber them on every template page: segmentation takes its idea
// of the writing size from the page, and the accents take their scale from it.
const ACCENTS = Object.keys(MARKS);
const LATIN_DIACRITICS = [
  ...MINIMAL.slice(0, 26),
  ...ACCENTS.slice(0, 9),
  ...MINIMAL.slice(26, 52),
  ...ACCENTS.slice(9),
  ...MINIMAL.slice(52),
];

module.exports = {
  CHARSETS: {
    minimal: MINIMAL,
    spanish: SPANISH,
    french: FRENCH,
    ukrainian: UKRAINIAN,
    'latin-diacritics': LATIN_DIACRITICS,
  },
};
