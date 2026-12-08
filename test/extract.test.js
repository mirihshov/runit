'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
const X = lib('extract.js');
const R = lib('resume.js');

// ZIP mínimo sin compresión (método 0), para construir un .docx de prueba.
function zip(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = Buffer.from(name), d = Buffer.from(content);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22); lh.writeUInt16LE(n.length, 26);
    locals.push(lh, n, d);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(d.length, 24); ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(off, 42);
    centrals.push(ch, n);
    off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals), cdOff = off;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(cdOff, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const DOC = '<?xml version="1.0"?><w:document><w:body>' +
  '<w:p><w:r><w:t>Primer párrafo con &amp; y &lt;tags&gt;</w:t></w:r></w:p>' +
  '<w:p><w:r><w:t>Segundo</w:t><w:tab/><w:t>con tabulación</w:t></w:r></w:p>' +
  '</w:body></w:document>';

test('extrae el texto de un .docx, un párrafo por línea y con entidades decodificadas', () => {
  const text = X.docxText(zip({ '[Content_Types].xml': '<x/>', 'word/document.xml': DOC }));
  assert.match(text, /Primer párrafo con & y <tags>/);
  assert.match(text, /Segundo\tcon tabulación/);
  assert.ok(text.indexOf('Primer') < text.indexOf('Segundo'));
});

test('un ZIP sin word/document.xml no es un Word válido', () => {
  assert.throws(() => X.docxText(zip({ 'otro.txt': 'hola' })), /no parece un documento Word/);
});

test('readFile lee un .docx del disco y lo deja listo para resumir', () => {
  const f = path.join(home, 'informe.docx');
  fs.writeFileSync(f, zip({ 'word/document.xml': DOC }));
  const r = R.readFile(f);
  assert.ok(!r.error, r.error);
  assert.match(r.text, /Primer párrafo/);
});

test('sin pdftotext, un PDF da un aviso con el paquete a instalar (no un fallo)', () => {
  const f = path.join(home, 'manual.pdf');
  fs.writeFileSync(f, '%PDF-1.4\n%%EOF\n');
  const old = process.env.PATH; process.env.PATH = '';
  try {
    const r = R.readFile(f);
    assert.match(r.error, /poppler-utils/);
  } finally { process.env.PATH = old; }
});

test('un archivo que no es texto ni documento sigue siendo rechazado', () => {
  const f = path.join(home, 'raro.bin');
  fs.writeFileSync(f, Buffer.from([0x00, 0x01, 0x02]));
  assert.match(R.readFile(f).error, /binario/);
});
