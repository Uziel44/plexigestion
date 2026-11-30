'use strict';

// Prueba la parte web (index.html + js/script.js + metricas.js) en un DOM de jsdom, con fetch de mentira.
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

// El carrusel se mueve con requestAnimationFrame: si una ventana queda abierta, el proceso de pruebas no termina.
const open = [];
afterEach(() => open.splice(0).forEach((window) => window.close()));

function page({ response, storage = {} } = {}) {
  const dom = new JSDOM(read('index.html'), {
    url: 'https://gestion.plexi.com.ar/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const { window } = dom;
  open.push(window);
  window.matchMedia = () => ({ matches: false });
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  const calls = [];
  window.fetch = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : undefined });
    if (response instanceof Error) throw response;
    return response ?? { ok: false, json: async () => ({}) };
  };
  window.document.addEventListener('click', (e) => e.preventDefault()); // jsdom no navega
  return { window, calls, run: (file) => window.eval(read(file)) };
}

const ok = (data) => ({ ok: true, json: async () => data });
const cards = (window) =>
  [...window.document.querySelectorAll('#videos .video-track > .video-card')].map((card) =>
    card.matches('.video-card-article') ? 'nota' : card.querySelector('iframe').getAttribute('src').split('/').pop());
const ORIGINAL = ['hz-stoHtwWw', 'nota', 'Y87fCYDCPw8', 'nota', 'nota'];

async function carousel(response) {
  const p = page({ response });
  p.run('js/script.js');
  await tick();
  const result = { order: cards(p.window), calls: p.calls };
  p.window.close();
  return result;
}

test('carrusel: sin ediciones en el panel la página queda como está', async () => {
  const { order, calls } = await carousel(ok({ custom: false }));
  assert.deepEqual(order, ORIGINAL);
  assert.ok(calls.some((c) => c.url === '/api/videos'), 'tiene que consultar la lista del panel');
});

test('carrusel: con lista del panel van sus videos en orden y después las 3 notas', async () => {
  const videos = [{ youtubeId: 'dQw4w9WgXcQ', title: 'Nuevo <b>' }, { youtubeId: 'Y87fCYDCPw8', title: 'Corea' }];
  const p = page({ response: ok({ custom: true, videos }) });
  p.run('js/script.js');
  await tick();
  assert.deepEqual(cards(p.window), ['dQw4w9WgXcQ', 'Y87fCYDCPw8', 'nota', 'nota', 'nota']);
  const frame = p.window.document.querySelector('#videos .video-track iframe');
  assert.equal(frame.getAttribute('src'), 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  assert.equal(frame.getAttribute('title'), 'Nuevo <b>');
  assert.equal(frame.getAttribute('loading'), 'lazy');
  assert.ok(frame.hasAttribute('allowfullscreen'));
  p.window.close();
});

test('carrusel: si el panel borró todos los videos quedan solo las notas', async () => {
  assert.deepEqual((await carousel(ok({ custom: true, videos: [] }))).order, ['nota', 'nota', 'nota']);
});

test('carrusel: descarta ids inválidos', async () => {
  const videos = [{ youtubeId: '"><script>x', title: 'malo' }, { youtubeId: 'dQw4w9WgXcQ', title: 'bueno' }];
  assert.deepEqual((await carousel(ok({ custom: true, videos }))).order, ['dQw4w9WgXcQ', 'nota', 'nota', 'nota']);
});

test('carrusel: si el backend falla o responde raro, no toca nada', async () => {
  assert.deepEqual((await carousel(new Error('sin red'))).order, ORIGINAL);
  assert.deepEqual((await carousel({ ok: false, json: async () => ({}) })).order, ORIGINAL);
  assert.deepEqual((await carousel(ok({ custom: true, videos: 'no-es-lista' }))).order, ORIGINAL);
});

test('la página carga metricas.js y cada botón de WhatsApp está identificado', () => {
  const { window } = page();
  assert.ok(window.document.querySelector('script[src="metricas.js"][defer]'));
  const ctas = [...window.document.querySelectorAll('a[href^="https://wa.me/"]')].map((a) => a.dataset.cta);
  assert.deepEqual(ctas, ['header', 'hero', 'cierre', 'flotante']);
  window.close();
});

test('mantenimiento: justo antes de los ejemplos hay botones al dashboard y a la explicación', () => {
  const { window } = page();
  const section = window.document.querySelector('#mantenimiento');
  assert.ok(section, 'falta la sección de mantenimiento');
  assert.equal(section.nextElementSibling, window.document.querySelector('#videos'));
  const links = [...section.querySelectorAll('a')].map((a) => [a.textContent.trim(), a.getAttribute('href')]);
  assert.deepEqual(links, [['Ver el dashboard', 'dashboard.html'], ['Saber más', 'mantenimiento.html']]);
  for (const [, href] of links) assert.ok(fs.existsSync(path.join(ROOT, href)), `no existe ${href}`);
  window.close();
});

test('métricas: manda la visita, los clics a WhatsApp y los clics a notas', async () => {
  const p = page();
  p.run('metricas.js');
  const { document } = p.window;
  const click = (selector) => document.querySelector(selector).dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  click('a[data-cta="hero"] svg');
  click('.video-card-article .article-title');
  click('.article-card .article-tag');
  await tick();

  assert.ok(p.calls.every((c) => c.url === '/api/metrics'));
  const events = p.calls.map((c) => c.body);
  assert.deepEqual(events.map((e) => e.tipo), ['visita', 'click_whatsapp', 'click_nota', 'click_nota']);
  assert.equal(events[0].origen, 'directo');
  assert.equal(events[0].dispositivo, 'd');
  assert.match(events[0].visitanteId, /^v_/);
  assert.equal(events[1].cta, 'hero');
  assert.match(events[2].nota, /^ISO 9001 dispara las ventas/);
  assert.equal(events[3].nota, 'Cómo transformar datos en valor para tu negocio');
  p.window.close();
});

test('métricas: no cuenta el navegador de quien administra', async () => {
  const p = page({ storage: { plexigestion_no_metricas: '1' } });
  p.run('metricas.js');
  await tick();
  assert.deepEqual(p.calls, []);
  p.window.close();
});
