// =====================================================================
//  LoEntrego · Admin — Panel de administrador (estilo "Noche")
//
//  SIN DATOS DE EJEMPLO. En admin.loentrego.com todo sale de la API (GET /api/admin/…):
//  repartidores, comercios, enlaces de registro y solicitudes de "Únete".
//  Los pedidos y la liquidación llegan con la siguiente parte de la API (necesita Google
//  para ubicar direcciones); mientras tanto esas vistas muestran lo que hay: nada.
//  En GitHub Pages / local (sin servidor) lo que se toque queda solo en este navegador.
// =====================================================================
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------- Catálogos (mismos que AppWeb) ----------
  const ZONAS = { bogota: 'Bogotá', funza: 'Funza', soacha: 'Soacha' };
  // Cadena de custodia: cada paso lo confirma quien recibe (comercio → bodega → repartidor → cliente)
  const ESTADOS = {
    por_recoger:  { label: 'Por recoger',  paso: 0, tono: 'wait' },
    recogido:     { label: 'Recogido',     paso: 1, tono: 'move' },
    en_bodega:    { label: 'En bodega',    paso: 2, tono: 'wait' },
    en_reparto:   { label: 'En reparto',   paso: 3, tono: 'move' },
    devolucion:   { label: 'Devolución',   paso: 3, tono: 'fail' },
    entregado:    { label: 'Entregado',    paso: 4, tono: 'ok' },
    no_entregado: { label: 'Devuelto al comercio', paso: -1, tono: 'fail' },
    cancelado:    { label: 'Cancelado',    paso: -1, tono: 'fail' },
  };
  const FLUJO = ['por_recoger', 'recogido', 'en_bodega', 'en_reparto', 'entregado'];
  // Guía de 10 dígitos en bloques, como un celular: 100 000 0008
  const guia = (g) => (/^\d{10}$/.test(String(g)) ? `${String(g).slice(0, 3)} ${String(g).slice(3, 6)} ${String(g).slice(6)}` : String(g || ''));
  const intento = (o) => (o.reintentos > 0 ? `<span class="pill pill-intento">Intento ${o.reintentos + (o.estado === 'devolucion' ? 0 : 1)}</span>` : '');
  const FINALES = ['entregado', 'no_entregado', 'cancelado'];
  // Mismos motivos que la base (motivo_evento)
  const MOTIVOS = { no_contesta: 'No contesta', direccion_errada: 'Dirección errada', rechazado: 'Rechazó el pedido', ausente: 'No había nadie',
    reprogramado: 'Reprogramado', no_se_pudo_recoger: 'No se pudo recoger', otro: 'Otro motivo' };
  // Pasos que puede dar soporte desde el panel (los mismos que permite la base)
  const SIGUIENTES = { por_recoger: ['recogido', 'cancelado'], recogido: ['en_bodega', 'cancelado'], en_bodega: ['en_reparto', 'no_entregado', 'cancelado'],
    en_reparto: ['entregado', 'devolucion'], devolucion: ['entregado', 'en_bodega'] };
  const ACCION = { recogido: 'Marcar recogido', en_bodega: 'Recibir en bodega', en_reparto: 'Salir a reparto', entregado: 'Marcar entregado',
    devolucion: 'Novedad · devolución', no_entregado: 'Devolver al comercio', cancelado: 'Cancelar pedido' };

  const RIDERS = [];   // llegan de GET /api/admin/repartidores
  // Cada repartidor tiene un color (el mismo en el mapa de zonas)
  const COLORES_REP = ['#8FD3FF', '#FFB547', '#FF8FB1', '#7EE0C3', '#C3B9FF', '#FF9F6E', '#6FA8FF', '#F2DE6B'];
  const riderStyle = (id) => `style="--c:${COLORES_REP[Math.max(0, RIDERS.findIndex((r) => r.id === id)) % COLORES_REP.length]}"`;
  // El mapa de zonas usa esta lista para asignar repartidores a cada zona
  window.LEAdmin = { riders: RIDERS, toast: (...a) => toast(...a) };
  // Quién entró (con la API saldrá de la sesión)
  const API = !!(window.LESesion && LESesion.real);
  // ---------- Pedidos del servidor ----------
  let PEDIDOS = [];
  // "Hoy" es la jornada de hoy (2:00 a. m. a 2:00 a. m., Bogotá) y lo decide la base (de_hoy, cerrado_hoy):
  //  creado hoy ≠ abierto. Un pedido abierto de días anteriores sigue "en curso", pero no es "de hoy".
  const creadoHoy = (o) => o.de_hoy !== false;
  const cerradoHoy = (o) => FINALES.includes(o.estado) && (o.cerrado_hoy !== undefined ? o.cerrado_hoy : true);
  const TZ = { timeZone: 'America/Bogota' };
  // "14:05" si fue hoy; "dom 20 dic · 14:05" si fue otro día (hora de Bogotá)
  const diaBog = (d) => d.toLocaleDateString('en-CA', TZ);
  const horaDe = (iso) => {
    if (!iso) return null;
    const d = new Date(iso), hh = d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false, ...TZ });
    return diaBog(d) === diaBog(new Date()) ? hh : `${d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', ...TZ }).replace(',', '').replace(' de ', ' ')} · ${hh}`;
  };
  function pedidoUI(p) {
    const h = [['por_recoger', horaDe(p.creado)]];
    if (p.recogido_en) h.push(['recogido', horaDe(p.recogido_en)]);
    if (p.en_bodega_en) h.push(['en_bodega', horaDe(p.en_bodega_en)]);
    if (p.en_camino_en) h.push(['en_reparto', horaDe(p.en_camino_en)]);
    if (p.estado === 'devolucion' && p.novedad) h.push(['devolucion', horaDe(p.novedad.ocurrido)]);
    if (['entregado', 'no_entregado', 'cancelado'].includes(p.estado)) h.push([p.estado, horaDe(p.cerrado_en)]);
    return { ...p, historial: h, nombre: p.destinatario_nombre, telefono: p.destinatario_telefono, zona: '', repartidor: p.repartidor_entrega_id,
      motivo: p.novedad ? p.novedad.motivo : null, nota: p.novedad ? p.novedad.nota : null };
  }
  // Fecha de entrega: la programada; si ya se entregó, el día en que se entregó de verdad
  const fechaTxt = (d) => d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' });
  const fechaEntrega = (o) => (o.estado === 'entregado' && o.cerrado_en ? fechaTxt(new Date(Date.parse(o.cerrado_en) - 2 * 3600e3)) : o.fecha_entrega ? fechaTxt(new Date(o.fecha_entrega + 'T12:00:00-05:00')) : '—');
  const ponerPedido = (p) => { const o = pedidoUI(p); const i = PEDIDOS.findIndex((x) => x.id === o.id); if (i >= 0) PEDIDOS[i] = o; else PEDIDOS.unshift(o); document.dispatchEvent(new CustomEvent('le:orders')); return o; };
  async function cargarPedidos() {
    PEDIDOS = (await LESesion.pedir('GET', '/api/admin/pedidos')).pedidos.map(pedidoUI);
    document.dispatchEvent(new CustomEvent('le:orders'));
  }
  const ADMIN = { nombre: 'Equipo técnico', rol: 'Admin', correo: '', celular: '' };   // se llena con GET /api/yo

  // ---------- Utilidades ----------
  const money = (n) => (Number(n) < 0 ? '−' : '') + '$' + Math.abs(Number(n || 0)).toLocaleString('es-CO');
  const fmt = (n) => Number(n || 0).toLocaleString('es-CO');
  const initials = (name) => String(name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const phone = (v) => String(v).replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
  const now = () => new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Bogota' });
  const riderOf = (o) => o.repartidor || '';
  const rider = (id) => RIDERS.find((r) => r.id === id) || { id: '', nombre: 'Sin repartidor', celular: '' };
  const lastTime = (o) => (o.historial || []).at(-1)?.[1] || '';

  // ---------- Datos de prueba compartidos ----------
  const KEY = 'loentrego-pedidos-v3';          // v3: sin datos de ejemplo (lo guardado antes se ignora)
  const EXTRAS_KEY = 'loentrego-pedidos-extras-v3';
  const SEED = [];     // sin pedidos de ejemplo
  const EXTRAS = [];

  // Pedidos guardados con el formato viejo (LE-1042) pasan a 3 letras + 7 números (LOE-0001042)
  const migrarCodigo = (o) => (o && /^LE-\d+$/.test(o.codigo) ? { ...o, codigo: 'LOE-' + o.codigo.slice(3).padStart(7, '0') } : o);

  const store = {
    all() {
      if (API) return PEDIDOS.slice();   // GET /api/admin/pedidos (lo abierto y lo de la jornada)
      let list;
      try { list = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { list = null; }
      if (!Array.isArray(list)) list = structuredClone(SEED);
      else if (list.some((o) => /^LE-\d+$/.test(o?.codigo))) { list = list.map(migrarCodigo); this.save(list, true); }
      // Agrega una sola vez los pedidos de los otros repartidores
      let extrasDone = false;
      try { extrasDone = localStorage.getItem(EXTRAS_KEY) === '1'; } catch { /* sin almacenamiento */ }
      if (!extrasDone && !list.some((o) => o.id === 'x1')) {
        list = [...list, ...structuredClone(EXTRAS)];
        this.save(list, true);
        try { localStorage.setItem(EXTRAS_KEY, '1'); } catch { /* modo privado */ }
      }
      return list;
    },
    save(list, silent = false) {
      if (API) return;
      try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* modo privado */ }
      if (!silent) document.dispatchEvent(new CustomEvent('le:orders'));
    },
    get(id) { return this.all().find((o) => o.id === id) || HIST_PED.get(id); },
    update(id, fn) {
      const list = this.all();
      const o = list.find((x) => x.id === id);
      if (!o) return null;
      fn(o);
      this.save(list);
      return o;
    },
    reset() {
      try { localStorage.removeItem(EXTRAS_KEY); } catch { /* */ }
      this.save(structuredClone(SEED), true);
      this.all();
      document.dispatchEvent(new CustomEvent('le:orders'));
    },
  };
  // Cambios hechos en otra pestaña (p. ej. el repartidor en AppWeb)
  window.addEventListener('storage', (e) => { if (e.key === KEY) document.dispatchEvent(new CustomEvent('le:orders')); });

  // ---------- Piezas ----------
  const pill = (estado) => `<span class="pill" data-tono="${ESTADOS[estado].tono}">${ESTADOS[estado].label}</span>`;

  function track(o) {
    const fail = o.estado === 'no_entregado' || o.estado === 'cancelado';
    const reached = fail ? Math.max(0, ...(o.historial || []).map(([e]) => ESTADOS[e]?.paso ?? 0)) : ESTADOS[o.estado].paso;
    const nodes = FLUJO.map((_, i) => {
      let c = i <= reached ? 'done' : '';
      if (!fail && i === reached && o.estado !== 'entregado') c += ' current';
      if ((fail && i === FLUJO.length - 1) || (o.estado === 'devolucion' && i === reached)) c = 'fail';
      return `<i class="tk-node ${c}" style="--i:${i}"></i>`;
    }).join('');
    return `<span class="tk" data-estado="${o.estado}" style="--p:${reached / (FLUJO.length - 1)}" aria-hidden="true"><i class="tk-fill"></i>${nodes}</span>`;
  }

  function toast(msg, type = 'ok') {
    const region = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.dataset.type = type;
    el.textContent = msg;
    region.append(el);
    setTimeout(() => { el.dataset.leaving = ''; setTimeout(() => el.remove(), 250); }, 2600);
  }

  // Números que suben al entrar a una vista
  function countUp(root) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    $$('[data-count-to]', root).forEach((el) => {
      const target = Number(el.dataset.countTo) || 0;
      const isMoney = el.dataset.money === '1';
      const t0 = performance.now();
      const dur = 700;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const v = Math.round(target * (1 - Math.pow(1 - k, 3)));
        el.textContent = isMoney ? money(v) : v;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ---------- Navegación entre vistas ----------
  const VIEWS = {
    resumen: { title: 'Resumen del día', render: renderResumen },
    pedidos: { title: 'Pedidos', render: renderPedidos },
    cuentas: { title: 'Cuentas', render: renderCuentas },
    mapa: { title: 'Mapa de despacho', render: () => window.LEMapa && window.LEMapa.montar() },
    liquidacion: { title: 'Pedidos', render: renderLiquidacion },   // vive dentro de Pedidos (interruptor arriba)
  };
  let view = 'resumen';

  function go(v, { push = true } = {}) {
    // Las direcciones viejas (#repartidores, #comercios) abren Cuentas en esa pestaña
    if (v === 'repartidores' || v === 'comercios') { cuentaTipo = v; v = 'cuentas'; }
    if (v === 'enlaces') { v = 'cuentas'; verEnlaces = true; }    // Enlaces ahora vive en Cuentas (Añadir)
    if (v === 'intercambio') v = 'mapa';
    if (v === 'historial') v = 'pedidos';   // el historial vive dentro de Pedidos
    if (v === 'bodega') { v = 'pedidos'; history.replaceState(null, '', '#pedidos'); setTimeout(abrirBodega, 0); }   // la bodega es la ventana "Escanear repartidor" de Pedidos                            // Intercambio ahora es "Pasar pedidos" en el mapa
    if (!VIEWS[v]) v = 'resumen';
    view = v;
    const enMenu = v === 'liquidacion' ? 'pedidos' : v;
    $$('[data-nav]').forEach((a) => a.setAttribute('aria-current', a.dataset.nav === enMenu ? 'page' : 'false'));
    $$('[data-pl]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pl === v)));
    $$('.view').forEach((s) => { s.hidden = s.id !== 'view-' + v; });
    document.body.dataset.vista = v;
    if (typeof cerrarBodega === 'function') cerrarBodega();
    if (document.getElementById('drawer')?.dataset.state === 'open') closeDrawer();   // el detalle de un pedido no se queda encima de otra pantalla
    $('#page-title').textContent = VIEWS[v].title;
    VIEWS[v].render();
    const sec = $('#view-' + v);
    sec.classList.remove('enter'); void sec.offsetWidth; sec.classList.add('enter');
    countUp(sec);
    if (push) history.replaceState(null, '', '#' + v);
    $('.main').scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  }

  // ---------- Resumen ----------
  // Periodo del resumen (las cifras históricas son de ejemplo hasta tener el backend)
  const PERIODOS = { hoy: [1, 'de hoy', 'hoy'], semana: [6, 'de la última semana', 'en 1 semana'], mes: [26, 'del último mes', 'en 1 mes'], semestre: [156, 'del último semestre', 'en 1 semestre'], anio: [312, 'del último año', 'en 1 año'], historico: [720, 'desde el inicio', 'en total'] };
  let resPeriodo = 'hoy';
  function renderResumen() {
    const all = store.all();
    const by = (f) => all.filter(f);
    const [, txt, corto] = PERIODOS[resPeriodo];
    const f = resPeriodo === 'hoy' ? 1 : 0;   // sin la API no hay histórico: no se inventan cifras
    $('#res-periodo-txt').textContent = txt;
    // Hoy: creados en la jornada de hoy; entregados y novedades = cerrados hoy (aunque se hayan creado antes);
    // en curso y por cobrar = todo lo abierto, de cualquier día (se dice cuántos vienen de antes)
    const abiertos = by((o) => !FINALES.includes(o.estado));
    const k = {
      total: by(creadoHoy).length * f,
      curso: resPeriodo === 'hoy' ? abiertos.length : 0,
      antes: abiertos.filter((o) => !creadoHoy(o)).length,
      entregados: by((o) => o.estado === 'entregado' && cerradoHoy(o)).length * f,
      novedades: by((o) => o.estado === 'no_entregado' && cerradoHoy(o)).length * f,
      cobrado: by((o) => o.estado === 'entregado' && cerradoHoy(o)).reduce((s, o) => s + (o.cobro || 0), 0) * f,
      porCobrar: abiertos.reduce((s, o) => s + (o.cobro || 0), 0),
    };
    const cerrados = k.entregados + k.novedades;
    const entregadosDeHoy = by((o) => creadoHoy(o) && o.estado === 'entregado').length * f;
    const pct = k.total ? Math.round((entregadosDeHoy / k.total) * 100) : 0;
    $('#kpis').innerHTML = `
      <article class="kpi kpi-hero"><span class="kpi-label">Pedidos ${corto}</span><b class="kpi-value" data-count-to="${k.total}">${k.total}</b>
        <span class="kpi-bar"><i style="--w:${pct}%"></i></span><span class="kpi-foot">${pct}% de los de hoy ya entregado</span></article>
      ${resPeriodo === 'hoy'
        ? `<article class="kpi" data-tono="cielo"><span class="kpi-label"><i class="dot" data-tono="move"></i>En curso</span><b class="kpi-value" data-count-to="${k.curso}">${k.curso}</b>${k.antes ? `<span class="kpi-foot">${k.antes} de días anteriores</span>` : ''}</article>`
        : `<article class="kpi" data-tono="cielo"><span class="kpi-label"><i class="dot" data-tono="move"></i>Efectividad</span><b class="kpi-value">${cerrados ? Math.round((k.entregados / cerrados) * 100) : 0}%</b></article>`}
      <article class="kpi" data-tono="menta"><span class="kpi-label"><i class="dot" data-tono="ok"></i>Entregados ${corto}</span><b class="kpi-value" data-count-to="${k.entregados}">${k.entregados}</b></article>
      <article class="kpi" data-tono="coral"><span class="kpi-label"><i class="dot" data-tono="fail"></i>Novedades ${corto}</span><b class="kpi-value" data-count-to="${k.novedades}">${k.novedades}</b></article>
      <article class="kpi kpi-money" data-tono="ambar"><span class="kpi-label">Efectivo cobrado</span><b class="kpi-value" data-money="1" data-count-to="${k.cobrado}">${money(k.cobrado)}</b><span class="kpi-foot">${money(k.porCobrar)} por cobrar</span></article>`;

    // Reputación y redes: todavía no están vinculadas
    const pronto = '<div class="red-num"><span class="red-pronto">Muy pronto</span></div><p class="red-pie">Todavía no está vinculada.</p>';
    $('#redes').innerHTML = `
      <article class="red-card es-pronto" data-red="google"><header><span class="red-ico">G</span><b>Google Business</b><small>reseñas</small></header>${pronto}</article>
      <article class="red-card es-pronto" data-red="instagram"><header><span class="red-ico">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg></span><b>Instagram</b><small>@loentrego</small></header>${pronto}</article>
      <article class="red-card es-pronto" data-red="facebook"><header><span class="red-ico">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8a0 0 0 0 1 0 0Z"/></svg></span><b>Facebook</b><small>LoEntrego</small></header>${pronto}</article>
      <p class="red-nota">Google Business, Instagram y Facebook todavía no están vinculados. Muy pronto verás aquí las reseñas y los seguidores.</p>`;

    // Listas que se mueven hacia abajo (se duplican para un ciclo continuo)
    const filasRep = RIDERS.map((r) => {
      const mine = all.filter((o) => riderOf(o) === r.id);
      const done = mine.filter((o) => FINALES.includes(o.estado)).length;
      const cash = mine.filter((o) => o.estado === 'entregado').reduce((s, o) => s + (o.cobro || 0), 0);
      return `<li class="rt-row">
        <span class="avatar rep" ${riderStyle(r.id)}>${initials(r.nombre)}</span>
        <span class="rt-main"><b>${r.nombre}</b><span class="rt-bar"><i style="--w:${mine.length ? (done / mine.length) * 100 : 0}%"></i></span></span>
        <span class="rt-side"><b>${done}/${mine.length}</b><small>${money(cash)}</small></span>
      </li>`;
    }).join('');
    const lista = $('#riders-today'), corr = lista.parentElement;
    lista.innerHTML = filasRep || '<li class="rt-vacio">Aún no hay repartidores. Añádelos desde Cuentas → Añadir.</li>';
    corr.classList.remove('mueve');
    requestAnimationFrame(() => {
      // solo se mueve si la lista es más alta que el recuadro; entonces se duplica para que el giro no tenga cortes
      if (filasRep && !lista.querySelector('[aria-hidden="true"]') && lista.scrollHeight > corr.clientHeight + 2) {
        lista.insertAdjacentHTML('beforeend', filasRep.replace(/<li class="rt-row">/g, '<li class="rt-row" aria-hidden="true">'));
        corr.style.setProperty('--dur', `${Math.max(14, RIDERS.length * 3.2)}s`);
        corr.classList.add('mueve');
      }
    });
    renderSolicitudes();
  }

  // ---------- Solicitudes del formulario Únete (web) ----------
  // Llegan del formulario de loentrego.com/unete. Con el backend vendrán de GET /api/admin/solicitudes
  // (tabla solicitudes_comercio); mientras tanto se leen de este navegador. No dependen del periodo.
  const SOL_KEY = 'loentrego-admin-solicitudes';
  let SOLS = [];   // en el servidor: GET /api/admin/solicitudes?estado=nueva
  const loadSol = () => { if (API) return SOLS; try { return JSON.parse(localStorage.getItem(SOL_KEY) || '[]'); } catch { return []; } };
  const saveSol = (l) => { try { localStorage.setItem(SOL_KEY, JSON.stringify(l)); } catch { /* */ } };
  const hace = (iso) => {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return 'ahora'; if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
    return new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', ...TZ });
  };
  function renderSolicitudes() {
    const lista = loadSol().filter((x) => !x.estado || x.estado === 'nueva').sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
    const n = $('#sol-n');
    n.hidden = !lista.length; n.textContent = lista.length;
    $('#solicitudes').innerHTML = lista.length ? lista.map((x) => `
      <li class="sol-row">
        <span class="avatar com">${initials(x.comercio || '?')}</span>
        <span class="sol-main"><b>${esc(x.comercio)}</b><small>${esc(x.ubicacion)}${x.pedidos_diarios ? ` · ${esc(x.pedidos_diarios)} pedidos al día` : ''}</small>${x.mensaje ? `<small class="sol-msg">${esc(x.mensaje)}</small>` : ''}</span>
        <span class="sol-side"><a href="tel:+57${esc(String(x.celular).replace(/\D/g, ''))}">${phone(x.celular)}</a><small>${hace(x.creado)}</small>
          <span class="sol-btns"><button type="button" class="sol-ok" data-action="sol-estado" data-estado="contactada" data-id="${esc(x.id)}" data-nombre="${esc(x.comercio)}">Ya lo contacté</button><button type="button" class="sol-no" data-action="sol-estado" data-estado="descartada" data-id="${esc(x.id)}" data-nombre="${esc(x.comercio)}">Rechazar</button></span></span>
      </li>`).join('')
      : '<li class="sol-vacio"><span class="isotipo"></span><p>No hay solicitudes nuevas.<br>Aquí llegan los comercios que llenan el formulario Únete de la web.</p></li>';
  }

  // ---------- Pedidos ----------
  let filtro = 'todos';
  const FILTROS = {
    todos: () => true,
    por_recoger: (o) => o.estado === 'por_recoger',
    bodega: (o) => o.estado === 'recogido' || o.estado === 'en_bodega',
    reparto: (o) => o.estado === 'en_reparto',
    reintentos: (o) => o.estado === 'devolucion' || (o.reintentos > 0 && !FINALES.includes(o.estado)),
    entregado: (o) => o.estado === 'entregado',
    cerrados: (o) => o.estado === 'no_entregado' || o.estado === 'cancelado',
  };

  function orderRow(o) {
    return `<button type="button" class="row" data-action="open-order" data-id="${o.id}" data-estado="${o.estado}">
      <span class="row-code">${guia(o.codigo)}</span>
      <span class="row-main"><b>${esc(o.nombre)} ${intento(o)}</b><small>${esc(o.direccion)}${ZONAS[o.zona] ? ' · ' + ZONAS[o.zona] : ''}${o.comercio && API ? ' · ' + esc(o.comercio) : ''}</small></span>
      <span class="row-track">${track(o)}</span>
      <span class="row-amount">${o.cobro > 0 ? money(o.cobro) : '<small>Pagado</small>'}</span>
      ${pill(o.estado)}
    </button>`;
  }

  // Pedidos: se elige un día en el calendario (hoy por defecto) y salen sus solicitudes → flechita con los pedidos.
  //  Los filtros cuentan sobre ese día; el buscador busca en todos los días.
  function renderPedidos() {
    const ps = pedidosDelDia();
    const counts = Object.fromEntries(Object.keys(FILTROS).map((k) => [k, ps.filter(FILTROS[k]).length]));
    $$('[data-count]').forEach((el) => { el.textContent = counts[el.dataset.count] ?? 0; });
    $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filtro)));
    renderHistorial();
  }

  document.addEventListener('click', (e) => { if (calAbierto && !e.target.closest('.pd-cal, [data-action="cal-abrir"]')) { calAbierto = false; renderHistorial(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && calAbierto) { calAbierto = false; renderHistorial(); $('[data-action="cal-abrir"]')?.focus(); } });

  // ---------- Buscador global ----------
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function buscar() {
    const box = $('#search-results'), q = norm($('#search').value.trim());
    if (!q) { box.hidden = true; $('#search').setAttribute('aria-expanded', 'false'); return; }
    const all = store.all();
    const qd = q.replace(/\D/g, '');
    const ped = all.filter((o) => norm(`${o.codigo} ${o.nombre} ${o.direccion} ${comercioDe(o)}`).includes(q) || (qd.length >= 3 && o.codigo.includes(qd))).slice(0, 5);
    const com = COMERCIOS.filter((c) => norm(`${c.nombre} ${c.categoria} ${c.zona} ${c.contacto}`).includes(q)).slice(0, 4);
    const rep = RIDERS.filter((r) => norm(`${r.nombre} ${r.celular}`).includes(q)).slice(0, 4);
    const grupo = (tit, items) => items.length ? `<p class="sr-tit">${tit}</p>${items.join('')}` : '';
    box.innerHTML = grupo('Pedidos', ped.map((o) => `<button type="button" class="sr-item" data-action="abrir" data-tipo="pedido" data-id="${o.id}"><span class="sr-ico">${o.codigo.slice(-4)}</span><span><b>${esc(o.nombre)}</b><small>${guia(o.codigo)} · ${esc(comercioDe(o))}</small></span>${pill(o.estado)}</button>`))
      + grupo('Comercios', com.map((c) => `<button type="button" class="sr-item" data-action="abrir" data-tipo="comercio" data-id="${c.id}"><span class="sr-ico">${initials(c.nombre)}</span><span><b>${esc(c.nombre)}</b><small>${esc(c.categoria)} · ${esc(c.zona)}</small></span></button>`))
      + grupo('Repartidores', rep.map((r) => `<button type="button" class="sr-item" data-action="abrir" data-tipo="repartidor" data-id="${r.id}"><span class="sr-ico rep" ${riderStyle(r.id)}>${initials(r.nombre)}</span><span><b>${esc(r.nombre)}</b><small>${phone(r.celular)}</small></span></button>`))
      || '<p class="sr-vacio">Sin resultados</p>';
    box.hidden = false; $('#search').setAttribute('aria-expanded', 'true');
  }
  function cerrarBusqueda() { $('#search-results').hidden = true; $('#search').setAttribute('aria-expanded', 'false'); }

  // Ficha de comercio o repartidor: mismo diseño del detalle del pedido
  function abrirFicha(tipoF, id) {
    const all = store.all();
    let tit, sub, extra, lista, datos;
    if (tipoF === 'comercio') {
      const c = COMERCIOS.find((x) => x.id === id); if (!c) return;
      lista = all.filter((o) => comercioDe(o) === c.nombre);
      tit = c.nombre; sub = `${c.categoria} · ${c.zona}`; extra = `Cliente desde ${c.desde}`;
      datos = `<div><dt>Contacto</dt><dd>${esc(c.contacto)} · <a href="tel:+57${c.celular}">${phone(c.celular)}</a></dd></div><div><dt>Zona</dt><dd>${esc(c.zona)}</dd></div>`;
    } else {
      const r = RIDERS.find((x) => x.id === id); if (!r) return;
      lista = all.filter((o) => riderOf(o) === r.id);
      tit = r.nombre; sub = phone(r.celular); extra = 'Repartidor';
      datos = `<div><dt>Celular</dt><dd><a href="tel:+57${r.celular}">${phone(r.celular)}</a></dd></div>`;
    }
    const deAntes = lista.filter((o) => !creadoHoy(o) && !FINALES.includes(o.estado));
    lista = lista.filter((o) => creadoHoy(o) || cerradoHoy(o));   // lo de hoy: creado o cerrado en la jornada
    const s2 = resumen(lista);
    currentId = null;
    $('#drawer-body').innerHTML = `
      <div class="ticket">
        <div class="ticket-top"><span class="pill" data-tono="move">${extra}</span></div>
        <h2 id="drawer-title">${esc(tit)}</h2>
        <p class="ticket-sub">${esc(sub)}</p>
        <div class="ticket-amount"><span>${tipoF === 'comercio' ? 'Recaudado hoy' : 'Cobrado hoy'}</span><b>${money(s2.cobrado)}</b></div>
      </div>
      <p class="label">Hoy</p>
      <dl class="st-datos">
        ${dato('cielo', 'Pedidos', s2.total)}${dato('menta', 'Efectividad', s2.efectividad === null ? '—' : s2.efectividad + '%')}${dato('coral', 'Novedades', s2.novedades)}
      </dl>
      <p class="label">Pedidos de hoy</p>
      <ul class="rc-list">${lista.map((o) => `<li><button type="button" data-action="open-order" data-id="${o.id}"><span>${guia(o.codigo)}</span><b>${esc(o.nombre)}</b>${pill(o.estado)}</button></li>`).join('') || '<li class="muted">Sin pedidos hoy</li>'}</ul>
      ${deAntes.length ? `<p class="label">Abiertos de días anteriores</p>
      <ul class="rc-list">${deAntes.map((o) => `<li><button type="button" data-action="open-order" data-id="${o.id}"><span>${guia(o.codigo)}</span><b>${esc(o.nombre)}</b>${pill(o.estado)}</button></li>`).join('')}</ul>` : ''}
      <p class="label">Datos</p>
      <dl class="data">${datos}</dl>`;
    const d = $('#drawer');
    d.dataset.state = 'open'; d.setAttribute('aria-hidden', 'false');
    $('.drawer-panel', d).focus({ preventScroll: true });
  }

  // ---------- Tema: claro / oscuro / auto ----------
  function aplicarTema(t) {
    document.documentElement.dataset.tema = t;
    try { localStorage.setItem('loentrego-admin-tema', t); } catch { /* */ }
    $$('[data-action="tema"]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.tema === t)));
    document.dispatchEvent(new CustomEvent('le:tema'));
  }

  // ---------- Detalle del pedido (panel lateral) ----------
  let currentId = null;
  function renderDrawer() {
    const o = store.get(currentId);
    if (!o) return closeDrawer();
    const hist = Object.fromEntries((o.historial || []).map(([e, h]) => [e, h]));
    const steps = ['no_entregado', 'cancelado'].includes(o.estado) ? [...FLUJO.slice(0, 3).filter((e) => hist[e]), o.estado] : FLUJO;
    $('#drawer-body').innerHTML = `
      <div class="ticket">
        <div class="ticket-top">${pill(o.estado)}${intento(o)}<span class="ticket-code">${guia(o.codigo)}</span></div>
        <h2 id="drawer-title">${esc(o.nombre)}</h2>
        <p class="ticket-sub">${esc(o.direccion)}${ZONAS[o.zona] ? ' · ' + ZONAS[o.zona] : ''}${API ? ' · envío ' + money(o.tarifa) : ''}</p>
        <div class="ticket-amount"><span>${o.cobro > 0 ? 'Cobro contraentrega' : 'Pedido pagado'}</span><b>${money(o.cobro)}</b></div>
      </div>

      <p class="label">Seguimiento</p>
      <ol class="timeline">${steps.map((e) => {
        const cls = ['no_entregado', 'cancelado'].includes(e) ? 'fail' : hist[e] ? 'done' : 'todo';
        return `<li class="${cls}"><i></i><span>${ESTADOS[e].label}${e === 'no_entregado' && o.motivo ? ' · ' + (MOTIVOS[o.motivo] || '') + (o.nota ? ' (' + esc(o.nota) + ')' : '') : ''}</span><time>${hist[e] || '—'}</time></li>`;
      }).join('')}</ol>

      ${API ? drawerSoporte(o) : `<p class="label" id="lbl-estado">Cambiar estado</p>
      <div class="seg" role="radiogroup" aria-labelledby="lbl-estado">
        ${Object.keys(ESTADOS).map((e) => `<button type="button" role="radio" aria-checked="${o.estado === e}" data-action="set-estado" data-estado="${e}" data-tono="${ESTADOS[e].tono}">${ESTADOS[e].label}</button>`).join('')}
      </div>

      <p class="label"><label for="reassign">Repartidor asignado</label></p>
      <select id="reassign" class="select" data-action-change="reassign">
        ${RIDERS.map((r) => `<option value="${r.id}"${riderOf(o) === r.id ? ' selected' : ''}>${r.nombre}</option>`).join('')}
      </select>`}

      <p class="label">Datos</p>
      <dl class="data">
        <div><dt>Recibe</dt><dd>${esc(o.nombre)} · <a href="tel:+57${o.telefono}">${phone(o.telefono)}</a></dd></div>
        ${o.solicitud ? `<div><dt>Número de solicitud</dt><dd><b style="letter-spacing:.06em">${esc(o.solicitud.slice(0, 3) + '·' + o.solicitud.slice(3))}</b></dd></div>` : ''}
        <div><dt>Fecha de entrega</dt><dd>${fechaEntrega(o)}</dd></div>
        <div><dt>Comercio</dt><dd>${esc(o.comercio || '—')}</dd></div>
        <div><dt>Notas</dt><dd>${esc(o.notas) || 'Sin notas'}</dd></div>
      </dl>
      ${pruebaHTML(o)}`;
  }
  // Prueba de entrega: las tres fotos que toma el repartidor y cómo pagó el cliente
  function pruebaHTML(o) {
    if (!API || !(o.foto_lugar || o.foto_persona || o.foto_pago)) return '';
    const pago = { efectivo: 'Efectivo', virtual: 'Virtual (transferencia)', ya_pagado: 'Ya estaba pagado' }[o.metodo_pago];
    const foto = (k, t) => (o[`foto_${k}`] ? `<a class="prueba-foto" href="/api/pedidos/${o.id}/foto/${k}" target="_blank" rel="noopener"><img src="/api/pedidos/${o.id}/foto/${k}" alt="${t}" loading="lazy"><span>${t}</span></a>` : '');
    return `<p class="label">Prueba de entrega</p>
      <div class="prueba">${foto('lugar', 'Lugar')}${foto('persona', 'Quién recibió')}${foto('pago', 'Pago')}</div>
      ${pago ? `<p class="muted">Pago: <b>${pago}</b></p>` : ''}`;
  }
  // Soporte en el servidor: solo los pasos que la base permite, y cambiar quién recoge mientras esté por recoger.
  // Quién entrega solo se ve: lo toma el repartidor escaneando en bodega.
  function drawerSoporte(o) {
    const sig = SIGUIENTES[o.estado] || [];
    const abierto = !FINALES.includes(o.estado);
    const opciones = (sel) => `<option value=""${sel ? '' : ' selected'}>Sin asignar</option>` + RIDERS.map((r) => `<option value="${r.id}"${sel === r.id ? ' selected' : ''}>${esc(r.nombre)}</option>`).join('');
    return `
      <p class="label" id="lbl-estado">${sig.length ? 'Soporte: si no se pudo escanear, avanza a mano' : 'Estado'}</p>
      ${sig.length ? `<div class="seg" role="group" aria-labelledby="lbl-estado">
        ${sig.map((e) => `<button type="button" data-action="set-estado" data-estado="${e}" data-tono="${ESTADOS[e].tono}">${ACCION[e]}</button>`).join('')}
      </div>` : `<p class="muted">El pedido está ${ESTADOS[o.estado].label.toLowerCase()} y ya no se modifica.</p>`}
      <p class="label"><label for="reasignar-recoge">Recoge</label></p>
      <select id="reasignar-recoge" class="select" ${o.estado === 'por_recoger' ? '' : 'disabled'}>${opciones(o.repartidor_recoge_id)}</select>
      <p class="label">Entrega</p>
      <p class="muted">${o.repartidor_entrega_id ? esc(o.repartidor_entrega || rider(o.repartidor_entrega_id).nombre) : 'Sin tomar: el repartidor lo toma escaneando la guía en bodega'}</p>`;
  }
  function openDrawer(id) {
    currentId = id;
    renderDrawer();
    const d = $('#drawer');
    d.dataset.state = 'open';
    d.setAttribute('aria-hidden', 'false');
    $('.drawer-panel', d).focus({ preventScroll: true });
  }
  function closeDrawer() {
    const d = $('#drawer');
    d.dataset.state = 'closed';
    d.setAttribute('aria-hidden', 'true');
    currentId = null;
  }

  // ---------- Estadísticas: utilidades compartidas (Repartidores y Comercios) ----------
  //  Las cifras de hoy salen de los pedidos; el histórico de la semana es de ejemplo
  //  (determinístico por id) hasta tener el backend.
  const COMERCIOS = [];   // llegan de GET /api/admin/comercios
  const comercioDe = (o) => o.comercio || '';
  const semilla = (txt) => { let h = 2166136261; for (const c of String(txt)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 13), 1274126177)) >>> 0) / 4294967296; };
  const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  function semana(id, base) {
    const r = semilla(id);
    return DIAS.map((d, i) => Math.max(0, Math.round(base * (0.55 + r() * 0.9) * (i === 6 ? 0.4 : i === 5 ? 0.75 : 1))));
  }
  const mins = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
  function tiempoEntrega(lista) {
    const t = lista.filter((o) => o.estado === 'entregado' && o.cerrado_en).map((o) => {
      const desde = Date.parse(o.recogido_en || o.creado), hasta = Date.parse(o.cerrado_en);
      return Number.isFinite(desde) && Number.isFinite(hasta) ? Math.round((hasta - desde) / 60000) : null;
    }).filter((x) => x !== null && x >= 0);
    return t.length ? Math.round(t.reduce((s, x) => s + x, 0) / t.length) : null;
  }
  function resumen(lista) {
    const entregados = lista.filter((o) => o.estado === 'entregado').length;
    const novedades = lista.filter((o) => o.estado === 'no_entregado').length;
    const cerrados = entregados + novedades;
    return {
      total: lista.length, entregados, novedades, curso: lista.length - cerrados,
      efectividad: cerrados ? Math.round((entregados / cerrados) * 100) : null,
      cobrado: lista.filter((o) => o.estado === 'entregado').reduce((s, o) => s + (o.cobro || 0), 0),
      porCobrar: lista.filter((o) => !FINALES.includes(o.estado)).reduce((s, o) => s + (o.cobro || 0), 0),
      tiempo: tiempoEntrega(lista),
    };
  }
  // Periodo de las métricas de Repartidores y Comercios. "Día" sale de los pedidos reales;
  // lo demás es de ejemplo hasta tener el backend (vistas v_metricas_repartidor y v_metricas_comercio).
  function abrirPeriodo(abrir) {
    const m = $('#cu-per-menu'), b = $('.cu-per-btn'); if (!m || !b) return;
    m.hidden = !abrir; b.setAttribute('aria-expanded', String(abrir));
  }
  document.addEventListener('click', (e) => { if (!e.target.closest('.cu-per')) abrirPeriodo(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrirPeriodo(false); });
  const PERIODOS_ST = { dia: ['del día', 'hoy', 1], semana: ['de la semana', 'en la semana', 6.2], mes: ['del mes', 'en el mes', 26], '6m': ['del semestre', 'en el semestre', 150], ano: ['del año', 'en el año', 300], historico: ['de todo el histórico', 'en total', 520] };
  let stPeriodo = 'dia';
  let METR = null, metrCargando = false;   // métricas del servidor para el periodo elegido
  async function cargarMetricas() {
    const per = stPeriodo; metrCargando = true;
    try {
      const d = await LESesion.pedir('GET', `/api/admin/metricas?periodo=${per}`);
      if (per === stPeriodo) METR = { per, t: Date.now(), rep: new Map(d.repartidores.map((x) => [x.id, x])), com: new Map(d.comercios.map((x) => [x.id, x])) };
    } catch (e) { toast(`No se pudieron cargar las métricas: ${e.message}`, 'error'); }
    metrCargando = false;
    if (view === 'cuentas') renderCuentas();
  }
  const minutos = (x) => (x === null || x === undefined ? '—' : x >= 60 ? `${Math.floor(x / 60)}<small> h</small> ${x % 60}<small> min</small>` : `${x}<small> min</small>`);
  const pct = (x) => (x === null || x === undefined ? '—' : `${x}<small>%</small>`);
  // 15 → "3 p. m."; corto: "3 p. m." sin <small>
  const horaPico = (h, corto) => { if (h === null || h === undefined) return '—'; const h12 = h % 12 || 12, ap = h < 12 ? 'a. m.' : 'p. m.'; return corto ? `${h12} ${ap}` : `${h12}<small> ${ap}</small>`; };
  const num = (x) => (x === null || x === undefined ? '—' : Number(x).toLocaleString('es-CO'));
  // Novedades: lo que reportaron (repartidor) o lo que pasó con sus pedidos (comercio)
  function cerrarNovedades() { const ov = $('#nov-ov'); if (ov) ov.hidden = true; }
  async function abrirNovedades(tipo, id, nombre) {
    let ov = $('#nov-ov');
    if (!ov) {
      document.body.insertAdjacentHTML('beforeend', `<div class="nov-ov" id="nov-ov" hidden data-action="cerrar-novedades">
        <section class="nov" role="dialog" aria-modal="true" aria-labelledby="nov-tit">
          <header class="nov-cab"><div><small id="nov-sub"></small><h3 id="nov-tit"></h3></div><button type="button" class="nov-x" data-action="cerrar-novedades" aria-label="Cerrar">×</button></header>
          <ol class="nov-lista" id="nov-lista"></ol>
        </section></div>`);
      ov = $('#nov-ov');
      ov.querySelector('.nov').addEventListener('click', (e) => { const t = e.target.closest('[data-action]'); if (!t || t === ov) e.stopPropagation(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarNovedades(); });
    }
    $('#nov-tit').textContent = nombre;
    $('#nov-sub').textContent = `Novedades ${PERIODOS_ST[stPeriodo][0]} · ${tipo === 'repartidor' ? 'las que reportó' : 'las de sus pedidos'}`;
    $('#nov-lista').innerHTML = '<li class="nov-vacio">Cargando…</li>';
    ov.hidden = false;
    try {
      const { novedades } = await LESesion.pedir('GET', `/api/admin/metricas/novedades?tipo=${tipo}&id=${encodeURIComponent(id)}&periodo=${stPeriodo}`);
      const quien = { repartidor: 'Repartidor', comercio: 'Comercio', admin: 'Admin' };
      $('#nov-lista').innerHTML = novedades.length ? novedades.map((n) => `<li class="nov-item">
          <div class="nov-top"><span class="nov-motivo">${esc(MOTIVOS[n.motivo] || n.motivo)}</span><time>${new Date(n.ocurrido).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...TZ })}</time></div>
          ${n.nota ? `<p class="nov-nota">“${esc(n.nota)}”</p>` : ''}
          <p class="nov-ped"><code>${esc(n.codigo)}</code> ${esc(n.destinatario_nombre)} · ${esc(n.direccion)}${tipo === 'repartidor' ? ` · ${esc(n.comercio)}` : ''}</p>
          ${tipo === 'comercio' ? `<p class="nov-quien">Reportó: ${esc(n.reporta)} (${quien[n.reporta_rol] || esc(n.reporta_rol)})</p>` : ''}
        </li>`).join('') : '<li class="nov-vacio">No hay novedades en este periodo.</li>';
    } catch (e) { $('#nov-lista').innerHTML = `<li class="nov-vacio">${esc(e.message)}</li>`; }
  }
  function enPeriodo(id, base, hoy) {
    if (stPeriodo === 'dia') return hoy;
    // sin la API no hay histórico: no se inventan cifras
    return { total: 0, entregados: 0, novedades: 0, curso: 0, efectividad: null, tiempo: null, cobrado: 0, porCobrar: hoy.porCobrar, ticket: 0 };
    const r = semilla(id + ':' + stPeriodo);
    const total = Math.round(base * PERIODOS_ST[stPeriodo][2] * (0.85 + r() * 0.3));
    const efectividad = 86 + Math.round(r() * 12);
    const entregados = Math.round((total * efectividad) / 100);
    const ticket = 38000 + Math.round(r() * 30) * 1000;
    return { total, entregados, novedades: total - entregados, curso: 0, efectividad,
      tiempo: 38 + Math.round(r() * 20), cobrado: Math.round(entregados * 0.7) * ticket, porCobrar: hoy.porCobrar, ticket };
  }
  function cabPeriodo(s, conBarra) {
    const [, corto] = PERIODOS_ST[stPeriodo];
    if (stPeriodo === 'dia') {
      const avance = s.total ? Math.round(((s.entregados + s.novedades) / s.total) * 100) : 0;
      return conBarra
        ? `<div class="st-hoy"><span><b>${s.entregados + s.novedades}</b> de ${s.total} pedidos cerrados hoy</span><span class="st-pct">${avance}%</span></div><span class="st-barra"><i style="--w:${avance}%"></i></span>`
        : `<span>${s.total ? `<b>${s.total}</b> pedido${s.total > 1 ? 's' : ''} hoy · ${s.curso} en curso` : 'Sin pedidos hoy'}</span>`;
    }
    const txt = `<b>${s.total.toLocaleString('es-CO')}</b> pedidos ${corto}`;
    return conBarra
      ? `<div class="st-hoy"><span>${txt}</span><span class="st-pct">${s.efectividad === null ? '—' : s.efectividad + '%'}</span></div><span class="st-barra"><i style="--w:${s.efectividad || 0}%"></i></span>`
      : `<span>${txt}</span>`;
  }
  function kpisPeriodo(lista, sel, quien) {
    const t = lista.reduce((a, s) => ({ total: a.total + s.total, entregados: a.entregados + s.entregados, novedades: a.novedades + s.novedades, curso: a.curso + s.curso, cobrado: a.cobrado + s.cobrado, porCobrar: a.porCobrar + s.porCobrar }), { total: 0, entregados: 0, novedades: 0, curso: 0, cobrado: 0, porCobrar: 0 });
    const cerr = t.entregados + t.novedades;
    const ef = cerr ? Math.round((t.entregados / cerr) * 100) : null;
    const activos = lista.filter((s) => s.total).length;
    const [, corto] = PERIODOS_ST[stPeriodo];
    $$('[data-st-txt]').forEach((el) => { el.textContent = PERIODOS_ST[stPeriodo][0]; });
    $$('[data-st-periodo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stPeriodo === stPeriodo)));
    const perCorto = { dia: 'Hoy', semana: 'Semana', mes: 'Mes', '6m': '6 meses', ano: 'Año', historico: 'Todo' }[stPeriodo];
    $$('[data-per-corto]').forEach((el) => { el.textContent = perCorto; });
    $(sel).innerHTML = `
      <div class="kpi kpi-hero"><span class="kpi-label">${quien} con pedidos</span><span class="kpi-value">${activos}<small style="font-size:.5em;opacity:.7"> / ${lista.length}</small></span><span class="kpi-foot">${corto}</span></div>
      <div class="kpi" data-tono="cielo"><span class="kpi-label">Pedidos</span><span class="kpi-value">${t.total.toLocaleString('es-CO')}</span><span class="kpi-foot">${stPeriodo === 'dia' ? `${t.curso} en curso` : corto}</span></div>
      <div class="kpi" data-tono="menta"><span class="kpi-label">Efectividad</span><span class="kpi-value">${ef === null ? '—' : ef + '%'}</span><span class="kpi-foot">entregados / cerrados</span></div>
      <div class="kpi" data-tono="ambar"><span class="kpi-label">Recaudo</span><span class="kpi-value" style="font-size:1.6rem">${money(t.cobrado)}</span><span class="kpi-foot">${money(t.porCobrar)} por cobrar ahora</span></div>`;
  }
  function barras(datos, color) {
    const max = Math.max(1, ...datos);
    return `<div class="st-barras" style="--c:${color}">${datos.map((v, i) => `<span title="${DIAS[i]}: ${v} pedidos"><i style="--h:${(v / max) * 100}%"></i><small>${DIAS[i]}</small></span>`).join('')}</div>`;
  }
  const datoNovedades = (tipo, id, nombre, n, pie) => `<button type="button" class="st-dato st-dato-btn" data-tono="coral" data-action="ver-novedades" data-tipo="${tipo}" data-id="${esc(id)}" data-nombre="${esc(nombre)}" title="Ver las novedades"><dt>Novedades</dt><dd>${num(n)}</dd><small>${pie} →</small></button>`;
  const dato = (tono, label, valor, pie = '') => `<div class="st-dato" data-tono="${tono}"><dt>${label}</dt><dd>${valor}</dd>${pie ? `<small>${pie}</small>` : ''}</div>`;


  // ---------- Cuentas: repartidores y comercios en una sola vista ----------
  let cuentaTipo = 'repartidores';
  const fichasAbiertas = new Set();   // tarjetas que muestran Datos en vez de Estadísticas
  const TIPOS_COMERCIO = { comercio: 'Tienda o local', ecommerce: 'Tienda en línea', sector_publico: 'Entidad pública' };
  const ESTADO_CUENTA = { activo: 'Activo', pausado: 'Pausado', retirado: 'Retirado' };
  const fechaLarga = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', ...TZ }) : '—');
  const fila = (dt, dd, ancho = false) => `<div${ancho ? ' class="ancho"' : ''}><dt>${dt}</dt><dd>${dd || '—'}</dd></div>`;
  // Si un dato corto queda solo en su fila (antes de uno ancho o al final), se estira: así no quedan huecos
  const sinHuecos = (html) => {
    const t = document.createElement('template'); t.innerHTML = html.trim();
    const dl = t.content.firstElementChild; let sueltos = [];
    [...dl.children].forEach((d) => { if (d.classList.contains('ancho')) { if (sueltos.length % 2) sueltos[sueltos.length - 1].classList.add('ancho'); sueltos = []; } else sueltos.push(d); });
    if (sueltos.length % 2) sueltos[sueltos.length - 1].classList.add('ancho');
    return dl.outerHTML;
  };
  const estadoTxt = (e) => `<span class="estado-${esc(e)}">● ${ESTADO_CUENTA[e] || esc(e)}</span>`;
  const tel = (v) => (v ? `<a href="tel:+57${esc(String(v).replace(/\D/g, ''))}">${phone(v)}</a>` : '');
  const mail = (v) => (v ? `<a href="mailto:${esc(v)}">${esc(v)}</a>` : '');
  function pestanas(id, verDatos) {
    return `<div class="st-pest" role="group" aria-label="Ver estadísticas o datos">
      <button type="button" data-action="ficha" data-id="${esc(id)}" data-ver="stats" aria-pressed="${!verDatos}">Estadísticas</button>
      <button type="button" data-action="ficha" data-id="${esc(id)}" data-ver="datos" aria-pressed="${verDatos}">Datos</button></div>`;
  }
  function fichaRepartidor(r) {
    return sinHuecos(`<dl class="st-ficha">
      ${fila('Estado', estadoTxt(r.estado))}
      ${fila('Cédula', esc(r.documento))}
      ${fila('Celular', tel(r.celular))}
      ${fila('Correo', mail(r.correo), true)}
      ${fila('Contacto de emergencia', r.contacto_emergencia_nombre ? `${esc(r.contacto_emergencia_nombre)} · ${tel(r.contacto_emergencia_celular)}` : '', true)}
    </dl>`);
  }
  function fichaComercio(c) {
    return sinHuecos(`<dl class="st-ficha">
      ${fila('Estado', estadoTxt(c.estado))}
      ${fila('Celular', tel(c.celular))}
      ${fila('Dirección de recogida', esc(c.direccion) + (c.detalle ? ' · ' + esc(c.detalle) : ''), true)}
      ${fila('Correo', mail(c.correo), true)}
    </dl>`);
  }
  function renderCuentas() {
    $$('[data-cuenta]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cuenta === cuentaTipo)));
    $$('[data-cu-bloque]').forEach((b) => { b.hidden = b.dataset.cuBloque !== cuentaTipo; });
    const n = { repartidores: RIDERS.length, comercios: COMERCIOS.length };
    $$('[data-cu-n]').forEach((el) => { const k = n[el.dataset.cuN]; el.textContent = `${k} ${k === 1 ? 'cuenta' : 'cuentas'}`; });
    if (API && !metrCargando && (!METR || METR.per !== stPeriodo || Date.now() - METR.t > 25000)) cargarMetricas();
    if (cuentaTipo === 'repartidores') renderRepartidores(); else renderComercios();
    renderEnlaces();
  }

  // ---------- Repartidores: estadísticas por repartidor ----------
  function renderRepartidores() {
    const all = store.all();
    const statsR = RIDERS.map((r) => enPeriodo(r.id, 9, resumen(all.filter((o) => riderOf(o) === r.id && (creadoHoy(o) || cerradoHoy(o))))));
    kpisPeriodo(statsR, '#rep-kpis', 'Repartidores');
    $('#riders').innerHTML = RIDERS.map((r, idx) => {
      const s = statsR[idx];
      const color = COLORES_REP[idx % COLORES_REP.length];
      const verDatos = fichasAbiertas.has(r.id);
      return `<article class="st-card" style="--c:${color}">
        <header class="st-cab"><span class="avatar lg rep" style="--c:${color}">${initials(r.nombre)}</span>
          <span class="st-quien"><b>${esc(r.nombre)}</b><small>${phone(r.celular)}</small></span></header>
        ${pestanas(r.id, verDatos)}
        ${verDatos ? fichaRepartidor(r) : (() => { const m = (METR && METR.rep.get(r.id)) || {}; return `
        <dl class="st-datos st-datos-5">
          ${dato('lavanda', 'Entregados', num(m.entregados), PERIODOS_ST[stPeriodo][1])}
          ${dato('menta', 'A la primera', pct(m.primera_pct), 'sin novedades')}
          ${datoNovedades('repartidor', r.id, r.nombre, m.novedades, 'ver reportes')}
          ${dato('cielo', 'Tiempo de entrega', minutos(m.min_entrega), 'promedio por pedido')}
          ${dato('ambar', 'Tiempo de recogida', minutos(m.min_recogida), 'promedio por pedido')}
        </dl>`; })()}
      </article>`;
    }).join('');
  }

  // ---------- Comercios: estadísticas por comercio ----------
  function renderComercios() {
    const all = store.all();
    const filas = COMERCIOS.map((c) => ({ c, lista: all.filter((o) => comercioDe(o) === c.nombre && (creadoHoy(o) || cerradoHoy(o))) }));
    filas.forEach((f) => { f.s = enPeriodo(f.c.id, 6 + (f.c.id.length % 5), resumen(f.lista)); });
    kpisPeriodo(filas.map((f) => f.s), '#com-kpis', 'Comercios');
    const pedidosDe = (c) => (METR && METR.com.get(c.id) ? METR.com.get(c.id).pedidos : 0);
    $('#comercios').innerHTML = filas.sort((a, b) => pedidosDe(b.c) - pedidosDe(a.c)).map(({ c, lista, s }, i) => {
      const color = COLORES_REP[(i + 3) % COLORES_REP.length];
      const reps = [...new Set(lista.map(riderOf))].map((id) => rider(id).nombre.split(' ')[0]);
      const ticket = s.ticket ? s.ticket : lista.filter((o) => o.cobro).length ? Math.round(lista.filter((o) => o.cobro).reduce((x, o) => x + o.cobro, 0) / lista.filter((o) => o.cobro).length) : null;
      const verDatos = fichasAbiertas.has(c.id);
      return `<article class="st-card" style="--c:${color}">
        <header class="st-cab"><span class="avatar lg rep" style="--c:${color}">${initials(c.nombre)}</span>
          <span class="st-quien"><b>${esc(c.nombre)}</b><small>${esc(TIPOS_COMERCIO[c.categoria] || c.categoria || '')}</small></span></header>
        ${pestanas(c.id, verDatos)}
        ${verDatos ? fichaComercio(c) : (() => { const m = (METR && METR.com.get(c.id)) || {}; return `
        <dl class="st-datos st-datos-5">
          ${dato('lima', 'Cobro prom.', m.cobro_prom ? money(m.cobro_prom) : '—', 'por pedido')}
          ${dato('cielo', 'Pedidos al día', m.pedidos_dia === undefined ? '—' : Number(m.pedidos_dia).toLocaleString('es-CO', { maximumFractionDigits: 1 }), `${num(m.pedidos)} en total`)}
          ${dato('ambar', 'Hora pico', horaPico(m.hora_pico), m.hora_pico == null ? 'sin pedidos' : 'cuando más pide')}
          ${dato('coral', 'No efectivos', pct(m.no_primera_pct), 'a la primera')}
          ${datoNovedades('comercio', c.id, c.nombre, m.novedades, 'ver')}
        </dl>`; })()}
      </article>`;
    }).join('');
  }

  // ---------- Bodega: escanear al repartidor con el lector y un toque ----------
  //  Recibir lo que trae de los comercios · entregarle lo que va a repartir · recibir sus devoluciones.
  //  El lector USB escribe el código (6 números) y da Enter. Se verifica una vez y queda un pase de 20 min:
  //  la casilla se limpia y queda lista para el siguiente repartidor.
  let bodegaPase = '';
  const foco = () => setTimeout(() => { const i = $('#bo-codigo'); if (i) { i.value = ''; i.focus(); } }, 30);
  function abrirBodega() {
    const ov = $('#bo-ov'); if (!ov) return;
    ov.hidden = false; bodegaPase = ''; $('#bo-resultado').innerHTML = ''; foco();
  }
  function cerrarBodega() { const ov = $('#bo-ov'); if (ov) ov.hidden = true; }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#bo-ov') && !$('#bo-ov').hidden) cerrarBodega(); });
  document.addEventListener('click', (e) => { if (e.target.id === 'bo-ov') cerrarBodega(); });
  async function buscarBodega({ codigo, pase }) {
    const box = $('#bo-resultado');
    if (codigo) box.innerHTML = '<p class="muted">Buscando…</p>';
    try {
      const q = pase ? `pase=${encodeURIComponent(pase)}` : `codigo=${encodeURIComponent(codigo)}`;
      const r = await LESesion.pedir('GET', `/api/bodega/repartidor?${q}`);
      bodegaPase = r.pase;
      const acc = [
        ['recibir', r.recibir, 'Recibir', 'pedido', 'que trae de los comercios', 'cielo'],
        ['devoluciones', r.devoluciones, 'Recibir', 'devolución', 'que no se pudieron entregar', 'coral'],
      ].filter((a) => a[1] > 0);
      const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w.endsWith('n') ? 'es' : 's'}`;
      box.innerHTML = `
        <div class="bo-rep"><span class="avatar lg rep">${initials(r.repartidor.nombre)}</span>
          <span><b>${esc(r.repartidor.nombre)}</b><small><span class="bo-ok">✓ Código verificado</span></small></span></div>
        ${acc.length ? `<div class="bo-acciones">${acc.map(([k, n, verbo, w, txt, tono]) => `
          <button type="button" class="bo-btn" data-tono="${tono}" data-action="bodega-hacer" data-que="${k}">
            <span class="bo-num">${n}</span><span><b>${verbo} ${plural(n, w).replace(/^\d+ /, '')}</b><small>${txt}</small></span></button>`).join('')}</div>`
          : `<p class="bo-nada">No hay nada para hacer con ${esc(r.repartidor.nombre.split(' ')[0])} ahora.${r.por_llegar ? ` Tiene ${r.por_llegar} pedido${r.por_llegar === 1 ? '' : 's'} para repartir que aún no llegan a bodega.` : ''}</p>`}
        ${acc.length && r.por_llegar ? `<p class="bo-ojo">Ojo: ${r.por_llegar} pedido${r.por_llegar === 1 ? '' : 's'} suyo${r.por_llegar === 1 ? '' : 's'} para repartir aún no llega${r.por_llegar === 1 ? '' : 'n'} a bodega.</p>` : ''}`;
    } catch (e) { bodegaPase = ''; box.innerHTML = `<p class="bo-error">${esc(e.message)}</p>`; }
    foco();
  }
  async function hacerBodega(btn) {
    btn.disabled = true;
    const que = btn.dataset.que;
    try {
      const r = await LESesion.pedir('POST', `/api/bodega/${que}`, { pase: bodegaPase });
      toast(`${{ recibir: 'Recibidos', entregar: 'Entregados', devoluciones: 'Devoluciones recibidas' }[que]}: ${r.n} · ${r.repartidor.nombre.split(' ')[0]}`);
      cargarPedidos().catch(() => {});
      buscarBodega({ pase: bodegaPase });
    } catch (e) { btn.disabled = false; toast(e.message, 'error'); foco(); }
  }
  document.addEventListener('submit', (e) => { if (e.target.id === 'bo-form') { e.preventDefault(); const v = $('#bo-codigo').value.trim(); if (v) buscarBodega({ codigo: v }); } });

  // ---------- Enlaces de registro ----------
  const LINKS_KEY = 'loentrego-admin-links';
  const loadLinks = () => { try { return JSON.parse(localStorage.getItem(LINKS_KEY) || '[]'); } catch { return []; } };
  const saveLinks = (l) => { try { localStorage.setItem(LINKS_KEY, JSON.stringify(l)); } catch { /* */ } };
  const fmtDate = (iso) => new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', ...TZ });

  let ENLACES = [];   // en el servidor: GET /api/admin/enlaces (la URL completa solo se ve al crearla)
  let verEnlaces = false;
  function marcarEnlaces(n) {
    $$('[data-enl-n]').forEach((el) => { el.textContent = n; });
    const caja = $('#cu-enlaces'), b = $('[data-action="ver-enlaces"]');
    if (caja) caja.hidden = !verEnlaces;
    if (b) b.setAttribute('aria-expanded', String(verEnlaces));
  }
  function renderEnlacesApi() {
    marcarEnlaces(ENLACES.length);
    const codigo = (l) => { const t = l.url ? new URL(l.url).searchParams.get('t') || '' : String(l.id); return t.replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase(); };
    const resta = (iso) => { const h = Math.max(0, Math.round((new Date(iso) - Date.now()) / 3600000)); return h >= 1 ? `${h} h` : 'menos de 1 h'; };
    $('#links').innerHTML = ENLACES.length ? ENLACES.map((l) => `<li class="enl" title="${l.url ? esc(l.url) : 'Este enlace solo se pudo copiar al crearlo'}">
        <span class="enl-tipo" data-type="${l.rol}">${l.rol === 'repartidor' ? 'Rep' : 'Com'}</span>
        <code class="enl-cod">#${esc(codigo(l))}</code>
        <span class="enl-vence">${resta(l.vence)}</span>
        ${l.url ? `<button type="button" class="enl-btn" data-action="copy-link" data-icono data-url="${esc(l.url)}" aria-label="Copiar enlace"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>` : '<span class="enl-btn enl-sin" title="Solo se pudo copiar al crearlo">—</span>'}
        <button type="button" class="enl-btn enl-x" data-action="delete-link" data-id="${l.id}" aria-label="Anular enlace">×</button>
      </li>`).join('') : '<li class="enl-vacio">No hay enlaces sin usar.</li>';
  }
  async function cargarEnlaces() {
    const conUrl = new Map(ENLACES.filter((l) => l.url).map((l) => [l.id, l.url]));
    ENLACES = (await LESesion.pedir('GET', '/api/admin/enlaces')).enlaces.map((l) => ({ ...l, url: conUrl.get(l.id) }));
  }
  function renderEnlaces() {
    if (API) { renderEnlacesApi(); cargarEnlaces().then(renderEnlacesApi).catch((e) => toast(e.message, 'error')); return; }
    const links = loadLinks().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    $('#links').innerHTML = links.length ? links.map((l) => {
      const active = new Date(l.expiresAt) > new Date();
      return `<li class="link-row">
        <span class="badge" data-type="${l.type}">${l.type === 'repartidor' ? 'Repartidor' : 'Comercio'}</span>
        <code class="link-url" title="${esc(l.url)}">${esc(l.url)}</code>
        <span class="link-meta">${fmtDate(l.createdAt)}</span>
        <span class="pill" data-tono="${active ? 'ok' : 'fail'}">${active ? 'Activo' : 'Expirado'}</span>
        <button type="button" class="btn-sm" data-action="copy-link" data-url="${esc(l.url)}">Copiar</button>
        <button type="button" class="btn-sm danger" data-action="delete-link" data-id="${l.id}" aria-label="Eliminar enlace">Eliminar</button>
      </li>`;
    }).join('') : '<li class="empty"><span class="isotipo"></span><p>Todavía no has generado ningún enlace.</p></li>';
  }

  async function generateLinkApi(type) {
    try {
      const l = await LESesion.pedir('POST', '/api/admin/enlaces', { rol: type });
      ENLACES.unshift(l); verEnlaces = true; renderEnlacesApi();
      try { await navigator.clipboard.writeText(l.url); toast(`Enlace de ${type} creado y copiado · válido 24 h`); }
      catch { toast(`Enlace de ${type} creado · cópialo de la lista`); }
    } catch (e) { toast(e.message, 'error'); }
  }
  function generateLink(type) {
    if (API) { generateLinkApi(type); return; }
    const base = `https://loentrego.github.io/Frontend_Links/form%20${type}/`;   // modo prueba (sin servidor)
    const token = (Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)).toUpperCase();
    const url = `${base}${base.includes('?') ? '&' : '?'}token=${token}`;
    const nowD = new Date();
    const links = loadLinks();
    links.push({ id: token, type, url, createdAt: nowD.toISOString(), expiresAt: new Date(nowD.getTime() + 864e5).toISOString() });
    saveLinks(links);
    renderEnlaces();
    toast(`Enlace de ${type} creado · válido 24 h`);
  }

  // ---------- Liquidación ----------
  // Comercios: lo cobrado contraentrega menos las tarifas de envío (tabla liquidaciones_comercio).
  // Repartidores: cuántos pedidos tuvo, cuánto efectivo cobró y cuánto se le paga
  //   ($5.000 por entregado, $3.000 por recogido sin entregar). Lo que entrega = cobrado − su pago (liquidaciones_repartidor).
  // Sin backend se guarda en este navegador. Los pedidos de la demo son todos de hoy.
  const LIQ_KEY = 'loentrego-admin-liquidacion';
  const TARIFA = 10000;                       // envío que paga el comercio
  const PAGO_ENTREGA = 5000, PAGO_RECOGIDA = 3000;   // al repartidor: por pedido entregado · por pedido que recogió y no pudo entregar
  let liqTab = 'comercios';
  const loadLiq = () => { try { return { comercios: [], repartidores: [], cierres: [], ...JSON.parse(localStorage.getItem(LIQ_KEY) || '{}') }; } catch { return { comercios: [], repartidores: [], cierres: [] }; } };
  const saveLiq = (d) => { try { localStorage.setItem(LIQ_KEY, JSON.stringify(d)); } catch { /* */ } };
  const hoyTxt = () => new Date(Date.now() - 2 * 3600e3).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...TZ });   // la jornada de hoy
  const tarifaDe = (o) => Number(o.tarifa) || TARIFA;
  const estadoLiq = (e) => (e === 'pagada' ? '<span class="pill" data-tono="ok">Pagado</span>' : '<span class="pill" data-tono="wait">Por pagar</span>');

  // ---------- Pedidos por día (calendario) ----------
  const HIST_PED = new Map();       // pedidos traídos del servidor, para abrir su detalle
  const hoyJ = () => diaBog(new Date(Date.now() - 2 * 3600e3));   // la jornada va de 2 a. m. a 2 a. m.
  const correrDiaA = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const correrMesA = (m, n) => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a, b - 1 + n, 1)).toISOString().slice(0, 7); };
  let diaSel = '', DIA = null, diaCargando = false, diaError = '';
  let BUS = null, busTerm = '', busT = 0;                    // búsqueda en todos los días (servidor)
  let calAbierto = false, calMes = '';
  const calN = {};                                           // mes → { dia: { pedidos, abiertos } }
  const solAbiertas = new Set();                             // solicitudes que el admin desplegó
  const solTxt = (c) => (c ? `${c.slice(0, 3)}·${c.slice(3)}` : '—');
  const diaLargo = (d) => { const t = new Date(d + 'T12:00:00Z').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const diaNombre = (d) => (d === hoyJ() ? 'Hoy' : d === correrDiaA(hoyJ(), -1) ? 'Ayer' : diaLargo(d));
  const chev = '<svg class="hi-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const icoCal = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 2.5v4M16 2.5v4"/></svg>';
  const crudos = (r) => r.dias.flatMap((d) => d.solicitudes.flatMap((sl) => sl.pedidos.map((x) => { const o = pedidoUI(x); HIST_PED.set(o.id, o); return o; })));

  async function cargarDia(d) {
    diaSel = d; DIA = null; diaError = ''; diaCargando = true;
    renderPedidos();
    try {
      const r = API ? await LESesion.pedir('GET', `/api/admin/historial?dia=${d}`) : { dias: [] };
      if (diaSel === d) DIA = { dia: d, pedidos: crudos(r) };
    } catch (e) { if (diaSel === d) diaError = e.message || 'No se pudo cargar ese día'; }
    if (diaSel === d) { diaCargando = false; renderPedidos(); }
  }
  // Lo del servidor + lo vivo (lo vivo manda): así hoy se actualiza solo
  function pedidosDelDia() {
    if (!diaSel) diaSel = hoyJ();
    const porId = new Map((DIA?.dia === diaSel ? DIA.pedidos : []).map((o) => [o.id, o]));
    store.all().forEach((o) => { if ((o.jornada || hoyJ()) === diaSel) porId.set(o.id, o); });
    return [...porId.values()];
  }
  function buscarHistorial() {
    const t = ($('#search').value || '').trim();
    const nuevo = t.length >= 3 ? t : '';
    if (nuevo === busTerm) return;
    clearTimeout(busT);
    busT = setTimeout(async () => {
      busTerm = nuevo; BUS = null;
      if (!nuevo) return renderPedidos();
      renderPedidos();
      try {
        const r = API ? await LESesion.pedir('GET', `/api/admin/historial?buscar=${encodeURIComponent(nuevo)}`) : { dias: [] };
        if (busTerm === nuevo) BUS = { term: nuevo, pedidos: crudos(r), hay_mas: r.hay_mas };
      } catch { if (busTerm === nuevo) BUS = { term: nuevo, pedidos: [], error: true }; }
      renderPedidos();
    }, 350);
  }
  async function verMes(m) {
    calMes = m; renderHistorial();
    if (!API) return;
    try { calN[m] = (await LESesion.pedir('GET', `/api/admin/historial/dias?mes=${m}`)).dias; if (calMes === m && calAbierto) renderHistorial(); } catch { /* el calendario sirve sin números */ }
  }

  // Agrupa por solicitud y calcula recogida / entrega
  function porSolicitud(ps) {
    const CERR = ['entregado', 'no_entregado', 'cancelado'], m = new Map();
    for (const o of ps) {
      const k = (o.jornada || '') + (o.solicitud || o.comercio_id || '—');
      if (!m.has(k)) m.set(k, { k, dia: o.jornada, codigo: o.solicitud, comercio: o.comercio || comercioDe(o), pedidos: [] });
      m.get(k).pedidos.push(o);
    }
    return [...m.values()].sort((x, y) => String(x.comercio).localeCompare(String(y.comercio))).map((sl) => {
      sl.pedidos.sort((x, y) => String(x.codigo).localeCompare(String(y.codigo)));
      const vivos = sl.pedidos.filter((o) => o.estado !== 'cancelado');
      return { ...sl, total: sl.pedidos.length, vivos: vivos.length,
        recogidos: vivos.filter((o) => o.estado !== 'por_recoger').length, entregados: sl.pedidos.filter((o) => o.estado === 'entregado').length,
        recogida_completa: sl.pedidos.every((o) => o.estado !== 'por_recoger'), entrega_completa: sl.pedidos.every((o) => CERR.includes(o.estado)),
        abiertos: sl.pedidos.filter((o) => !CERR.includes(o.estado)).length, cobro: vivos.reduce((t, o) => t + (o.cobro || 0), 0) };
    });
  }
  // Tarjeta de solicitud: comercio + número, y una métrica de cómo le fue (entregados · no entregados · en curso)
  function solHTML(sl, abierta) {
    const no = sl.pedidos.filter((o) => o.estado === 'no_entregado' || o.estado === 'cancelado').length;
    const curso = sl.total - sl.entregados - no, pc = (n) => (sl.total ? (n / sl.total) * 100 : 0);
    return `<section class="hi-sol${abierta ? ' abierto' : ''}">
      <button type="button" class="hi-sol-cab" data-action="sol-toggle" data-k="${esc(sl.k)}" aria-expanded="${abierta}">
        <span class="hi-sol-com"><b>${esc(sl.comercio)}</b><small>Solicitud <code>${solTxt(sl.codigo)}</code></small></span>
        <span class="sol-met" aria-label="${sl.entregados} de ${sl.total} entregados${no ? `, ${no} no entregados` : ''}${curso ? `, ${curso} en curso` : ''}">
          <span class="sol-met-num"><b>${sl.entregados}</b>/${sl.total}<small>entregados</small></span>
          <span class="sol-met-barra" aria-hidden="true"><i class="ok" style="width:${pc(sl.entregados)}%"></i><i class="no" style="width:${pc(no)}%"></i><i class="mov" style="width:${pc(curso)}%"></i></span>
          <span class="sol-met-leyenda"><span class="ok">${sl.entregados} entregado${sl.entregados === 1 ? '' : 's'}</span>${no ? `<span class="no">${no} no entregado${no === 1 ? '' : 's'}</span>` : ''}${curso ? `<span class="mov">${curso} en curso</span>` : ''}</span>
        </span>${chev}
      </button>
      ${abierta ? `<div class="rows">${sl.pedidos.map(orderRow).join('')}</div>` : ''}
    </section>`;
  }
  function calHTML() {
    const hoy = hoyJ(), [a, m] = calMes.split('-').map(Number), n = calN[calMes] || {};
    const hueco = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7, total = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const mesTxt = new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('es-CO', { month: 'long', timeZone: 'UTC' });
    const suma = Object.values(n).reduce((t, x) => t + x.pedidos, 0);
    return `<div class="pd-cal" role="dialog" aria-label="Elegir día">
      <div class="pd-cal-cab">
        <button type="button" class="pd-cal-flecha" data-action="cal-mes" data-n="-1" aria-label="Mes anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
        <p><b>${mesTxt.charAt(0).toUpperCase() + mesTxt.slice(1)} ${a}</b><small>${calN[calMes] ? (suma ? `${suma} pedido${suma === 1 ? '' : 's'}` : 'Sin pedidos') : '&nbsp;'}</small></p>
        <button type="button" class="pd-cal-flecha" data-action="cal-mes" data-n="1" aria-label="Mes siguiente"${calMes >= hoy.slice(0, 7) ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      </div>
      <div class="pd-cal-semana" aria-hidden="true">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="pd-cal-dias">${Array.from({ length: total }, (_, i) => {
        const d = `${calMes}-${String(i + 1).padStart(2, '0')}`, x = n[d];
        return `<button type="button" class="pd-cal-dia" data-action="cal-dia" data-dia="${d}" aria-pressed="${d === diaSel}"${d === hoy ? ' aria-current="date"' : ''}${d > hoy ? ' disabled' : ''}${x ? ' data-con' : ''}${i ? '' : ` style="grid-column:${hueco + 1}"`}>
          <span>${i + 1}</span><small>${x ? x.pedidos : ''}</small>${x?.abiertos ? '<i title="Con pedidos en curso"></i>' : ''}</button>`;
      }).join('')}</div>
      <div class="pd-cal-pie"><button type="button" class="btn-sm" data-action="cal-dia" data-dia="${hoy}">Ir a hoy</button><span><i></i> con pedidos en curso</span></div>
    </div>`;
  }

  function renderHistorial() {
    const box = $('#orders');
    if (!box) return;
    if (!diaSel) diaSel = hoyJ();
    if (!DIA && !diaCargando && !diaError) { cargarDia(diaSel); return; }
    const term = ($('#search').value || '').trim().toLowerCase();
    const buscando = term.length >= 3;
    const coincide = (o) => !term || [o.codigo, o.nombre, o.direccion, o.comercio, o.solicitud, o.repartidor_entrega, o.repartidor_recoge].some((v) => String(v || '').toLowerCase().includes(term))
      || (term.replace(/\D/g, '').length >= 3 && String(o.codigo).includes(term.replace(/\D/g, '')));

    if (buscando) {   // resultados de todos los días, agrupados por día
      const porId = new Map((BUS?.term && term.includes(BUS.term.toLowerCase().slice(0, 3)) ? BUS.pedidos : []).map((o) => [o.id, o]));
      [...pedidosDelDia(), ...store.all()].forEach((o) => porId.set(o.id, o));
      const ps = [...porId.values()].filter((o) => coincide(o) && FILTROS[filtro](o));
      const dias = [...new Set(ps.map((o) => o.jornada || hoyJ()))].sort().reverse();
      box.innerHTML = `<div class="pd-bar pd-bar-bus"><span class="pd-bus-txt">${ps.length} resultado${ps.length === 1 ? '' : 's'} para <b>«${esc(term)}»</b> en todos los días${!BUS ? ' <small>buscando…</small>' : ''}</span></div>
        ${dias.length ? dias.map((d) => `<h3 class="pd-dia-tit">${diaNombre(d)}</h3><div class="pd-sols">${porSolicitud(ps.filter((o) => (o.jornada || hoyJ()) === d)).map((sl) => solHTML(sl, true)).join('')}</div>`).join('')
          : `<div class="empty"><p>${BUS ? 'No hay pedidos que coincidan.' : 'Buscando…'}</p></div>`}`;
      return;
    }

    const todos = pedidosDelDia(), ps = todos.filter((o) => FILTROS[filtro](o) && coincide(o));
    const sols = porSolicitud(ps), filtrando = filtro !== 'todos' || term;
    const CERR = ['entregado', 'no_entregado', 'cancelado'];
    const ent = todos.filter((o) => o.estado === 'entregado').length, abiertos = todos.filter((o) => !CERR.includes(o.estado)).length;
    // pedidos en curso de días anteriores (para no perderlos de vista)
    const viejos = store.all().filter((o) => o.jornada && o.jornada < hoyJ() && o.jornada !== diaSel && !CERR.includes(o.estado));
    const ultimoViejo = viejos.map((o) => o.jornada).sort().reverse()[0];
    const hoy = hoyJ();
    box.innerHTML = `
      <div class="pd-bar">
        <div class="pd-fecha">
          <button type="button" class="pd-flecha" data-action="dia-mover" data-n="-1" aria-label="Día anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
          <button type="button" class="pd-dia" data-action="cal-abrir" aria-expanded="${calAbierto}">${icoCal}<span><b>${diaNombre(diaSel)}</b>${diaSel === hoy || diaSel === correrDiaA(hoy, -1) ? `<small>${diaLargo(diaSel)}</small>` : ''}</span>${chev}</button>
          <button type="button" class="pd-flecha" data-action="dia-mover" data-n="1" aria-label="Día siguiente"${diaSel >= hoy ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
        </div>
        <div class="pd-resumen">
          <span><b>${porSolicitud(todos).length}</b><small>solicitudes</small></span>
          <span><b>${todos.length}</b><small>pedidos</small></span>
          <span class="ok"><b>${ent}</b><small>entregados</small></span>
          <span class="mov"><b>${abiertos}</b><small>en curso</small></span>
        </div>
        ${calAbierto ? calHTML() : ''}
      </div>
      ${viejos.length && ultimoViejo ? `<button type="button" class="pd-viejos" data-action="cal-dia" data-dia="${ultimoViejo}"><i></i>${viejos.length} pedido${viejos.length === 1 ? '' : 's'} en curso de días anteriores · ver ${diaNombre(ultimoViejo).toLowerCase()}${chev}</button>` : ''}
      ${diaCargando && !todos.length ? '<div class="empty"><p>Cargando…</p></div>'
        : diaError && !todos.length ? `<div class="empty"><p>${esc(diaError)}</p><button type="button" class="btn-sm" data-action="dia-recargar">Reintentar</button></div>`
        : !sols.length ? `<div class="empty"><span class="isotipo"></span><p>${filtrando ? 'No hay pedidos que coincidan este día.' : diaSel === hoy ? 'Hoy todavía no hay solicitudes.' : 'Ese día no hubo solicitudes.'}</p></div>`
        : `<div class="pd-sols">${sols.map((sl) => solHTML(sl, filtrando || sols.length === 1 || solAbiertas.has(sl.k))).join('')}</div>`}`;
  }

  function renderLiquidacion() {
    const d = loadLiq(), all = store.all();
    const entregados = all.filter((o) => o.estado === 'entregado');
    $$('[data-liq-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.liqTab === liqTab)));
    const box = $('#liq');

    if (liqTab === 'comercios') {
      $('#liq-txt').textContent = 'Lo que se le entrega a cada comercio: lo cobrado contraentrega menos sus envíos. Con pedidos en curso no se puede liquidar.';
      const yaLiq = new Set(d.comercios.flatMap((l) => l.pedidos));
      const pend = COMERCIOS.map((c) => {
        const mios = all.filter((o) => comercioDe(o) === c.nombre && !yaLiq.has(o.id));
        const ps = mios.filter((o) => o.estado === 'entregado');
        const curso = mios.filter((o) => !FINALES.includes(o.estado));
        const recaudo = ps.reduce((t, o) => t + (o.cobro || 0), 0), tarifas = ps.reduce((t, o) => t + tarifaDe(o), 0);
        return { c, ps, curso, recaudo, tarifas, neto: recaudo - tarifas };
      }).filter((x) => x.ps.length || x.curso.length);
      box.innerHTML = `
        <article class="card">
          <header class="card-head"><h2>Pendiente por liquidar</h2><small class="liq-nota">Pedidos que aún no entran en una liquidación</small></header>
          ${pend.length ? `<div class="liq-tabla" role="table">
            <div class="liq-fila liq-th" role="row"><span>Comercio</span><span>Entregados</span><span>Cobrado</span><span>Envíos</span><span>A entregar</span><span></span></div>
            ${pend.map((x) => { const k = 'c:' + x.c.nombre, abierto = liqAbiertos.has(k); return `<div class="liq-fila" role="row">
              <span class="liq-quien">${flecha(k, abierto, x.c.nombre)}<b>${esc(x.c.nombre)}</b>${x.curso.length ? `<small class="liq-curso">${x.curso.length} en curso</small>` : ''}</span>
              <span data-l="Entregados · ">${x.ps.length}</span><span data-l="Cobrado · ">${money(x.recaudo)}</span><span class="liq-menos" data-l="Envíos · ">${x.tarifas ? '−' + money(x.tarifas) : money(0)}</span>
              <span class="liq-neto${x.neto < 0 ? ' debe' : ''}" data-l="A entregar · ">${x.neto < 0 ? `Debe ${money(-x.neto)}` : money(x.neto)}</span>
              <span>${botonLiquidar('liq-comercio', `data-nombre="${esc(x.c.nombre)}"`, x.curso.length, x.ps.length)}</span>
            </div>
            ${abierto ? detallePedidos([...x.ps, ...x.curso], (o) => `<span class="liq-ped-num">${o.estado === 'entregado' ? `${money(o.cobro || 0)} <small>− ${money(tarifaDe(o))}</small>` : '<small>aún no se cobra</small>'}</span>`, (o) => `Repartidor: ${rider(riderOf(o)).nombre}`) : ''}`; }).join('')}</div>`
            : '<div class="empty"><span class="isotipo"></span><p>No hay nada pendiente por liquidar.</p></div>'}
        </article>
        ${historialLiq(d.comercios, 'comercio', (l) => `${l.pedidos.length} pedido${l.pedidos.length === 1 ? '' : 's'} · cobrado ${money(l.recaudo)} · envíos −${money(l.tarifas)}`, (l) => (l.neto < 0 ? `Debe ${money(-l.neto)}` : money(l.neto)))}`;
      return;
    }

    // Repartidores: pedidos, efectivo cobrado y su pago; lo que debe entregar es la diferencia
    $('#liq-txt').textContent = `A cada repartidor se le pagan ${money(PAGO_ENTREGA)} por pedido entregado y ${money(PAGO_RECOGIDA)} por pedido que recogió y no pudo entregar. Con pedidos en curso no se puede liquidar.`;
    const yaLiq = new Set(d.repartidores.flatMap((x) => x.pedidos));
    const filas = RIDERS.map((r) => {
      const mios = all.filter((o) => riderOf(o) === r.id && !yaLiq.has(o.id));
      const ent = mios.filter((o) => o.estado === 'entregado');
      const rec = mios.filter((o) => o.estado === 'no_entregado' && (o.historial || []).some((h) => h[0] === 'recogido'));
      const curso = mios.filter((o) => !FINALES.includes(o.estado)).length;
      const cobrado = ent.reduce((t, o) => t + (o.cobro || 0), 0);
      const pago = ent.length * PAGO_ENTREGA + rec.length * PAGO_RECOGIDA;
      const enCurso = mios.filter((o) => !FINALES.includes(o.estado));
      return { r, ent, rec, curso, enCurso, cerrados: [...ent, ...rec, ...mios.filter((o) => o.estado === 'no_entregado' && !rec.includes(o))], cobrado, pago, neto: cobrado - pago };
    }).filter((x) => x.cerrados.length || x.curso);
    box.innerHTML = `
      <article class="card">
        <header class="card-head"><h2>Pendiente por liquidar</h2><small class="liq-nota">Pedidos cerrados que aún no entran en una liquidación</small></header>
        ${filas.length ? `<div class="liq-tabla" role="table">
          <div class="liq-fila liq-th rep" role="row"><span>Repartidor</span><span>Pedidos</span><span>Cobró</span><span>Su pago</span><span>Debe entregar</span><span>Entregó</span><span></span></div>
          ${filas.map((x) => { const k = 'r:' + x.r.id, abierto = liqAbiertos.has(k); return `<div class="liq-fila rep" role="row" data-neto="${x.neto}">
            <span class="liq-quien">${flecha(k, abierto, x.r.nombre)}<span class="avatar rep" ${riderStyle(x.r.id)}>${initials(x.r.nombre)}</span><b>${esc(x.r.nombre)}</b>
              <small>${x.ent.length} entregado${x.ent.length === 1 ? '' : 's'} · ${x.rec.length} recogido${x.rec.length === 1 ? '' : 's'} sin entregar</small>${x.curso ? `<small class="liq-curso">${x.curso} en curso</small>` : ''}</span>
            <span data-l="Pedidos · ">${x.cerrados.length}</span>
            <span data-l="Cobró · ">${money(x.cobrado)}</span>
            <span class="liq-menos" data-l="Su pago · " title="${x.ent.length} × ${money(PAGO_ENTREGA)} + ${x.rec.length} × ${money(PAGO_RECOGIDA)}">−${money(x.pago)}</span>
            <span class="liq-neto${x.neto < 0 ? ' debe' : ''}" data-l="Debe entregar · ">${x.neto < 0 ? `Se le pagan ${money(-x.neto)}` : money(x.neto)}</span>
            <span class="liq-entrego">${x.neto > 0 ? `<input class="input liq-recibido" type="text" inputmode="numeric" placeholder="${x.neto}" aria-label="Efectivo que entregó ${esc(x.r.nombre)}"><small class="liq-dif" data-dif></small>` : '<small class="liq-nota">—</small>'}</span>
            <span>${botonLiquidar('liq-repartidor', `data-id="${x.r.id}"`, x.curso, x.cerrados.length)}</span>
          </div>
          ${abierto ? detallePedidos([...x.cerrados, ...x.enCurso], (o) => `<span class="liq-ped-num">${o.estado === 'entregado' ? `${money(o.cobro || 0)} <small>+ ${money(PAGO_ENTREGA)}</small>` : x.rec.includes(o) ? `<small>+ ${money(PAGO_RECOGIDA)} (recogido)</small>` : o.estado === 'no_entregado' ? '<small>sin pago (no lo recogió)</small>' : '<small>en curso</small>'}</span>`, (o) => `Comercio: ${comercioDe(o)}`) : ''}`; }).join('')}</div>
          <p class="liq-nota pie">"Entregó" es opcional: si lo dejas vacío se toma que entregó exacto lo que debía.</p>`
          : '<div class="empty"><span class="isotipo"></span><p>No hay pedidos de repartidores por liquidar.</p></div>'}
      </article>
      ${historialLiq(d.repartidores, 'repartidor',
        (x) => `${x.entregados} entregado${x.entregados === 1 ? '' : 's'} · ${x.recogidos} recogido${x.recogidos === 1 ? '' : 's'} · cobró ${money(x.cobrado)} · su pago ${money(x.pago)}${x.recibido !== x.neto && x.neto > 0 ? ` · ${difTxt(x.recibido - x.neto).toLowerCase()}` : ''}`,
        (x) => (x.neto < 0 ? `Se le pagan ${money(-x.neto)}` : `Entregó ${money(x.recibido)}`))}`;
  }
  const liqAbiertos = new Set();
  const flecha = (k, abierto, nombre) => `<button type="button" class="liq-flecha" data-liq-abrir="${esc(k)}" aria-expanded="${abierto}" aria-label="${abierto ? 'Ocultar' : 'Ver'} pedidos de ${esc(nombre)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`;
  const botonLiquidar = (accion, attrs, curso, n) => (curso
    ? `<button type="button" class="btn-sm" disabled title="Tiene ${curso} pedido${curso === 1 ? '' : 's'} en curso">Liquidar</button>`
    : n ? `<button type="button" class="btn-sm" data-action="${accion}" ${attrs}>Liquidar</button>` : '');
  function detallePedidos(lista, lado, quien) {
    return `<ul class="liq-peds">${lista.map((o) => `<li>
      <span class="row-code">${o.codigo}</span>
      <span class="liq-ped-main"><b>${esc(o.nombre)}</b><small>${esc(quien(o))}</small></span>
      ${pill(o.estado)}${lado(o)}</li>`).join('')}</ul>`;
  }
  const difTxt = (n) => (n === 0 ? 'Exacto' : n < 0 ? `Faltan ${money(-n)}` : `Sobran ${money(n)}`);
  const numero = (v) => { const t = String(v || '').trim(); const neg = /^-|^−/.test(t); const n = Number(t.replace(/\D/g, '')) || 0; return neg ? -n : n; };
  function historialLiq(lista, tipo, detalle, valor) {
    if (!lista.length) return '';
    const nombre = (x) => (tipo === 'comercio' ? x.comercio : rider(x.repartidor).nombre);
    return `<article class="card">
      <header class="card-head"><h2>${tipo === 'comercio' ? 'Liquidaciones' : 'Pagos'}</h2></header>
      <ul class="liq-hist">${lista.slice().reverse().map((x) => `<li>
        <span class="liq-quien"><b>${esc(nombre(x))}</b><small>${new Date(x.creado).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...TZ })} · ${detalle(x)}</small></span>
        <span class="liq-neto${x.neto < 0 ? ' debe' : ''}">${valor(x)}</span>
        <span class="liq-acc">${estadoLiq(x.estado)}${x.estado !== 'pagada' ? `<button type="button" class="btn-sm" data-action="liq-pagar" data-tipo="${tipo}" data-id="${x.id}">Marcar pagado</button>` : ''}</span>
      </li>`).join('')}</ul></article>`;
  }

  // ---------- Intercambio ----------
  const EX_KEY = 'loentrego-admin-exchanges';
  const loadEx = () => { try { return JSON.parse(localStorage.getItem(EX_KEY) || '[]'); } catch { return []; } };

  function renderIntercambio() {
    const all = store.all();
    const from = $('#ex-from');
    const to = $('#ex-to');
    const pkg = $('#ex-package');
    const keepFrom = from.value;
    const keepPkg = pkg.value;
    from.innerHTML = '<option value="">Elige quién lo tiene</option>' + RIDERS.map((r) => `<option value="${r.id}">${r.nombre}</option>`).join('');
    from.value = keepFrom;
    const keepTo = to.value !== from.value ? to.value : '';
    to.innerHTML = '<option value="">Elige quién lo entrega ahora</option>' + RIDERS.filter((r) => r.id !== from.value).map((r) => `<option value="${r.id}">${r.nombre}</option>`).join('');
    to.value = keepTo;
    const active = from.value ? all.filter((o) => riderOf(o) === from.value && !FINALES.includes(o.estado)) : [];
    pkg.innerHTML = !from.value
      ? '<option value="">Primero elige el repartidor actual</option>'
      : active.length
        ? '<option value="">Elige el paquete</option>' + active.map((o) => `<option value="${o.id}">${o.codigo} · ${o.nombre} (${ESTADOS[o.estado].label.toLowerCase()})</option>`).join('')
        : '<option value="">No tiene pedidos activos</option>';
    pkg.value = active.some((o) => o.id === keepPkg) ? keepPkg : '';
    pkg.disabled = !active.length;
    $('#btn-exchange').disabled = !(from.value && to.value && pkg.value);

    const ex = loadEx().slice().reverse();
    $('#ex-history').innerHTML = ex.length ? ex.map((h) => `
      <li class="hist"><code>${h.codigo}</code><span>${h.from}</span><span class="arrow">→</span><span>${h.to}</span><time>${fmtDate(h.at)}</time></li>`).join('')
      : '<li class="empty"><span class="isotipo"></span><p>Todavía no se ha hecho ningún intercambio.</p></li>';
  }

  function doExchange() {
    const id = $('#ex-package').value;
    const toId = $('#ex-to').value;
    if (!id) return;
    const o = store.update(id, (x) => { x.repartidor = toId; });
    const ex = loadEx();
    ex.push({ codigo: o.codigo, from: rider($('#ex-from').value).nombre, to: rider(toId).nombre, at: new Date().toISOString() });
    try { localStorage.setItem(EX_KEY, JSON.stringify(ex.slice(-30))); } catch { /* */ }
    toast(`${o.codigo} ahora lo entrega ${rider(toId).nombre}`);
    $('#ex-from').value = ''; $('#ex-to').value = ''; $('#ex-package').value = '';
    renderIntercambio();
  }

  // ---------- Acciones (delegación) ----------
  const actions = {
    'liq-comercio': (el) => {
      const d = loadLiq(), ya = new Set(d.comercios.flatMap((l) => l.pedidos));
      const mios = store.all().filter((o) => comercioDe(o) === el.dataset.nombre && !ya.has(o.id));
      if (mios.some((o) => !FINALES.includes(o.estado))) { toast('Tiene pedidos en curso: se liquida cuando terminen', 'error'); return; }
      const ps = mios.filter((o) => o.estado === 'entregado');
      if (!ps.length) return;
      const recaudo = ps.reduce((s, o) => s + (o.cobro || 0), 0), tarifas = ps.reduce((s, o) => s + tarifaDe(o), 0);
      d.comercios.push({ id: 'l' + Date.now(), comercio: el.dataset.nombre, pedidos: ps.map((o) => o.id), recaudo, tarifas, neto: recaudo - tarifas, estado: 'aprobada', creado: new Date().toISOString() });
      saveLiq(d); renderLiquidacion(); toast(`Liquidación de ${el.dataset.nombre} lista para pagar`);
    },
    'liq-repartidor': (el) => {
      const d = loadLiq(), ya = new Set(d.repartidores.flatMap((x) => x.pedidos));
      const mios = store.all().filter((o) => riderOf(o) === el.dataset.id && !ya.has(o.id));
      const ent = mios.filter((o) => o.estado === 'entregado');
      const rec = mios.filter((o) => o.estado === 'no_entregado' && (o.historial || []).some((h) => h[0] === 'recogido'));
      const cerrados = mios.filter((o) => o.estado === 'entregado' || o.estado === 'no_entregado');
      if (mios.some((o) => !FINALES.includes(o.estado))) { toast('Tiene pedidos en curso: se liquida cuando terminen', 'error'); return; }
      if (!cerrados.length) return;
      const cobrado = ent.reduce((t, o) => t + (o.cobro || 0), 0), pago = ent.length * PAGO_ENTREGA + rec.length * PAGO_RECOGIDA, neto = cobrado - pago;
      const inp = el.closest('.liq-fila').querySelector('.liq-recibido');
      const recibido = neto > 0 ? (inp && inp.value.trim() ? numero(inp.value) : neto) : 0;
      d.repartidores.push({ id: 'pg' + Date.now(), repartidor: el.dataset.id, pedidos: cerrados.map((o) => o.id), entregados: ent.length, recogidos: rec.length,
        cobrado, pago, neto, recibido, estado: neto < 0 ? 'aprobada' : 'pagada', creado: new Date().toISOString() });
      saveLiq(d); renderLiquidacion();
      toast(neto < 0 ? `A ${rider(el.dataset.id).nombre} se le pagan ${money(-neto)}` : recibido === neto ? `${rider(el.dataset.id).nombre} liquidado, entregó exacto` : `${rider(el.dataset.id).nombre}: ${difTxt(recibido - neto).toLowerCase()}`, recibido === neto || neto < 0 ? undefined : 'error');
    },
    'liq-pagar': (el) => {
      const d = loadLiq(), lista = el.dataset.tipo === 'comercio' ? d.comercios : d.repartidores;
      const x = lista.find((y) => y.id === el.dataset.id); if (!x) return;
      x.estado = 'pagada'; x.pagada = new Date().toISOString();
      saveLiq(d); renderLiquidacion(); toast('Marcado como pagado');
    },
    'ver-enlaces': () => { verEnlaces = !verEnlaces; marcarEnlaces(API ? ENLACES.length : loadLinks().length); },
    ficha: (el) => { if (el.dataset.ver === 'datos') fichasAbiertas.add(el.dataset.id); else fichasAbiertas.delete(el.dataset.id); renderCuentas(); },
    'sol-estado': (el) => {
      const est = el.dataset.estado, txt = est === 'contactada' ? 'marcada como contactada' : 'rechazada';
      if (est === 'descartada' && !confirm(`¿Rechazar la solicitud de ${el.dataset.nombre}? Sale de la lista.`)) return;
      if (API) {
        LESesion.pedir('PATCH', `/api/admin/solicitudes/${el.dataset.id}`, { estado: est })
          .then(() => { SOLS = SOLS.filter((x) => x.id !== el.dataset.id); renderSolicitudes(); toast(`Solicitud ${txt}`); })
          .catch((e) => toast(e.message, 'error'));
        return;
      }
      saveSol(loadSol().map((x) => (x.id === el.dataset.id ? { ...x, estado: est } : x))); renderSolicitudes(); toast(`Solicitud ${txt}`); },
    'ver-novedades': (el) => abrirNovedades(el.dataset.tipo, el.dataset.id, el.dataset.nombre),
    'cerrar-novedades': () => cerrarNovedades(),
    'bodega-abrir': () => abrirBodega(),
    'bodega-cerrar': () => cerrarBodega(),
    'bodega-hacer': (el) => hacerBodega(el),
    'open-order': (el) => openDrawer(el.dataset.id),
    'sol-toggle': (el) => { const k = el.dataset.k; if (solAbiertas.has(k)) solAbiertas.delete(k); else solAbiertas.add(k); renderHistorial(); },
    'cal-abrir': () => { calAbierto = !calAbierto; if (calAbierto) verMes(diaSel.slice(0, 7)); else renderHistorial(); },
    'cal-mes': (el) => verMes(correrMesA(calMes, Number(el.dataset.n))),
    'cal-dia': (el) => { calAbierto = false; cargarDia(el.dataset.dia); },
    'dia-mover': (el) => { const d = correrDiaA(diaSel, Number(el.dataset.n)); if (d <= hoyJ()) { calAbierto = false; cargarDia(d); } },
    'dia-recargar': () => cargarDia(diaSel),
    'close-drawer': () => closeDrawer(),
    'set-estado': (el) => {
      const e = el.dataset.estado;
      if (API) {
        const cuerpo = { estado: e };
        if (e === 'no_entregado' || e === 'devolucion') {
          const nota = prompt(e === 'devolucion' ? '¿Qué pasó en la entrega? (suma un reintento)' : '¿Por qué se devuelve al comercio? (queda en el historial)');
          if (nota === null) return;
          Object.assign(cuerpo, { motivo: 'otro', nota: nota.trim() || 'Registrado por soporte' });
        } else if (!confirm(`¿Marcar el pedido como "${ESTADOS[e].label}"? No se puede deshacer.`)) return;
        LESesion.pedir('POST', `/api/admin/pedidos/${currentId}/estado`, cuerpo)
          .then((p) => { ponerPedido(p); toast(`${guia(p.codigo)}: ${ESTADOS[p.estado].label.toLowerCase()}`); })
          .catch((err) => toast(err.message, 'error'));
        return;
      }
      const o = store.update(currentId, (x) => {
        if (x.estado === e) return;
        x.estado = e;
        x.historial = [...(x.historial || []), [e, now()]];
        if (e === 'no_entregado' && !x.motivo) x.motivo = 'otro';
      });
      toast(`${o.codigo}: ${ESTADOS[e].label.toLowerCase()}`);
    },
    filter: (el) => { filtro = el.dataset.filter; renderPedidos(); },
    'gen-link': (el) => generateLink(el.dataset.type),
    'copy-link': async (el) => {
      const icono = el.hasAttribute('data-icono');
      try { await navigator.clipboard.writeText(el.dataset.url); if (!icono) el.textContent = 'Copiado'; el.dataset.ok = ''; if (icono) toast('Enlace copiado'); }
      catch { if (!icono) el.textContent = 'No se pudo'; else toast('No se pudo copiar', 'error'); }
      setTimeout(() => { if (!icono) el.textContent = 'Copiar'; delete el.dataset.ok; }, 1600);
    },
    'delete-link': (el) => {
      if (API) {
        if (!confirm('¿Anular este enlace? Ya no servirá para registrarse.')) return;
        LESesion.pedir('DELETE', `/api/admin/enlaces/${el.dataset.id}`).then(() => { ENLACES = ENLACES.filter((l) => l.id !== el.dataset.id); renderEnlacesApi(); toast('Enlace anulado'); })
          .catch((e) => toast(e.message, 'error'));
        return;
      }
      saveLinks(loadLinks().filter((l) => l.id !== el.dataset.id)); renderEnlaces(); toast('Enlace eliminado'); },
    exchange: () => doExchange(),
    'toggle-account': (el) => {
      const menu = $('#account-menu');
      const open = menu.dataset.state !== 'open';
      menu.dataset.state = open ? 'open' : 'closed';
      el.setAttribute('aria-expanded', String(open));
    },
    'reset-demo': () => { store.reset(); toast('Datos de prueba restablecidos'); },
    abrir: (el) => { cerrarBusqueda(); if (el.dataset.tipo === 'pedido') openDrawer(el.dataset.id); else abrirFicha(el.dataset.tipo, el.dataset.id); },
    tema: (el) => aplicarTema(el.dataset.tema),
    logout: () => LESesion.salir(),
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) { const fn = actions[el.dataset.action]; if (fn) { e.preventDefault(); fn(el, e); } return; }
    const rp = e.target.closest('[data-res-periodo]');
    const sp = e.target.closest('[data-st-periodo]');
    if (sp) { stPeriodo = sp.dataset.stPeriodo; abrirPeriodo(false); renderCuentas(); return; }
    if (e.target.closest('.cu-per-btn')) { abrirPeriodo($('#cu-per-menu').hidden); return; }
    const cu = e.target.closest('[data-cuenta]');
    if (cu) { cuentaTipo = cu.dataset.cuenta; renderCuentas(); return; }
    if (rp) { resPeriodo = rp.dataset.resPeriodo; $$('[data-res-periodo]').forEach((b) => b.setAttribute('aria-pressed', String(b === rp))); renderResumen(); countUp($('#view-resumen')); return; }
    if (!e.target.closest('.search')) cerrarBusqueda();
    // Cerrar menú de cuenta al hacer clic fuera
    const menu = $('#account-menu');
    if (menu.dataset.state === 'open' && !e.target.closest('.account')) {
      menu.dataset.state = 'closed';
      $('[data-action="toggle-account"]').setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-liq-tab]');
    if (t) { liqTab = t.dataset.liqTab; renderLiquidacion(); }
    const fl = e.target.closest('[data-liq-abrir]');
    if (fl) { const k = fl.dataset.liqAbrir; liqAbiertos.has(k) ? liqAbiertos.delete(k) : liqAbiertos.add(k); renderLiquidacion(); }
  });
  document.addEventListener('input', (e) => {
    const fila = e.target.closest('.liq-fila');
    if (!fila) return;
    if (e.target.classList.contains('liq-recibido')) {
      const dif = e.target.value.trim() ? numero(e.target.value) - Number(fila.dataset.neto) : null;
      const el = fila.querySelector('[data-dif]');
      el.textContent = dif === null ? '' : difTxt(dif);
      el.className = 'liq-dif' + (dif < 0 ? ' falta' : dif > 0 ? ' sobra' : '');
    }
  });
  document.addEventListener('change', (e) => {
    if (API && e.target.id === 'reasignar-recoge') {
      const campo = 'repartidor_recoge_id';
      LESesion.pedir('PATCH', `/api/admin/pedidos/${currentId}`, { [campo]: e.target.value })
        .then((p) => { ponerPedido(p); toast(`${p.codigo}: ${campo === 'repartidor_recoge_id' ? 'recoge' : 'entrega'} ${rider(e.target.value).nombre}`); })
        .catch((err) => { toast(err.message, 'error'); renderDrawer(); });
      return;
    }
    if (e.target.id === 'reassign') {
      const o = store.update(currentId, (x) => { x.repartidor = e.target.value; });
      toast(`${o.codigo} reasignado a ${rider(e.target.value).nombre}`);
    }
    if (e.target.id === 'ex-from' || e.target.id === 'ex-to' || e.target.id === 'ex-package') renderIntercambio();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      cerrarBusqueda();
      if ($('#drawer').dataset.state === 'open') closeDrawer();
      $('#account-menu').dataset.state = 'closed';
    }
    // Atajo: "/" enfoca la búsqueda de pedidos
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      $('#search').focus();
    }
  });
  document.addEventListener('le:orders', () => {
    if (view !== 'mapa') VIEWS[view].render();   // el mapa se actualiza solo (y no debe cortar una edición)
    if (currentId) renderDrawer();
  });

  // ---------- Inicio ----------
  // Datos del servidor: quién entró, repartidores, comercios y solicitudes
  const fechaCorta = (iso) => new Date(iso).toLocaleDateString('es-CO', { month: 'short', year: 'numeric', ...TZ });
  async function cargarDatos() {
    const yo = await window.LEYo;
    Object.assign(ADMIN, { nombre: yo.nombre, correo: yo.correo || '', celular: yo.celular ? phone(yo.celular) : '', rol: LESesion.esSistema(yo) ? 'Admin técnico' : 'Admin', sistema: LESesion.esSistema(yo) });
    if (!API) return;
    const [reps, coms, sols] = await Promise.all([
      LESesion.pedir('GET', '/api/admin/repartidores'), LESesion.pedir('GET', '/api/admin/comercios'), LESesion.pedir('GET', '/api/admin/solicitudes?estado=nueva')]);
    RIDERS.splice(0, RIDERS.length, ...reps.repartidores.filter((r) => r.estado !== 'retirado'));
    COMERCIOS.splice(0, COMERCIOS.length, ...coms.comercios.map((c) => ({ ...c, categoria: c.tipo, zona: c.localidad || c.area || '', contacto: c.admin || '', desde: fechaCorta(c.creado) })));
    SOLS = sols.solicitudes;
    await cargarPedidos();
    setInterval(() => { if (!document.hidden) cargarPedidos().catch(() => {}); }, 30000);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try { await cargarDatos(); } catch (e) { toast(`No se pudieron cargar los datos: ${e.message}`, 'error'); }
    $$('[data-admin-name]').forEach((el) => { el.textContent = el.dataset.adminName === 'first' ? ADMIN.nombre.split(' ')[0] : ADMIN.nombre; });
    $$('[data-admin-initials]').forEach((el) => { el.textContent = initials(ADMIN.nombre); });
    $$('[data-admin-rol]').forEach((el) => { el.textContent = ADMIN.rol; });
    $$('[data-admin-correo]').forEach((el) => { el.textContent = ADMIN.correo || '—'; });
    $$('[data-admin-celular]').forEach((el) => { el.textContent = ADMIN.celular || '—'; });
    const ms = $('.menu-sistema'); if (ms) ms.hidden = !ADMIN.sistema;
    $('#search').addEventListener('input', () => { buscar(); if (view === 'pedidos') { renderPedidos(); buscarHistorial(); } });
    $('#search').addEventListener('focus', buscar);
    aplicarTema(localStorage.getItem('loentrego-admin-tema') || 'auto');
    window.addEventListener('hashchange', () => go(location.hash.slice(1), { push: false }));
    document.addEventListener('click', (e) => { if (verEnlaces && !e.target.closest('.cu-invitar')) { verEnlaces = false; marcarEnlaces(API ? ENLACES.length : loadLinks().length); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && verEnlaces) { verEnlaces = false; marcarEnlaces(API ? ENLACES.length : loadLinks().length); } });
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-pl]'); if (b && b.dataset.pl !== view) go(b.dataset.pl); });
    go(location.hash.slice(1) || 'resumen', { push: false });
    LESesion.mostrar();
  });
})();
