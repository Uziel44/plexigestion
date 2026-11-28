(() => {
  'use strict';

  // ---- Configuración ----
  const TOKEN_KEY = 'plexigestion_admin_token';
  const NO_METRICS_KEY = 'plexigestion_no_metricas'; // metricas.js no cuenta las visitas de este navegador

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  // El token vive en sessionStorage (se borra al cerrar la pestaña); si el navegador lo bloquea, queda en memoria
  let token = '';
  try { token = sessionStorage.getItem(TOKEN_KEY) || ''; } catch (_) { /* sin almacenamiento */ }
  const saveToken = (value) => {
    token = value;
    try { value ? sessionStorage.setItem(TOKEN_KEY, value) : sessionStorage.removeItem(TOKEN_KEY); } catch (_) { /* sin almacenamiento */ }
  };

  const loginBox = $('#login');
  const loginMsg = $('#login-msg');
  const logoutBtn = $('#logout');
  const tabs = $('#tabs');
  const panelMetricas = $('#panel-metricas');
  const panelVideos = $('#panel-videos');
  const videoEditor = $('#video-editor');
  const confirmDlg = $('#confirm');

  class ApiError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }
  const errorText = (status) => ({
    404: 'Ese video ya no existe. Actualizamos la lista.',
    429: 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.',
    503: 'El panel todavía no está habilitado en el servidor.',
  }[status] || `Algo salió mal (código ${status}). Intentá de nuevo en un momento.`);

  // Llamada a la API. Si el servidor dice 401 (fuera del login) la sesión venció: vuelve al login.
  const api = async (path, { method = 'GET', json } = {}) => {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (json !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(json); }

    let res;
    try { res = await fetch(path, { method, headers, body: payload }); }
    catch (_) { throw new ApiError(0, 'No hay conexión con el servidor. Revisá tu internet e intentá de nuevo.'); }

    if (res.status === 401 && path !== '/api/login') {
      showLogin('Tu sesión venció. Entrá de nuevo.');
      throw new ApiError(401, '');
    }
    let data = null;
    try { data = await res.json(); } catch (_) { /* respuesta sin cuerpo */ }
    if (!res.ok) {
      // Los mensajes del servidor para estos códigos están escritos para quien usa el panel
      const detail = [400, 401, 404, 409, 429, 503].includes(res.status) && data && typeof data.error === 'string' ? data.error : '';
      throw new ApiError(res.status, detail || errorText(res.status));
    }
    return data;
  };
  const expired = (err) => err instanceof ApiError && err.status === 401;
  const messageOf = (err) => (err instanceof ApiError ? err.message : 'Algo salió mal. Intentá de nuevo.');

  // ---- Entrar / salir ----
  function showLogin(message = '') {
    saveToken('');
    videos = [];
    [videoEditor, confirmDlg].forEach((d) => { if (d.open) d.close(); });
    panelMetricas.hidden = true;
    panelVideos.hidden = true;
    tabs.hidden = true;
    logoutBtn.hidden = true;
    loginBox.hidden = false;
    loginMsg.textContent = message;
    $('#login-pass').value = '';
    $('#login-send').disabled = false;
    $('#login-send').textContent = 'Entrar';
    (message ? $('#login-pass') : $('#login-user')).focus();
  }

  function showPanel() {
    loginBox.hidden = true;
    tabs.hidden = false;
    logoutBtn.hidden = false;
    // Las visitas de quien administra desde este navegador no se cuentan en las métricas (ver metricas.js)
    try { localStorage.setItem(NO_METRICS_KEY, '1'); } catch (_) { /* sin almacenamiento */ }
    selectTab('metricas');
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const send = $('#login-send');
    send.disabled = true;
    send.textContent = 'Entrando…';
    loginMsg.textContent = '';
    try {
      const { token: t } = await api('/api/login', {
        method: 'POST',
        json: { usuario: $('#login-user').value, password: $('#login-pass').value },
      });
      saveToken(t);
      $('#login-pass').value = '';
      showPanel();
    } catch (err) {
      loginMsg.textContent = messageOf(err);
      send.disabled = false;
      send.textContent = 'Entrar';
      $('#login-pass').select();
    }
  });

  logoutBtn.addEventListener('click', () => showLogin());

  // ---- Pestañas ----
  const SECTIONS = {
    metricas: { panel: panelMetricas, load: () => loadMetricas() },
    videos: { panel: panelVideos, load: () => loadVideos() },
  };
  function selectTab(name) {
    Object.entries(SECTIONS).forEach(([key, { panel }]) => {
      panel.hidden = key !== name;
      $(`#tab-${key}`).setAttribute('aria-pressed', String(key === name));
    });
    SECTIONS[name].load();
  }
  Object.keys(SECTIONS).forEach((key) => $(`#tab-${key}`).addEventListener('click', () => selectTab(key)));
  $('#metricas-refresh').addEventListener('click', () => loadMetricas());

  // ---- Métricas (GET /api/admin/metrics; los eventos los manda metricas.js) ----
  const body = $('#metricas-cuerpo');
  const mMsg = $('#metricas-msg');
  const mLoading = $('#metricas-loading');
  let mBusy = false;

  const stat = (n, label) => { const d = el('div', 'stat'); d.append(el('b', undefined, String(n)), el('span', undefined, label)); return d; };
  function table(headers, rows, vacio) {
    if (!rows.length) return el('p', 'muted', vacio);
    const t = el('table', 'rows');
    const thead = el('thead'); const trh = el('tr');
    headers.forEach((h) => trh.append(el('th', undefined, h)));
    thead.append(trh);
    const tb = el('tbody');
    rows.forEach((r) => { const tr = el('tr'); r.forEach((c) => tr.append(el('td', undefined, String(c)))); tb.append(tr); });
    t.append(thead, tb);
    return t;
  }
  const block = (titulo, ...nodes) => { const b = el('section', 'block'); b.append(el('h3', undefined, titulo), ...nodes); return b; };
  const DEVICES = { m: 'Celular', d: 'Computadora' };
  const CTAS = {
    header: 'Botón “Agendar reunión” (arriba)',
    hero: 'Botón “Hablar por WhatsApp” (portada)',
    cierre: 'Botón “Escribinos ahora” (final)',
    flotante: 'Botón flotante',
    otro: 'Otro enlace de WhatsApp',
  };

  function renderMetricas(d) {
    body.replaceChildren();

    const t = d.traffic;
    const stats = el('div', 'stats');
    stats.append(stat(t.visits, 'visitas'), stat(t.unique, 'personas distintas'), stat(t.new, 'nuevas'), stat(t.returning, 'que volvieron'));
    body.append(stats);

    const clicks = el('div', 'stats');
    clicks.append(stat(d.whatsapp, 'clics a WhatsApp'), stat(d.noteClicks, 'clics en notas'));
    body.append(clicks);

    // Cada día: visitas arriba de la barra, fecha (día/mes) y personas distintas debajo
    const max = Math.max(1, ...d.daily.map((x) => x.visits));
    const days = el('div', 'days');
    d.daily.forEach((x) => {
      const c = el('div', 'day');
      c.title = `${x.day}: ${x.visits} visitas, ${x.unique} personas distintas`;
      const bar = el('i'); bar.style.height = `${Math.max(2, Math.round((x.visits / max) * 100))}px`;
      const val = el('b', x.visits ? 'val' : 'val zero', String(x.visits));
      c.append(val, bar, el('small', 'date', `${x.day.slice(8)}/${x.day.slice(5, 7)}`), el('small', 'ppl', `${x.unique} pers.`));
      days.append(c);
    });
    const total = d.daily.reduce((sum, x) => sum + x.visits, 0);
    body.append(block('Visitas por día (últimos 14 días)', days,
      el('p', 'foot', `Número grande = visitas del día; abajo, personas distintas. Total de los 14 días: ${total} visitas.`)));

    const f = d.funnel;
    body.append(block('Qué hace la gente',
      table(['Paso', 'Personas'], [
        ['Entraron a la web', f.visited],
        ['Abrieron una nota', f.openedNote],
        ['Tocaron un botón de WhatsApp', f.clickedWhatsapp],
      ], 'Sin datos todavía.')));

    const two1 = el('div', 'two');
    two1.append(
      block('Notas más abiertas', table(['Nota', 'Clics'], d.notes.map((n) => [n.id, n.clicks]), 'Todavía nadie abrió una nota.')),
      block('Botones de WhatsApp', table(['Botón', 'Clics'], d.ctas.map((c) => [CTAS[c.id] || c.id, c.clicks]), 'Todavía nadie tocó WhatsApp.')),
    );
    body.append(two1);

    const two2 = el('div', 'two');
    two2.append(
      block('De dónde llegan', table(['Origen', 'Visitas'], d.sources.map((o) => [o.id, o.visits]), 'Sin datos.')),
      block('Dispositivos', table(['Tipo', 'Visitas'], d.devices.map((o) => [DEVICES[o.id] || o.id, o.visits]), 'Sin datos.')),
    );
    body.append(two2);

    body.append(el('p', 'foot', 'Tus propias visitas desde este navegador no se cuentan. No se guarda ningún dato personal de quienes visitan la web. Para medir un enlace en particular (por ejemplo el de Instagram) agregale ?utm_source=instagram.'));
  }

  async function loadMetricas() {
    if (mBusy) return;
    mBusy = true;
    mLoading.hidden = false;
    mMsg.textContent = '';
    try {
      renderMetricas(await api('/api/admin/metrics'));
    } catch (err) {
      if (!expired(err)) mMsg.textContent = messageOf(err);
    } finally {
      mBusy = false;
      mLoading.hidden = true;
    }
  }

  // Anuncio para lectores de pantalla
  const say = (text, node) => { node.textContent = ''; setTimeout(() => { node.textContent = text; }, 30); };

  // -- Confirmar un borrado --
  let confirmed = null; // qué hacer si se confirma
  function askConfirm(message, action) {
    confirmed = action;
    $('#confirm-msg').textContent = message;
    confirmDlg.showModal();
    $('#confirm-no').focus();
  }
  $('#confirm-no').addEventListener('click', () => { confirmed = null; confirmDlg.close(); });
  $('#confirm-si').addEventListener('click', async () => {
    const action = confirmed;
    if (!action) return;
    confirmed = null;
    const btn = $('#confirm-si');
    btn.disabled = true;
    try { await action(); } finally { btn.disabled = false; }
  });

  // ---- Videos del carrusel (GET/POST/PUT/DELETE /api/admin/videos, PUT /api/admin/videos-order) ----
  const vList = $('#videos-lista');
  const vMsg = $('#videos-msg');
  const vStatus = $('#videos-status');
  const vLoading = $('#videos-loading');
  const vAviso = $('#videos-aviso');
  const vEditorMsg = $('#video-msg');
  const vSend = $('#video-guardar');
  let videos = [];
  let vBusy = false;
  let editingVideo = null; // video que se edita (null = nuevo)
  let savingVideo = false;

  const videoUrl = (video) => `https://www.youtube.com/shorts/${video.youtubeId}`;

  async function reloadVideos() {
    try {
      const data = await api('/api/admin/videos');
      videos = data.videos;
      vAviso.hidden = data.custom;
      renderVideos();
    } catch (err) {
      if (!expired(err)) vMsg.textContent = messageOf(err);
    }
  }
  async function loadVideos() {
    if (vBusy) return;
    vBusy = true;
    vLoading.hidden = false;
    vMsg.textContent = '';
    await reloadVideos();
    vBusy = false;
    vLoading.hidden = true;
  }

  function videoItem(video, index) {
    const li = el('li', 'card video');
    li.dataset.id = video.id;

    const num = el('span', 'num', String(index + 1));
    num.title = `Lugar ${index + 1}`;

    const thumb = el('div', 'thumb');
    const img = el('img');
    img.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.youtubeId)}/${encodeURIComponent(video.thumb)}.jpg`;
    img.alt = '';
    img.loading = 'lazy';
    thumb.append(img);

    const text = el('div', 'card-text');
    const link = el('a', 'link small', 'Ver en YouTube');
    link.href = videoUrl(video);
    link.target = '_blank';
    link.rel = 'noopener';
    text.append(el('b', undefined, video.title), link);

    const actions = el('div', 'card-actions');
    const mk = (label, aria, onClick, cls = 'btn ghost') => {
      const b = el('button', cls, label);
      b.type = 'button';
      b.setAttribute('aria-label', `${aria}: ${video.title}`);
      b.addEventListener('click', onClick);
      return b;
    };
    const up = mk('↑', 'Subir', () => moveVideo(index, index - 1, video.id), 'btn ghost icon');
    const down = mk('↓', 'Bajar', () => moveVideo(index, index + 1, video.id), 'btn ghost icon');
    up.disabled = index === 0;
    down.disabled = index === videos.length - 1;
    actions.append(
      up,
      down,
      mk('Editar', 'Editar', () => openVideoEditor(video)),
      mk('Eliminar', 'Eliminar', () => askDeleteVideo(video), 'btn ghost danger-text'),
    );

    li.append(num, thumb, text, actions);
    return li;
  }

  function renderVideos(focusId, focusWhat) {
    vList.replaceChildren(...videos.map(videoItem));
    if (!videos.length) vList.append(el('li', 'muted', 'No hay videos: en la web quedan solo las notas. Sumá uno con “Nuevo video”.'));
    if (focusId) {
      // Tras mover un video el foco sigue en la misma flecha (si todavía se puede mover)
      const li = vList.querySelector(`[data-id="${focusId}"]`);
      const btn = li && li.querySelectorAll('button')[focusWhat === 'down' ? 1 : 0];
      if (btn && !btn.disabled) btn.focus(); else if (li) li.querySelector('.card-actions button:not(:disabled)')?.focus();
    }
  }

  // Las guardadas van en fila: cada una manda el orden actual (el último gana), así varios clics rápidos no se pisan
  let videoSaveChain = Promise.resolve();
  function moveVideo(from, to, id) {
    if (from < 0 || to < 0 || to >= videos.length || from === to) return;
    const [moved] = videos.splice(from, 1);
    videos.splice(to, 0, moved);
    renderVideos(id, to < from ? 'up' : 'down');
    say(`“${moved.title}” quedó en el lugar ${to + 1} de ${videos.length}.`, vStatus);
    videoSaveChain = videoSaveChain.then(async () => {
      try {
        await api('/api/admin/videos-order', { method: 'PUT', json: { ids: videos.map((v) => v.id) } });
        vMsg.textContent = '';
        vAviso.hidden = true; // ya hay una lista guardada: la web usa esta
      } catch (err) {
        if (expired(err)) return;
        vMsg.textContent = messageOf(err);
        await reloadVideos();
      }
    });
  }

  function openVideoEditor(video) {
    editingVideo = video || null;
    $('#video-editor-titulo').textContent = video ? 'Editar video' : 'Nuevo video';
    $('#v-link').value = video ? videoUrl(video) : '';
    $('#v-titulo').value = video ? video.title : '';
    vEditorMsg.textContent = '';
    vSend.disabled = false;
    vSend.textContent = 'Guardar';
    videoEditor.showModal();
    $('#v-link').focus();
  }
  $('#video-nuevo').addEventListener('click', () => openVideoEditor(null));
  $('#video-cancelar').addEventListener('click', () => { if (!savingVideo) videoEditor.close(); });
  videoEditor.addEventListener('cancel', (e) => { if (savingVideo) e.preventDefault(); }); // Escape durante el guardado no cierra
  // Si cambia el link, el título del video anterior ya no sirve: se vacía para usar el del nuevo.
  $('#v-link').addEventListener('input', () => {
    if (editingVideo && $('#v-titulo').value === editingVideo.title) $('#v-titulo').value = '';
  });

  $('#video-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (savingVideo) return;
    const link = $('#v-link').value.trim();
    if (!link) { vEditorMsg.textContent = 'Pegá el link del video.'; $('#v-link').focus(); return; }

    savingVideo = true;
    const current = editingVideo;
    vSend.disabled = true;
    vSend.textContent = 'Comprobando en YouTube…';
    vEditorMsg.textContent = '';
    try {
      const payload = { link, title: $('#v-titulo').value };
      const saved = current
        ? await api(`/api/admin/videos/${encodeURIComponent(current.id)}`, { method: 'PUT', json: payload })
        : await api('/api/admin/videos', { method: 'POST', json: payload });
      videoEditor.close();
      await reloadVideos();
      vMsg.textContent = '';
      say(current ? `Guardamos los cambios de “${saved.title}”.` : `Sumamos el video “${saved.title}”.`, vStatus);
      if (!current) vList.querySelector(`[data-id="${saved.id}"]`)?.scrollIntoView({ block: 'center' });
    } catch (err) {
      if (!expired(err)) {
        vEditorMsg.textContent = messageOf(err);
        if (err instanceof ApiError && err.status === 404) await reloadVideos();
      }
    } finally {
      savingVideo = false;
      vSend.disabled = false;
      vSend.textContent = 'Guardar';
    }
  });

  function askDeleteVideo(video) {
    askConfirm(`¿Eliminar el video “${video.title}”? Se saca de la web (en YouTube sigue igual).`, async () => {
      try {
        await api(`/api/admin/videos/${encodeURIComponent(video.id)}`, { method: 'DELETE' });
        confirmDlg.close();
        await reloadVideos();
        say(`Eliminamos “${video.title}”.`, vStatus);
      } catch (err) {
        confirmDlg.close();
        if (!expired(err)) { vMsg.textContent = messageOf(err); await reloadVideos(); }
      }
    });
  }

  // ---- Arranque: si ya hay sesión en esta pestaña, se entra directo ----
  if (token) showPanel(); else showLogin();
})();
