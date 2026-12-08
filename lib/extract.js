'use strict';
const { __t } = require('./i18n');
// Extrae texto de documentos para /resume, sin dependencias de npm.
//   .docx: es un ZIP con word/document.xml. Se lee el índice del ZIP y se descomprime esa entrada con zlib.
//   .pdf:  se usa pdftotext (poppler-utils) si está instalado. Si no, se dice qué instalar.
const zlib = require('zlib');
const { spawnSync } = require('child_process');

// Lee una entrada de un ZIP por su nombre. Devuelve un Buffer, o null si no existe.
function zipEntry(buf, name) {
  // Localizar el registro de fin de directorio (firma 0x06054b50) desde el final.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);                       // inicio del directorio central
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const entry = buf.toString('utf8', p + 46, p + 46 + nlen);
    if (entry === name) {
      if (buf.readUInt32LE(local) !== 0x04034b50) return null;
      const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(dataStart, dataStart + csize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return zlib.inflateRawSync(data);
      return null;                                            // otros métodos de compresión: no soportados
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

const decode = s => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Texto de un .docx: un párrafo por línea, tabulaciones y saltos de línea respetados.
function docxText(buf) {
  const xml = zipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error(__t('no parece un documento Word válido (falta word/document.xml)'));
  const text = xml.toString('utf8')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '');
  return decode(text).replace(/\n{3,}/g, '\n\n').trim();
}

// Texto de un PDF con pdftotext. Lanza un error con el motivo si no se puede.
function pdfText(file) {
  const r = spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, timeout: 60000 });
  if (r.error && r.error.code === 'ENOENT') throw new Error(__t('para leer PDF instala pdftotext (paquete poppler-utils: sudo apt install poppler-utils)'));
  if (r.error) throw new Error(__t('pdftotext falló: ') + r.error.message);
  if (r.status !== 0) throw new Error(__t('pdftotext no pudo leer el archivo: ') + String(r.stderr || '').split('\n')[0]);
  const text = (r.stdout || '').trim();
  if (!text) throw new Error(__t('el PDF no tiene texto seleccionable (¿es un escaneo? haría falta OCR)'));
  return text;
}

module.exports = { zipEntry, docxText, pdfText };
