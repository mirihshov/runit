'use strict';
// Retiene los bloques de código de la respuesta hasta cerrarlos y verificarlos (sintaxis con bash -n).
// Un bloque de shell con error no se muestra: se sustituye por un aviso y queda en «bad» para que la IA lo corrija.
const { syntaxError } = require('./verify');

const SHELL = /^(sh|bash|zsh|shell|console|)$/i;
const parse = s => { const m = s.match(/^```([^\n]*)\n([\s\S]*?)\n```$/); return m ? { lang: m[1].trim(), code: m[2] } : null; };

class FenceGate {
  constructor(emit) { this.emit = emit; this.buf = ''; this.inFence = false; this.bad = []; }
  push(p) { this.buf += p; this.drain(false); }
  end() { this.drain(true); }
  drain(final) {
    for (;;) {
      if (!this.inFence) {
        const i = this.buf.indexOf('```');
        if (i >= 0) { if (i) this.emit(this.buf.slice(0, i)); this.buf = this.buf.slice(i); this.inFence = true; continue; }
        const keep = final ? 0 : 2;                        // conserva 2 caracteres por si llega «``» partido
        if (this.buf.length > keep) { this.emit(this.buf.slice(0, this.buf.length - keep)); this.buf = this.buf.slice(this.buf.length - keep); }
        if (final) this.buf = '';
        return;
      }
      const nl = this.buf.indexOf('\n');
      const close = nl < 0 ? -1 : this.buf.indexOf('\n```', nl);
      if (close < 0) {
        if (!final) return;
        this.emit(this.buf); this.buf = ''; this.inFence = false; return;   // bloque sin cerrar al final: tal cual
      }
      const block = this.buf.slice(0, close + 4);
      this.buf = this.buf.slice(close + 4);
      this.inFence = false;
      this.flush(block);
    }
  }
  flush(block) {
    const b = parse(block);
    if (!b || !SHELL.test(b.lang) || !b.code.trim()) return this.emit(block);
    const raw = syntaxError(b.code);
    if (!raw) return this.emit(block);
    const why = raw.replace(/^(bash|zsh|sh): (-c: )?(line|línea) \d+: /, '');   // solo el motivo, sin el prefijo del shell
    this.bad.push({ raw: block, code: b.code, why });
    this.emit(`\n  ✖ comando no mostrado · error de sintaxis: ${why}\n`);
  }
}

module.exports = { FenceGate, parse };
