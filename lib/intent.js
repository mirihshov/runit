'use strict';
const { cfg } = require('./config');
// ¿Lo que pide el usuario es HACER algo en su máquina, SABER/charlar, o no está claro?
//   'ask'  saludo, concepto, "cómo se hace…", explicación, texto o código → nunca se abre la vista previa de comandos
//   'do'   orden directa ("lista…", "borra…", "instala…")
//   '?'    depende de la máquina o no está claro → la IA decide y, si propone un comando, pide permiso como siempre
// Es una red de seguridad a la izquierda de la IA: aunque el modelo se emocione y proponga un comando, Runit no lo ejecuta ni lo previsualiza
// cuando la petición era una pregunta. Se desactiva con /set smartRun false.
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿¡?!.,;:"“”]/g, ' ').replace(/\s+/g, ' ').trim();

const PREFIX = /^(oye|ey|hey|mira|por favor|porfa|please|pls|ahora|entonces|pues|y|ok|vale|bueno|si|dale|a ver|quiero que|necesito que|quisiera que|te pido que|puedes|podrias|podria|puede|me puedes|me podrias|me ayudas a|ayudame a|can you|could you|i want you to)\b ?/;
const GREET = /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|hello|hi|gracias|muchas gracias|thanks|thank you|ok|vale|genial|perfecto|listo|entendido|adios|chao|bye|que tal|como estas|como andas|quien eres|que eres|que puedes hacer|ayuda|help)( .{0,20})?$/;
const DO = new RegExp('^(' + [
  'lista|listar|muestra|mostrar|ensena|ver|abre|abrir|crea|crear|borra|borrar|elimina|eliminar|instala|instalar|desinstala|desinstalar|ejecuta|ejecutar|ejecutalo|corre|correr|lanza|lanzar|inicia|iniciar|arranca|arrancar|deten|detener|para|parar',
  'copia|copiar|mueve|mover|renombra|renombrar|ponme|listame|comprime|comprimir|descomprime|descomprimir|extrae|extraer|busca|buscar|encuentra|encontrar|cuenta|contar|mata|matar|reinicia|reiniciar|apaga|apagar|enciende|actualiza|actualizar|descarga|descargar|sube|subir',
  'clona|clonar|haz|hacer|arregla|arreglar|corrige|corregir|cambia|cambiar|genera|generar|pon|poner|activa|activar|desactiva|desactivar|monta|montar|desmonta|limpia|limpiar|ordena|ordenar|guarda|guardar|compila|compilar|prueba|probar|testea|revisa|revisar|comprueba|comprobar|checa|dame|pasame|mide|medir|calcula|compara|filtra|une|junta|separa|renombra|navega|ve a|ir a|entra|sal de|cd|ls|git|sudo',
  'do it|go ahead|run it|list|show|open|create|delete|remove|install|uninstall|run|execute|start|stop|kill|copy|move|rename|compress|extract|find|search|count|restart|update|download|upload|clone|fix|change|generate|make|set|enable|disable|mount|clean|sort|save|build|test|check|give me',
].join('|') + ')(lo|la|los|las|me|nos|te)?\\b');
const KNOW = new RegExp('^(' + [
  'que es|que son|que significa|que quiere decir|que hace|que hacen|que diferencia|cual es la diferencia|cual es el|cual es la|cuales son|cual',
  'como funciona|como funcionan|como se|como puedo|como hago|como hacer|como|por que|porque|para que|para que sirve|cuando|donde|quien|cuanto|cuantos|cuantas',
  'explica|explicame|explicar|define|resume|resumeme|traduce|redacta|escribe un|escribeme|cuentame|dime (que es|que son|como|por que|para que|cual)|hablame|recomiendame|sugiere|opina|ejemplo|ejemplos|diferencia|diferencias',
  'what is|what are|what does|how do|how does|how to|how can|why|when|where|who|which|explain|tell me|describe|difference|difference between',
].join('|') + ')\\b');
// Cosas que solo la máquina del usuario sabe: ahí sí puede hacer falta ejecutar algo.
const LOCAL = /\b(aqui|esta carpeta|este directorio|esta ruta|este proyecto|este repo|mi (pc|equipo|sistema|maquina|disco|carpeta|home|red|ip|ram|memoria|cpu)|tengo|tenemos|instalad[oa]s?|libre|libres|ocupa|ocupan|pesa|pesan|peso|tamano|cuantos archivos|cuantas lineas|disponible|corriendo|ejecutandose|abiertos?|puerto|puertos|proceso|procesos|servicio|servicios|version (de|que)|actual|ahora mismo|ultimo|ultimos)\b|(^|\s)(\.{1,2}\/|~\/|\/[a-z])/;

function intent(text) {
  let t = norm(String(text).split('\n---\n')[0]).slice(0, 400);
  for (let i = 0; i < 3 && PREFIX.test(t); i++) t = t.replace(PREFIX, '');
  if (!t || GREET.test(t)) return 'ask';
  if (DO.test(t)) return 'do';
  if (KNOW.test(t)) return LOCAL.test(t) ? '?' : 'ask';
  if (/^[\w.\-\/~]+( |$)/.test(t) && /^(ls|cd|cat|grep|find|git|npm|node|python3?|pip3?|docker|make|curl|wget|ssh|tar|df|du|ps|top|kill|systemctl|apt|dnf|pacman|brew|chmod|chown|mkdir|rm|cp|mv|touch|echo|head|tail|sed|awk|sort|which|man)\b/.test(t)) return 'do';
  return '?';
}

// ¿Se pueden ejecutar los comandos que proponga la IA para esta petición?
const canRun = (text, mode) => mode === 'cmd' || mode === 'agent' || intent(text) !== 'ask';

// ── Clasificación con el modelo ──────────────────────────────────────────────
// La regex decide lo claro: saludos y órdenes que empiezan por verbo de acción. Para lo demás (preguntas con
// palabras de comando, frases ambiguas) le pregunta al modelo una sola palabra. Si falla, tarda o responde
// algo que no sea la palabra, vale la regex. Solo se llama cuando la respuesta trae comandos (ver exec.gate).
const CLASS_SYSTEM = 'Clasifica la petición del usuario con UNA sola palabra y nada más:\n' +
  'PREGUNTA = quiere saber, entender, charlar o un texto; no hace falta ejecutar nada en su equipo.\n' +
  'ORDEN = quiere que se haga algo en su equipo (listar, borrar, instalar, abrir, cambiar, comprobar…).\n' +
  'DUDA = no se puede saber.';
const cache = new Map();

async function intentAsync(text) {
  const base = intent(text);
  if (cfg.llmIntent === false || base === 'do' || GREET.test(norm(text))) return base;
  const k = norm(text).slice(0, 400);
  if (cache.has(k)) return cache.get(k);
  let v = base;
  try {
    const { raw } = require('./api');
    const r = await raw({ system: CLASS_SYSTEM, messages: [{ role: 'user', content: String(text).slice(0, 400) }],
      stream: false, maxTokens: 32, retries: 0, timeoutMs: 4000, fallback: false });
    const w = norm(r.text).replace(/[^a-z]/g, '');             // solo cuenta si responde exactamente la palabra
    if (w === 'pregunta') v = 'ask'; else if (w === 'orden') v = 'do'; else if (w === 'duda') v = '?';
  } catch {}
  if (cache.size > 200) cache.clear();
  cache.set(k, v);
  return v;
}

module.exports = { intent, canRun, intentAsync };
