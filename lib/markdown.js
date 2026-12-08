'use strict';
// Renderizador Markdown para la terminal, sin dependencias. Cubre lo que la IA usa normalmente:
// encabezados, negritas, cursivas, código en línea, listas, citas, reglas, enlaces (OSC 8),
// bloques de código con marco y tablas con bordes de caja.
// Trabaja por LÍNEAS COMPLETAS: cada línea se pinta cuando llega su fin de línea, así que funciona
// en streaming. Las tablas se pintan al terminar el bloque de filas (no hay forma de dibujar bien una
// tabla a medias). El ancho se mide en columnas visibles, sin contar los códigos ANSI.
// Ajuste: /set markdown off devuelve el texto tal cual (como antes).
const { __t } = require('./i18n');
const { E, bold, dim, acc, accb, vlen, clip, clipA, W } = require('./ui');

const ITALIC = E + '3m', NOITALIC = E + '23m', UNDER = E + '4m', NOUNDER = E + '24m';

// Texto visible de una línea Markdown (sin marcadores), para medir y ajustar.
function plainInline(s) {
  return String(s)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\*)/g, '$1$2')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1');
}

// Estilo de una línea: código, negrita, cursiva y enlaces. El código se aparta primero para que
// sus asteriscos no se interpreten como formato.
function inline(s) {
  const codes = [];
  let t = String(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; });
  t = t.replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => bold(a ?? b))
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\*)/g, (_, p, x) => p + ITALIC + x + NOITALIC)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, x, u) => `\x1b]8;;${u}\x07${UNDER}${x}${NOUNDER}\x1b]8;;\x07`);
  return t.replace(/\u0001(\d+)\u0001/g, (_, i) => acc(codes[+i]));
}

// Parte un texto en líneas de como mucho `width` columnas visibles (usa el texto sin marcadores).
function wrap(text, width) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = '', curLen = 0;
  for (const w of words) {
    const n = [...plainInline(w)].length;
    if (cur && curLen + 1 + n > width) { lines.push(cur); cur = w; curLen = n; }
    else { cur = cur ? cur + ' ' + w : w; curLen = cur ? curLen + (curLen ? 1 : 0) + n : n; }
  }
  if (cur || !lines.length) lines.push(cur);
  return lines;
}

class Md {
  // emit(texto) escribe en la terminal. prefix: barra de cada línea (la primera ya la ha pintado quien llama).
  constructor({ prefix = '  ', emit = () => {} } = {}) {
    this.prefix = prefix; this.emit = emit;
    this.width = Math.max(20, W() - vlen(prefix));
    this.buf = ''; this.started = false; this.blank = false;
    this.inFence = false; this.fenceLang = ''; this.table = [];
  }

