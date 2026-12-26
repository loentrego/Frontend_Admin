// LoEntrego · Panel admin — asistente de asignación de recogidas
//  1. Equipo: quién trabaja hoy y, si quieres, sus zonas (en blanco = que decidan las reglas y el historial).
//  2. Reglas: topes y cuánto pesa cada criterio (zona, historial de 30 días, cercanía, carga pareja).
//  3. Propuesta: el servidor reparte; aquí se revisa en un resumen corto, se mueve lo que haga falta y se confirma.
//  Nada se asigna hasta tocar "Confirmar". Se abre con cualquier botón [data-asg-abrir].
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const API = !!(window.LESesion && LESesion.real);
  const avisar = (m, t) => (window.LEAdmin && LEAdmin.toast ? LEAdmin.toast(m, t) : alert(m));
  const COLORES = ['#B5DB2E', '#8FD3FF', '#FFB547', '#C3B9FF', '#7EE0C3', '#FF6B83', '#F6A6FF', '#FFD36B'];
  const iniciales = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  // Lo que dura mientras está abierto
  let S = null;   // { paso, datos (GET), equipo: Map(id → {trabaja, zonas:Set}), reglas, rehacer, propuesta, mover: Map(comercio → rep|'' ) }

  const PESOS = [
    ['peso_zona', 'Zona', 'Que la recogida caiga en las zonas que le pusiste'],
    ['peso_historial', 'Conoce el comercio', 'Quién lo ha recogido en los últimos 30 días, y qué tan rápido'],
    ['peso_cercania', 'Recorrido cercano', 'Que quede cerca de sus otras paradas de hoy'],
    ['peso_carga', 'Carga pareja', 'Repartir parejo entre todos'],
  ];

  function montar() {
    if ($('#asg-ov')) return;
    const ov = document.createElement('div');
    ov.id = 'asg-ov'; ov.className = 'asg-ov'; ov.hidden = true;
    ov.innerHTML = `<section class="asg" role="dialog" aria-modal="true" aria-labelledby="asg-tit">
      <header class="asg-cab">
        <div><small id="asg-fecha">Recogidas de hoy</small><h3 id="asg-tit">Asignar recogidas</h3></div>
        <button type="button" class="asg-x" data-asg="cerrar" aria-label="Cerrar">×</button>
      </header>
      <nav class="asg-pasos" aria-label="Pasos">
        <button type="button" data-asg-paso="1"><i>1</i>Equipo</button>
        <button type="button" data-asg-paso="2"><i>2</i>Reglas</button>
        <button type="button" data-asg-paso="3"><i>3</i>Propuesta</button>
      </nav>
      <div class="asg-cuerpo" id="asg-cuerpo" aria-live="polite"></div>
      <footer class="asg-pie" id="asg-pie"></footer>
    </section>`;
    document.body.append(ov);
    ov.addEventListener('click', alClic);
    ov.addEventListener('change', alCambio);
    ov.addEventListener('input', alInput);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ov.hidden) cerrar(); });
  }

  async function abrir() {
    if (!API) { avisar('La asignación automática funciona con el servidor (admin.loentrego.com)', 'error'); return; }
    montar();
    S = { paso: 1, cargando: true };
    $('#asg-ov').hidden = false; document.body.style.overflow = 'hidden';
    pintar();
    try {
      const d = await LESesion.pedir('GET', '/api/admin/asignacion');
      S.datos = d;
      S.equipo = new Map(d.repartidores.map((r) => [r.id, { trabaja: r.trabaja, zonas: new Set(r.zonas || []) }]));
      S.reglas = { ...d.reglas };
      S.rehacer = false;
      S.cargando = false;
      const f = new Date(d.jornada + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
      $('#asg-fecha').textContent = `Recogidas · ${f.charAt(0).toUpperCase()}${f.slice(1)}`;
    } catch (e) { S.error = e.message; S.cargando = false; }
    pintar();
  }
  function cerrar() { $('#asg-ov').hidden = true; document.body.style.overflow = ''; S = null; }

  const nombreTerr = (id) => ((S.datos.territorios || []).find((t) => t.id === id) || {}).nombre || id;
  const repNombre = (id) => (S.datos.repartidores.find((r) => r.id === id) || {}).nombre || '—';
  const colorRep = (id) => COLORES[Math.max(0, S.datos.repartidores.findIndex((r) => r.id === id)) % COLORES.length];
  const trabajan = () => S.datos.repartidores.filter((r) => S.equipo.get(r.id).trabaja);

  // ---------- Pintar ----------
  function pintar() {
    if (!S) return;
    $$('#asg-ov [data-asg-paso]').forEach((b) => { const n = Number(b.dataset.asgPaso); b.setAttribute('aria-current', String(n === S.paso)); b.dataset.hecho = String(n < S.paso); b.disabled = n > S.paso; });
    const cuerpo = $('#asg-cuerpo'), pie = $('#asg-pie');
    if (S.cargando) { cuerpo.innerHTML = '<p class="asg-cargando"><span></span>Cargando…</p>'; pie.innerHTML = ''; return; }
    if (S.error) { cuerpo.innerHTML = `<p class="asg-error">${esc(S.error)}</p>`; pie.innerHTML = '<button type="button" class="btn" data-asg="cerrar">Cerrar</button>'; return; }
    if (S.paso === 1) pintarEquipo(cuerpo, pie);
    else if (S.paso === 2) pintarReglas(cuerpo, pie);
    else pintarPropuesta(cuerpo, pie);
  }

  function opcionesZonas(r) {
    const ya = S.equipo.get(r.id).zonas, ts = S.datos.territorios || [];
    const grupo = (capa, etiqueta) => {
      const op = ts.filter((t) => t.capas.includes(capa) && !ya.has(t.id)).map((t) => `<option value="${esc(t.id)}">${esc(t.nombre)}${t.municipio !== 'bogota' ? ` · ${t.municipio === 'soacha' ? 'Soacha' : 'Funza'}` : ''}</option>`).join('');
      return op ? `<optgroup label="${etiqueta}">${op}</optgroup>` : '';
    };
    return `<option value="">+ Zona</option>${grupo('localidad', 'Localidades')}${grupo('upz', 'UPZ')}`;
  }

  function pintarEquipo(cuerpo, pie) {
    const d = S.datos, p = d.pendientes || {};
    cuerpo.innerHTML = `
      ${d.sugerido ? '<p class="asg-nota">Te dejamos marcado el equipo del último día. Cambia lo que haga falta.</p>' : ''}
      <p class="asg-sub">¿Quién trabaja hoy? Ponle zonas a quien quieras; si las dejas en blanco, deciden las reglas y el historial.</p>
      <ul class="asg-equipo">${d.repartidores.length ? d.repartidores.map((r) => {
        const e = S.equipo.get(r.id);
        return `<li class="asg-rep" data-trabaja="${e.trabaja}">
          <label class="asg-check"><input type="checkbox" data-asg-trabaja="${r.id}" ${e.trabaja ? 'checked' : ''}><span class="asg-av" style="--c:${colorRep(r.id)}">${esc(iniciales(r.nombre))}</span><b>${esc(r.nombre)}</b></label>
          <div class="asg-zonas">
            ${[...e.zonas].map((z) => `<span class="asg-chip">${esc(nombreTerr(z))}<button type="button" data-asg-quitar="${r.id}|${esc(z)}" aria-label="Quitar ${esc(nombreTerr(z))}">×</button></span>`).join('')}
            ${e.trabaja ? `<select class="asg-mas" data-asg-zona="${r.id}" aria-label="Agregar zona a ${esc(r.nombre)}">${opcionesZonas(r)}</select>` : ''}
            ${e.trabaja && !e.zonas.size ? '<small class="asg-libre">Cualquier zona</small>' : ''}
          </div>
        </li>`;
      }).join('') : '<li class="asg-vacio">No hay repartidores activos.</li>'}</ul>`;
    const n = trabajan().length;
    pie.innerHTML = `<span class="asg-pie-txt"><b>${pl(n, 'trabaja', 'trabajan')} hoy</b> · ${pl(p.por_recoger || 0, 'pedido por recoger', 'pedidos por recoger')}${p.sin_asignar ? ` (${p.sin_asignar} sin asignar)` : ''}</span>
      <button type="button" class="btn" data-asg="a-reglas" ${n ? '' : 'disabled'}>Siguiente: reglas</button>`;
  }

  function pintarReglas(cuerpo, pie) {
    const r = S.reglas;
    cuerpo.innerHTML = `
      <p class="asg-sub">Reglas base. Se guardan para la próxima vez.</p>
      <div class="asg-topes">
        <label class="asg-num"><span>Máximo de pedidos por repartidor</span><input type="number" min="1" max="500" data-asg-regla="max_pedidos" value="${r.max_pedidos}"></label>
        <label class="asg-num"><span>Máximo de paradas (comercios) por repartidor</span><input type="number" min="1" max="100" data-asg-regla="max_comercios" value="${r.max_comercios}"></label>
      </div>
      <label class="asg-sw"><input type="checkbox" data-asg-regla="solo_su_zona" ${r.solo_su_zona ? 'checked' : ''}><i aria-hidden="true"></i>
        <span><b>Solo su zona</b><small>Quien tenga zonas no recibe recogidas fuera de ellas</small></span></label>
      <h4 class="asg-h">Cuánto pesa cada criterio</h4>
      <div class="asg-pesos">${PESOS.map(([k, t, ayuda]) => `
        <label class="asg-peso"><span class="asg-peso-t"><b>${t}</b><small>${ayuda}</small></span>
          <input type="range" min="0" max="5" step="1" data-asg-regla="${k}" value="${r[k]}" aria-valuetext="${['nada', 'muy poco', 'poco', 'medio', 'mucho', 'lo más importante'][r[k]]}">
          <output>${['Nada', 'Muy poco', 'Poco', 'Medio', 'Mucho', 'Máximo'][r[k]]}</output></label>`).join('')}</div>
      <label class="asg-sw asg-rehacer"><input type="checkbox" data-asg-rehacer ${S.rehacer ? 'checked' : ''}><i aria-hidden="true"></i>
        <span><b>Rehacer también lo ya asignado</b><small>Vuelve a repartir los pedidos que ya tienen quién los recoja y siguen por recoger</small></span></label>`;
    pie.innerHTML = `<button type="button" class="btn-sm" data-asg="a-equipo">Atrás</button>
      <button type="button" class="btn" data-asg="proponer">Ver propuesta</button>`;
  }

  function pintarPropuesta(cuerpo, pie) {
    const pr = S.propuesta;
    if (!pr) { cuerpo.innerHTML = '<p class="asg-cargando"><span></span>Calculando la propuesta…</p>'; pie.innerHTML = ''; return; }
    // aplicar lo que movió el admin
    const todas = [...pr.por_repartidor.flatMap((r) => r.paradas.map((p) => ({ ...p, rep: r.id }))), ...pr.sin_asignar.map((p) => ({ ...p, rep: '' }))];
    const destino = (p) => (S.mover.has(p.comercio_id) ? S.mover.get(p.comercio_id) : p.rep);
    const grupos = trabajan().map((r) => {
      const ps = todas.filter((p) => destino(p) === r.id);
      const base = pr.por_repartidor.find((x) => x.id === r.id) || { ya_tenia: 0 };
      return { r, ps, pedidos: ps.reduce((n, p) => n + p.pedidos.length, 0), ya: base.ya_tenia };
    });
    const sin = todas.filter((p) => !destino(p));
    const totalAsig = grupos.reduce((n, g) => n + g.pedidos, 0);
    const opciones = (sel) => `<option value=""${sel ? '' : ' selected'}>Sin asignar</option>` + trabajan().map((r) => `<option value="${r.id}"${sel === r.id ? ' selected' : ''}>${esc(r.nombre)}</option>`).join('');
    const fila = (p, razon) => `<li class="asg-parada">
        <div class="asg-parada-txt"><b>${esc(p.nombre)}</b><small>${esc([...new Set([p.upz, p.localidad].filter(Boolean))].join(' · ') || p.direccion || '')}</small>
          ${razon ? `<em>${esc(razon)}</em>` : ''}</div>
        <span class="asg-n">${p.pedidos.length}</span>
        <select data-asg-mover="${esc(p.comercio_id)}" aria-label="Mover ${esc(p.nombre)}">${opciones(destino(p))}</select>
      </li>`;
    const max = Math.max(1, ...grupos.map((g) => g.pedidos + g.ya));
    cuerpo.innerHTML = `
      <div class="asg-resumen">
        <div><b>${pr.resumen.pedidos}</b><small>pedidos</small></div>
        <div><b>${pr.resumen.paradas}</b><small>paradas</small></div>
        <div><b>${grupos.filter((g) => g.ps.length).length}/${grupos.length}</b><small>repartidores</small></div>
        <div data-alerta="${sin.length > 0}"><b>${sin.reduce((n, p) => n + p.pedidos.length, 0)}</b><small>sin asignar</small></div>
      </div>
      ${pr.resumen.pedidos ? '' : '<p class="asg-nota">No hay pedidos por recoger sin asignar. Activa «Rehacer también lo ya asignado» en Reglas si quieres volver a repartir.</p>'}
      <div class="asg-grupos">${grupos.map((g) => `
        <article class="asg-grupo" style="--c:${colorRep(g.r.id)}">
          <header><span class="asg-av">${esc(iniciales(g.r.nombre))}</span>
            <div><b>${esc(g.r.nombre)}</b><small>${pl(g.pedidos, 'pedido', 'pedidos')} · ${pl(g.ps.length, 'parada', 'paradas')}${g.ya ? ` · ya tenía ${g.ya}` : ''}</small></div></header>
          <span class="asg-barra"><i style="--w:${((g.pedidos + g.ya) / max) * 100}%"></i><i class="asg-ya" style="--w:${(g.ya / max) * 100}%"></i></span>
          <ol class="asg-paradas">${g.ps.length ? g.ps.map((p) => fila(p, S.mover.has(p.comercio_id) ? 'Lo moviste tú' : (p.razones || []).join(' · '))).join('') : '<li class="asg-vacio">Sin paradas nuevas</li>'}</ol>
        </article>`).join('')}
        ${sin.length ? `<article class="asg-grupo asg-sin"><header><span class="asg-av">!</span><div><b>Sin asignar</b><small>Elige a quién se los das o déjalos para después</small></div></header>
          <ol class="asg-paradas">${sin.map((p) => fila(p, S.mover.has(p.comercio_id) ? 'Lo dejaste sin asignar' : p.razon)).join('')}</ol></article>` : ''}
      </div>`;
    pie.innerHTML = `<button type="button" class="btn-sm" data-asg="a-reglas">Atrás</button>
      <button type="button" class="btn-sm" data-asg="proponer">Volver a calcular</button>
      <button type="button" class="btn" data-asg="confirmar" ${totalAsig || (S.rehacer && sin.length) ? '' : 'disabled'}>Confirmar · ${pl(totalAsig, 'pedido', 'pedidos')}</button>`;
  }

  // ---------- Acciones ----------
  async function guardarEquipo() {
    const repartidores = trabajan().map((r) => ({ id: r.id, zonas: [...S.equipo.get(r.id).zonas] }));
    await LESesion.pedir('PUT', '/api/admin/asignacion/equipo', { repartidores });
  }
  async function guardarReglas() {
    const r = S.reglas, o = S.datos.reglas, cambios = {};
    for (const k of Object.keys(r)) if (r[k] !== o[k]) cambios[k] = r[k];
    if (Object.keys(cambios).length) S.datos.reglas = await LESesion.pedir('PUT', '/api/admin/asignacion/reglas', cambios);
  }
  async function proponer() {
    S.paso = 3; S.propuesta = null; S.mover = new Map(); pintar();
    try {
      await guardarReglas();
      S.propuesta = await LESesion.pedir('POST', '/api/admin/asignacion/propuesta', { rehacer: S.rehacer });
    } catch (e) { avisar(e.message, 'error'); S.paso = 2; }
    pintar();
  }
  async function confirmar(btn) {
    const pr = S.propuesta, asignaciones = [];
    const todas = [...pr.por_repartidor.flatMap((r) => r.paradas.map((p) => ({ ...p, rep: r.id }))), ...pr.sin_asignar.map((p) => ({ ...p, rep: '' }))];
    for (const p of todas) {
      const rep = S.mover.has(p.comercio_id) ? S.mover.get(p.comercio_id) : p.rep;
      if (!rep && !S.rehacer) continue;   // sin asignar y nada que quitar
      for (const id of p.pedidos) asignaciones.push({ pedido_id: id, repartidor_id: rep || null });
    }
    if (!asignaciones.length) return;
    btn.disabled = true; btn.textContent = 'Asignando…';
    try {
      const r = await LESesion.pedir('POST', '/api/admin/despacho/asignar', { modo: 'recogida', asignaciones });
      avisar(`Listo: ${pl(r.asignados, 'pedido asignado', 'pedidos asignados')}`);
      cerrar();
      window.LEMapa?.recargar?.();
      document.dispatchEvent(new CustomEvent('le:asignacion'));
    } catch (e) { avisar(e.message, 'error'); btn.disabled = false; pintar(); }
  }

  async function alClic(e) {
    if (!S) return;
    if (e.target === $('#asg-ov')) { cerrar(); return; }
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.asg;
    if (a === 'cerrar') return cerrar();
    if (b.dataset.asgQuitar) { const [id, z] = b.dataset.asgQuitar.split('|'); S.equipo.get(id).zonas.delete(z); return pintar(); }
    if (b.dataset.asgPaso) { const n = Number(b.dataset.asgPaso); if (n === 3 && !S.propuesta) return; if (n < S.paso) { S.paso = n; pintar(); } return; }
    if (a === 'a-equipo') { S.paso = 1; return pintar(); }
    if (a === 'a-reglas') {
      if (S.paso === 1) { b.disabled = true; try { await guardarEquipo(); } catch (err) { avisar(err.message, 'error'); b.disabled = false; return; } }
      S.paso = 2; return pintar();
    }
    if (a === 'proponer') return proponer();
    if (a === 'confirmar') return confirmar(b);
  }
  function alCambio(e) {
    const t = e.target; if (!S) return;
    if (t.dataset.asgTrabaja) { S.equipo.get(t.dataset.asgTrabaja).trabaja = t.checked; return pintar(); }
    if (t.dataset.asgZona) { if (t.value) { S.equipo.get(t.dataset.asgZona).zonas.add(t.value); pintar(); } return; }
    if (t.dataset.asgMover) { S.mover.set(t.dataset.asgMover, t.value); return pintar(); }
    if (t.matches('[data-asg-rehacer]')) { S.rehacer = t.checked; return; }
    if (t.dataset.asgRegla === 'solo_su_zona') { S.reglas.solo_su_zona = t.checked; return; }
    if (t.dataset.asgRegla && t.type === 'number') {
      const min = Number(t.min), max = Number(t.max), n = Math.round(Number(t.value));
      S.reglas[t.dataset.asgRegla] = Math.min(max, Math.max(min, Number.isFinite(n) ? n : min)); t.value = S.reglas[t.dataset.asgRegla];
    }
  }
  function alInput(e) {
    const t = e.target;
    if (S && t.type === 'range' && t.dataset.asgRegla) {
      S.reglas[t.dataset.asgRegla] = Number(t.value);
      t.nextElementSibling.textContent = ['Nada', 'Muy poco', 'Poco', 'Medio', 'Mucho', 'Máximo'][t.value];
    }
  }

  document.addEventListener('click', (e) => { if (e.target.closest('[data-asg-abrir]')) { e.preventDefault(); abrir(); } });
  window.LEAsignar = { abrir };
})();
