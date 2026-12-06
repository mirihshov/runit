'use strict';
// Estado compartido de la sesión (un único objeto mutable).
module.exports = {
  history: [],      // mensajes para la IA
  tok: 0, ms: 0,    // tokens acumulados / latencia de la última respuesta
  busy: false, abort: null,
  mode: null,       // override de modo (one-shot / plugins)
  execNote: '',     // qué se ejecutó/denegó, se antepone al siguiente mensaje
  shell: false,     // true = las líneas se ejecutan como shell
  query: '',        // última petición del usuario (para recuperar documentación; no cambia durante el agente)
  name: require('./names').NAME,      // nombre del comando (el del enlace con el que se ejecuta)
  term: '',         // últimas líneas de la terminal para la petición en curso
  termForce: null,  // 'on' | 'off' solo para esta llamada (-t / --no-term)
  acceptAll: false, // "aceptar todo": se ejecuta sin preguntar lo que no sea peligroso (nunca se guarda en disco)
  boxed: false,     // llamadas sueltas: respuestas en tarjeta
  think: false,     // el modelo está razonando (llegan deltas de razonamiento, aún sin respuesta)
  onRetry: null,    // aviso cuando se reintenta con más margen
  taskLabel: '',    // petición que se está ejecutando desde la cola (/queue): da nombre a la acción en /undo
  lastRun: null,    // resultado del último maybeRun: { ran, failed, denied, blocked } (lo lee la cola para marcar hecha/fallida)
  rl: null,
};