  push(chunk) {
    this.buf += chunk;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.line(l); }
  }

  end() {
    if (this.buf) { const l = this.buf; this.buf = ''; this.line(l); }
    this.flushTable();
    if (this.inFence) this.closeFence();
  }

  // Escribe una línea completa; la primera no lleva barra porque quien llama ya la pintó.
  out(s = '') {
    this.emit((this.started ? this.prefix : '') + s + '\n');
    this.started = true;
    this.blank = s === '';
  }

  line(raw) {
    const l = raw.replace(/\r$/, '');
    if (this.inFence) return /^\s*```/.test(l) ? this.closeFence() : this.codeLine(l);
    const f = l.match(/^\s*```\s*([\w+.-]*)/);
    if (f) { this.flushTable(); return this.openFence(f[1]); }
    if (/^\s*\|.*\|\s*$/.test(l)) { this.table.push(l); return; }
    this.flushTable();
    if (!l.trim()) return this.emptyLine();
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) return this.paragraph(m[2], true);
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) return this.out(dim('─'.repeat(Math.min(this.width, 60))));
    if ((m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) return this.item(m[1], m[2], m[3]);
    if ((m = l.match(/^>\s?(.*)$/))) return this.quote(m[1]);
    return this.paragraph(l, false);
  }

  emptyLine() { if (!this.blank && this.started) this.out(''); else if (!this.started) { this.started = true; this.emit('\n'); this.blank = true; } }

  paragraph(text, head) {
    for (const x of wrap(text, this.width)) this.out(head ? accb(inline(x)) : inline(x));
  }

  item(indent, marker, text) {
    const depth = Math.floor(indent.length / 2), pad = '  '.repeat(depth);
    const bullet = /\d/.test(marker) ? marker : '•';
    const head = pad + acc(bullet) + ' ';
    const cont = ' '.repeat(vlen(pad) + [...bullet].length + 1);
    const lines = wrap(text, Math.max(10, this.width - cont.length));
    lines.forEach((x, i) => this.out((i ? cont : head) + inline(x)));
  }

  quote(text) {
    for (const x of wrap(text, Math.max(10, this.width - 2))) this.out(dim('▎ ') + dim(inline(x)));
  }

  openFence(lang) {
    this.inFence = true; this.fenceLang = lang || '';
    const label = this.fenceLang || __t('código');
    this.out(dim('╭─ ' + label + ' ' + '─'.repeat(Math.max(3, Math.min(60, this.width - vlen(label) - 5)))));
  }
  codeLine(l) { this.out(dim('│ ') + clipA(l, Math.max(10, this.width - 2))); }
  closeFence() {
    this.inFence = false;
    this.out(dim('╰' + '─'.repeat(Math.max(3, Math.min(60, this.width - 2)))));
  }

  // Tabla: filas consecutivas con |. La fila de guiones separa cabecera y cuerpo.
  flushTable() {
    if (!this.table.length) return;
    const rows = this.table.map(r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()));
    this.table = [];
    const isSep = r => r.every(c => /^:?-{1,}:?$/.test(c));
    const sepAt = rows.findIndex(isSep);
    const header = sepAt === 1 ? rows[0] : null;
    const body = sepAt === 1 ? rows.slice(2) : rows;
    const all = header ? [header, ...body] : body;
    const n = Math.max(...all.map(r => r.length));
    // Demasiadas columnas para la pantalla: cada fila se muestra como lista «cabecera: valor».
    if (n * 7 + 1 > this.width) {
      for (const r of body) {
        r.forEach((c, i) => {
          const h = header && header[i] ? header[i] : String(i + 1);
          wrap(c, Math.max(10, this.width - [...h].length - 4)).forEach((x, k) => this.out(k ? '    ' + inline(x) : '• ' + bold(h) + ': ' + inline(x)));
        });
        this.out('');
      }
      return;
    }
    const widths = Array.from({ length: n }, (_, c) => Math.max(3, ...all.map(r => [...plainInline(r[c] || '')].length)));
    // Si no cabe en la pantalla, se recortan las columnas más anchas.
    const avail = this.width - (n * 3 + 1);
    while (widths.reduce((a, b) => a + b, 0) > avail && Math.max(...widths) > 4) {
      const i = widths.indexOf(Math.max(...widths)); widths[i]--;
    }
    const cell = (text, w, isHead) => {
      const p = plainInline(text);
      const fit = [...p].length > w ? clip(p, w) : p;
      const padded = fit + ' '.repeat(Math.max(0, w - [...fit].length));
      return isHead ? bold(padded) : (fit === p ? inline(padded) : padded);
    };
    const bar = (l, m, r) => dim(l + widths.map(w => '─'.repeat(w + 2)).join(m) + r);
    const row = (cells, isHead) => dim('│') + widths.map((w, c) => ' ' + cell(cells[c] || '', w, isHead) + ' ').map(s => s).join(dim('│')) + dim('│');
    this.out(bar('┌', '┬', '┐'));
    if (header) { this.out(row(header, true)); this.out(bar('├', '┼', '┤')); }
    for (const r of body) this.out(row(r, false));
    this.out(bar('└', '┴', '┘'));
  }
}

// Renderizador para ask() y askBoxed(). `prefix` es la barra de cada línea.
function mdStream(prefix = '  ') {
  const md = new Md({ prefix, emit: t => require('./ui').out(t) });
  return { push: t => md.push(t), end: () => md.end() };
}

module.exports = { Md, mdStream, inline, plainInline, wrap };
