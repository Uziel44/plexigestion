'use strict';

// Prueba el panel (admin.html + admin.js) en un DOM de jsdom, con la API de mentira.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

const METRICS = {
  days: 30,
  traffic: { visits: 12, unique: 7, new: 5, returning: 2 },
  daily: Array.from({ length: 14 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, visits: i, unique: i })),
  funnel: { visited: 7, openedNote: 3, clickedWhatsapp: 2 },
  whatsapp: 4,
  noteClicks: 6,
  notes: [{ id: 'Nota <b>de prueba</b>', clicks: 6 }],
  ctas: [{ id: 'flotante', clicks: 4 }],
  sources: [{ id: 'instagram', visits: 12 }],
  devices: [{ id: 'm', visits: 12 }],
};
const VIDEOS = {
  custom: false,
  videos: [
    { id: 'v_semilla01', youtubeId: 'hz-stoHtwWw', title: 'Primero', thumb: 'hqdefault' },
    { id: 'v_semilla02', youtubeId: 'Y87fCYDCPw8', title: 'Segundo', thumb: 'oardefault' },
  ],
};

async function panel() {
  const errors = new VirtualConsole();
  const failures = [];
  errors.on('jsdomError', (err) => failures.push(err.message));
  const dom = new JSDOM(read('admin.html'), { url: 'https://gestion.plexi.com.ar/admin.html', runScripts: 'outside-only', virtualConsole: errors });
  const { window } = dom;
  window.sessionStorage.setItem('plexigestion_admin_token', 'token-de-prueba');
  const calls = [];
  window.fetch = async (url, options) => {
    calls.push({ url, method: options.method, auth: options.headers.Authorization });
    const data = url === '/api/admin/metrics' ? METRICS : VIDEOS;
    return { ok: true, status: 200, json: async () => data };
  };
  window.eval(read('admin.js'));
  await tick();
  return { window, calls, failures };
}

test('panel: solo tiene las pestañas Métricas y Videos', async () => {
  const { window, failures } = await panel();
  assert.deepEqual([...window.document.querySelectorAll('.tab')].map((t) => t.textContent), ['Métricas', 'Videos']);
  assert.equal(window.document.title, 'Panel — Plexi Gestión');
  assert.deepEqual(failures, []);
  window.close();
});

test('panel: con sesión muestra las métricas con notas y botones de gestión, y excluye este navegador', async () => {
  const { window, calls, failures } = await panel();
  const text = window.document.querySelector('#metricas-cuerpo').textContent;
  for (const expected of ['clics a WhatsApp', 'clics en notas', 'Abrieron una nota', 'Nota <b>de prueba</b>', 'Botón flotante', 'instagram', 'Celular']) {
    assert.ok(text.includes(expected), `falta «${expected}»`);
  }
  assert.deepEqual(calls[0], { url: '/api/admin/metrics', method: 'GET', auth: 'Bearer token-de-prueba' });
  assert.equal(window.localStorage.getItem('plexigestion_no_metricas'), '1');
  assert.deepEqual(failures, []);
  window.close();
});

test('panel: la pestaña Videos lista los videos con subir, bajar, editar y eliminar', async () => {
  const { window, failures } = await panel();
  window.document.querySelector('#tab-videos').click();
  await tick();
  const items = [...window.document.querySelectorAll('#videos-lista > li')];
  assert.deepEqual(items.map((li) => li.querySelector('b').textContent), ['Primero', 'Segundo']);
  assert.deepEqual([...items[0].querySelectorAll('button')].map((b) => b.textContent), ['↑', '↓', 'Editar', 'Eliminar']);
  assert.equal(window.document.querySelector('#videos-aviso').hidden, false);
  assert.deepEqual(failures, []);
  window.close();
});
