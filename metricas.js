/* ==========================================================================
   MÉTRICAS · PLEXI GESTIÓN
   Manda eventos anónimos a /api/metrics (ver server/server.js) para el panel
   /admin.html. Un identificador aleatorio por navegador para contar personas
   distintas, sin IP ni datos personales.

   Eventos: visita, click_whatsapp (cuál botón: data-cta), click_nota (qué nota de prensa).

   - El panel deja en este navegador una marca para NO contar las visitas de quien administra.
   - Si la web se abre sin servidor (doble clic), no se manda nada.
   ========================================================================== */

(() => {
  'use strict';

  const EXCLUIR = 'plexigestion_no_metricas';
  const VISITANTE = 'plexigestion_visitante';

  // Sin servidor (file://) no hay a dónde mandar los eventos
  if (location.protocol === 'file:') return;

  try {
    if (localStorage.getItem(EXCLUIR) === '1') return;
  } catch (_) { /* sin almacenamiento: se cuenta igual */ }

  const idVisitante = () => {
    try {
      let id = localStorage.getItem(VISITANTE);
      if (!id) {
        id = 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(VISITANTE, id);
      }
      return id;
    } catch (_) {
      return undefined;
    }
  };

  const track = (tipo, datos) => {
    const cuerpo = JSON.stringify(Object.assign({ tipo, visitanteId: idVisitante() }, datos || {}));
    fetch('/api/metrics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo, keepalive: true }).catch(() => {});
  };

  // De dónde llegó: ?utm_source=... (por ejemplo el enlace de Instagram) o el sitio que la enlazó
  const origen = () => {
    const utm = new URLSearchParams(location.search).get('utm_source');
    if (utm && /^[\w.\-]{1,40}$/.test(utm)) return utm.toLowerCase();
    try {
      const host = new URL(document.referrer).hostname;
      return host && host !== location.hostname ? host.replace(/^www\./, '') : 'directo';
    } catch (_) {
      return 'directo';
    }
  };

  track('visita', {
    origen: origen(),
    dispositivo: matchMedia('(max-width: 820px)').matches ? 'm' : 'd',
  });

  // Clic (o clic con la rueda, que abre en pestaña nueva) en un botón de WhatsApp o en una nota de prensa
  const alClic = (e) => {
    if (!(e.target instanceof Element)) return;
    const wa = e.target.closest('a[href^="https://wa.me/"]');
    if (wa) { track('click_whatsapp', { cta: wa.dataset.cta || 'otro' }); return; }
    const titulo = e.target.closest('a.video-card-article, a.article-card')?.querySelector('.article-title')?.textContent.trim();
    if (titulo) track('click_nota', { nota: titulo });
  };
  document.addEventListener('click', alClic);
  document.addEventListener('auxclick', (e) => { if (e.button === 1) alClic(e); });
})();
