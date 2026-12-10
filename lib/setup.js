'use strict';
const { __t } = require('./i18n');
// rit --setup: asistente de primera vez. Pregunta lo esencial y lo guarda con los mismos comandos de siempre.
const { NAME } = require('./names');
const { cfg, ready, save } = require('./config');
const { out, bold, dim, acc, select } = require('./ui');
const { loadHome, homeCmd } = require('./home');
const T = require('./themes');
const G = require('./osguide');

const step = (n, total, title) => out(`\n  ${dim(`${n}/${total}`)} ${bold(title)}\n`);

async function run(ctx = {}) {
  if (!process.stdin.isTTY) {
    out(`\n  ${NAME} --setup ${__t('necesita una terminal interactiva. Sin ella:')} ${NAME} --api key <${__t('clave')}> · ${NAME} --home theme <${__t('tema')}> · ${NAME} --home set prompt.mode <${__t('modo')}>\n\n`);
    return;
  }
  const api = require('./commands').registry.get('api');
  const q = ctx.q || (async () => '');
  const total = 8;
  out(`\n  ${acc('▓▒░')} ${bold(`${NAME} · configuración inicial`)}\n  ${dim(__t('Enter mantiene el valor actual. Todo se puede cambiar después con los comandos de siempre.'))}\n`);

  step(1, total, 'Idioma / Language');
  const langs = [{ label: 'Español', desc: 'es', value: 'es' }, { label: 'English', desc: 'en', value: 'en' }, { label: 'Esperanto', desc: 'eo', value: 'eo' }];
  const { cfg: C } = require('./config');
  const lp = await select(langs.map(l => ({ ...l, mark: l.value === C.lang ? '●' : '' })), { title: [acc('  Idioma / Language')], start: Math.max(0, langs.findIndex(l => l.value === C.lang)), max: 4, echo: false });
  if (lp) { await require('./commands').registry.get('lang').run(lp.value, ctx); out(`  ${acc('✔')} ${lp.value}\n`); }

  step(2, total, __t('Sistema operativo'));
  out(`  ${dim(__t('Elige el tuyo: /guia te muestra la guía de instalación de ese sistema.'))}\n`);
  const sysPick = await select(G.OSES.map(o => ({ label: `${o.icon}  ${o.label}`, desc: o.id, value: o.id, mark: o.id === cfg.system ? '●' : '' })),
    { title: [acc('  Sistema'), dim('  ● = actual')], start: Math.max(0, G.IDS.indexOf(cfg.system)), max: 8, echo: false });
  if (sysPick) { cfg.system = sysPick.value; save(); out(`  ${acc('✔')} ${__t('sistema')}: ${G.label(sysPick.value)}\n`); }

  step(3, total, __t('Clave de la API'));
  if (ready()) out(`  ${dim(__t('ya configurada') + ' (' + cfg.provider + ' · ' + cfg.model + ')')}\n`);
  const key = (await q(dim(ready() ? '  ' + __t('nueva clave (Enter = mantener)') + ' › ' : '  ' + __t('clave') + ' › '))).trim();
  if (key) { api.run('key ' + key, {}); out(`  ${acc('✔')} clave guardada\n`); }

  step(4, total, __t('Modelo'));
  const model = (await q(dim(`  ${__t('modelo')} (Enter = ${cfg.model}) › `))).trim();
  if (model) { api.run('model ' + model, {}); out(`  ${acc('✔')} modelo: ${model}\n`); }

  step(5, total, __t('Tema del panel y de los menús'));
  const all = T.allThemes(loadHome().conf);
  const cur = T.effective(loadHome().conf).name;
  const pick = await select(Object.keys(all).map(n => ({ label: n, desc: all[n].desc || '', value: n, mark: n === cur ? '●' : '' })),
    { title: [acc('  Tema'), dim('  ● = actual')], start: Math.max(0, Object.keys(all).indexOf(cur)), max: 12, echo: false });
  if (pick && pick.value !== cur) { homeCmd('theme ' + pick.value); out(`  ${acc('✔')} tema: ${pick.value}\n`); }

  step(6, total, __t('Prompt de la sesión'));
  const pm = await select([
    { label: 'runit', desc: __t('diseño de Runit: marco con hora, estado, equipo y ruta (por defecto)'), value: 'runit' },
    { label: 'ps1', desc: __t('plantilla estilo bash: usuario@equipo y ruta'), value: 'ps1' },
    { label: 'starship', desc: __t('usa tu starship'), value: 'starship' },
  ], { title: [acc('  Prompt')], max: 6, echo: false });
  if (pm) { homeCmd('set prompt.mode ' + pm.value); out(`  ${acc('✔')} prompt: ${pm.value}\n`); }

  step(7, total, __t('Iconos Nerd Font'));
  out(`  ${dim(__t('Los iconos Nerd Font solo se ven si la terminal usa una Nerd Font.'))}\n`);
  if (cfg.system === 'windows') out(`  ${dim(__t('En Windows: instálala en Windows y elígela en el perfil de Ubuntu de Windows Terminal.'))}\n`);
  const nf = await select([
    { label: __t('no, usar ▓▒░'), desc: __t('el marcador de Runit'), value: 'no' },
    { label: __t('sí, elegir un icono'), desc: __t('lista de iconos Nerd Font'), value: 'si' },
  ], { title: [acc('  Nerd Font')], max: 4, echo: false });
  if (nf && nf.value === 'si') await require('./commands').registry.get('promptmark').run('', ctx);

  step(8, total, __t('Resumen al abrir la sesión'));
  const fs = await select([
    { label: __t('no mostrar'), desc: __t('nada al abrir'), value: 'off' },
    { label: 'runit', desc: __t('datos de Runit con su logo'), value: 'runit' },
    { label: 'fastfetch', desc: __t('tu fastfetch (si lo tienes instalado)'), value: 'fastfetch' },
  ], { title: [acc('  Resumen')], max: 6, echo: false });
  if (fs) {
    if (fs.value === 'off') homeCmd('set fetch.show off');
    else { homeCmd('set fetch.show start'); homeCmd('set fetch.source ' + fs.value); }
    out(`  ${acc('✔')} resumen: ${fs.value}\n`);
  }

  const guia = cfg.system ? `  ${__t('Guía de tu sistema:')} ${bold(NAME + ' --guia')}` : '';
  out(`\n  ${bold(__t('Listo.'))} ${__t('Comprueba la instalación con')} ${bold(NAME + ' --doctor')}.${guia ? '\n' + guia : ''}\n\n`);
}

module.exports = { run };
