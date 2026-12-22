'use strict';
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

module.exports = { CHARSETS: { minimal: MINIMAL, spanish: SPANISH, french: FRENCH, ukrainian: UKRAINIAN } };
