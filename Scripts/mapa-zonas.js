// =====================================================================
//  LoEntrego · Admin — Mapa: localidades y zonas de reparto
//
//  Dos tipos de zona, ambos como polígonos WGS84 (EPSG:4326, [lon, lat]):
//
//   1. LOCALIDADES (referencia, solo lectura): las 19 localidades de Bogotá,
//      los cuadrantes de Funza y las comunas de Soacha (Scripts/territorio.json).
//      Se colorean según la demanda de pedidos.
//   2. ZONAS DE REPARTO (editables): el área que atiende cada repartidor.
//      Son las que usa la AUTOASIGNACIÓN y se exportan a GeoJSON / PostGIS.
//
//  3. ÁREAS (municipios con cobertura y su tarifa): en el panel admin solo se ven;
//     en el panel de sistema (montar({ areas: true })) también se editan.
//
//  No se rastrea la ubicación de los repartidores: el mapa solo muestra
//  zonas asignadas y la demanda de pedidos.
//
//  Sin datos de ejemplo: la demanda y los repartidores llegan de la API.
// =====================================================================
(() => {
  'use strict';

  const CLAVE = 'loentrego-admin-zonas-v2';   // v2: se empieza sin zonas
  const CLAVE_AREAS = 'loentrego-areas-v2';     // áreas de cobertura (las edita el panel de sistema); v2: ids numéricos
  const TARIFA_BASE = 10000;
  const FUENTE_UI = 'Poppins, system-ui, sans-serif';

  // Paleta de datos (marca + acentos del manual): un color por repartidor
  const COLORES_REP = ['#8FD3FF', '#FFB547', '#FF8FB1', '#7EE0C3', '#C3B9FF', '#FF9F6E', '#6FA8FF', '#F2DE6B'];
  // Demanda (localidades): de tranquila a caliente
  const NIVELES = [
    { id: 'caliente', label: 'Caliente', min: 55, color: '#FF6B83' },
    { id: 'alta', label: 'Alta', min: 35, color: '#FFB547' },
    { id: 'normal', label: 'Normal', min: 15, color: '#8FD3FF' },
    { id: 'tranquila', label: 'Tranquila', min: 0, color: '#9C8FFF' },
  ];
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',');

  // ---------- Cobertura de servicio (web) [lat, lon] ----------
  const B = { b5: [4.750, -74.130], b6: [4.725, -74.150], b7: [4.700, -74.180], b8: [4.665, -74.195], b9: [4.630, -74.205], b10: [4.600, -74.200], b11: [4.575, -74.190], b12: [4.545, -74.175] };
  const COBERTURA = {
    bogota: [[4.795, -74.030], [4.805, -74.065], [4.800, -74.100], [4.780, -74.118], B.b5, B.b6, B.b7, B.b8, B.b9, B.b10, B.b11, B.b12, [4.510, -74.150], [4.480, -74.120], [4.470, -74.090], [4.500, -74.065], [4.550, -74.060], [4.600, -74.045], [4.655, -74.035], [4.725, -74.020]],
    funza: [B.b5, B.b6, B.b7, B.b8, [4.655, -74.250], [4.700, -74.262], [4.760, -74.245], [4.768, -74.195], [4.760, -74.160]],
    soacha: [B.b8, B.b9, B.b10, B.b11, B.b12, [4.525, -74.200], [4.520, -74.245], [4.555, -74.285], [4.610, -74.280], [4.655, -74.250]],
  };
  const MUNICIPIOS = { bogota: 'Bogotá', funza: 'Funza', soacha: 'Soacha' };
  // ids como en la base (areas.id y zonas.id son enteros): 1 Bogotá, 2 Funza, 3 Soacha
  const AREA_NUM = { bogota: 1, funza: 2, soacha: 3 };
  const AREAS_INICIALES = () => Object.entries(AREA_NUM).map(([k, id]) => ({ id, nombre: MUNICIPIOS[k], tarifa: TARIFA_BASE, activa: true, partes: [COBERTURA[k].map(([la, lo]) => [lo, la])] }));
  const siguienteId = (lista) => lista.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
  const idEntero = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
  // área de un valor que puede venir como id (1), clave vieja ('bogota') o nombre ('Bogotá')
  const idArea = (v) => {
    if (idEntero(v) && areas.some((a) => a.id === Number(v))) return Number(v);
    const t = String(v ?? '').trim().toLowerCase();
    const a = areas.find((x) => x.nombre.toLowerCase() === t) || areas.find((x) => x.id === AREA_NUM[t]);
    return (a || areas[0] || { id: 1 }).id;
  };

  // ---------- Demanda por localidad: [pedidos hoy, minutos promedio] ----------
  // Sin datos de ejemplo: llegará de la API (pedidos por localidad). Mientras tanto, vacía.
  const DEMANDA = {};

  // ---------- Zonas de reparto iniciales ----------
  const SEMILLAS = [
    { id: 'usaquen', nombre: 'Usaquén', municipio: 'bogota', centro: [4.722, -74.036], repartidores: ['r2'] },
    { id: 'suba', nombre: 'Suba', municipio: 'bogota', centro: [4.748, -74.086], repartidores: ['r2'] },
    { id: 'chapinero', nombre: 'Chapinero', municipio: 'bogota', centro: [4.650, -74.057], repartidores: ['r1'] },
    { id: 'barrios', nombre: 'Barrios Unidos', municipio: 'bogota', centro: [4.672, -74.085], repartidores: ['r1'] },
    { id: 'engativa', nombre: 'Engativá', municipio: 'bogota', centro: [4.706, -74.116], repartidores: ['r2'] },
    { id: 'fontibon', nombre: 'Fontibón', municipio: 'bogota', centro: [4.672, -74.150], repartidores: ['r3'] },
    { id: 'centro', nombre: 'Centro · Teusaquillo', municipio: 'bogota', centro: [4.610, -74.075], repartidores: ['r1'] },
    { id: 'puente', nombre: 'Puente Aranda', municipio: 'bogota', centro: [4.625, -74.112], repartidores: ['r3'] },
    { id: 'kennedy', nombre: 'Kennedy', municipio: 'bogota', centro: [4.628, -74.155], repartidores: ['r3'] },
    { id: 'bosa', nombre: 'Bosa', municipio: 'bogota', centro: [4.605, -74.188], repartidores: ['r4'] },
    { id: 'sur', nombre: 'Tunjuelito · C. Bolívar', municipio: 'bogota', centro: [4.565, -74.140], repartidores: ['r5'] },
    { id: 'usme', nombre: 'Usme · San Cristóbal', municipio: 'bogota', centro: [4.525, -74.100], repartidores: ['r6'] },
    { id: 'funza', nombre: 'Funza', municipio: 'funza', centro: [4.716, -74.214], repartidores: ['r2'] },
    { id: 'soacha', nombre: 'Soacha', municipio: 'soacha', centro: [4.585, -74.230], repartidores: ['r7'] },
  ];

  // ---------- Utilidades ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('es-CO');
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const KX = Math.cos(4.64 * Math.PI / 180);
  const riders = () => (window.LEAdmin && window.LEAdmin.riders) || [];
  const riderNombre = (id) => (riders().find((r) => r.id === id) || {}).nombre || id;
  const riderColor = (id) => { const i = riders().findIndex((r) => r.id === id); return COLORES_REP[(i < 0 ? 7 : i) % COLORES_REP.length]; };
  const iniciales = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'zona';
  let semilla = 11;
  const rnd = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  // ---------- Geometría [lon, lat] ----------
  const dentroAnillo = (lon, lat, ring) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  // par/impar: un anillo dentro de otro de la misma zona es un hueco
  const dentroZona = (lon, lat, z) => z.partes.reduce((n, ring) => n + (dentroAnillo(lon, lat, ring) ? 1 : 0), 0) % 2 === 1;
  const areaFirmada = (ring) => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]); return a / 2; };
  const areaKm2 = (z) => poligonos(z).reduce((s, p) => s + Math.abs(areaFirmada(p[0])) - p.slice(1).reduce((h, r) => h + Math.abs(areaFirmada(r)), 0), 0) * 111.32 * 111.32 * KX;
  function centroide(ring) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
    }
    return a ? [cx / (3 * a), cy / (3 * a)] : ring[0];
  }
  const parteMayor = (z) => z.partes.reduce((m, r) => (Math.abs(areaFirmada(r)) > Math.abs(areaFirmada(m)) ? r : m), z.partes[0]);
  const cacheEtiqueta = new WeakMap();
  function puntoEtiqueta(z) {
    const clave = z.partes.map((r) => r.length + ':' + r[0]).join('|');
    const c0 = cacheEtiqueta.get(z);
    if (c0 && c0.clave === clave) return c0.p;
    const ring = parteMayor(z);
    let p = centroide(ring);
    if (!dentroAnillo(p[0], p[1], ring)) {
      let largo = -1;
      const ys = ring.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (let k = 1; k < 12; k++) {
        const lat = y0 + (y1 - y0) * k / 12, xs = [];
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if ((yi > lat) !== (yj > lat)) xs.push((xj - xi) * (lat - yi) / (yj - yi) + xi);
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > largo) { largo = xs[i + 1] - xs[i]; p = [(xs[i] + xs[i + 1]) / 2, lat]; }
      }
    }
    cacheEtiqueta.set(z, { clave, p });
    return p;
  }
  function distBorde(lon, lat, z) {
    let d = Infinity;
    for (const ring of z.partes) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0] * KX, ay = ring[j][1], bx2 = ring[i][0] * KX, by2 = ring[i][1], px = lon * KX, py = lat;
      const dx = bx2 - ax, dy = by2 - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(px - ax - t * dx, py - ay - t * dy));
    }
    return d;
  }
  const seCortan = (a, b, c, d) => {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  function autoCruce(ring) {
    const n = ring.length;
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (seCortan(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return true;
    }
    return false;
  }

  // Agrupa los anillos de una zona en polígonos [exterior, ...huecos]
  function poligonos(z) {
    const info = z.partes.map((r, i) => ({ r, i, a: Math.abs(areaFirmada(r)), dentroDe: z.partes.filter((o, j) => j !== i && dentroAnillo(r[0][0], r[0][1], o)).length }));
    const ext = info.filter((x) => x.dentroDe % 2 === 0), hue = info.filter((x) => x.dentroDe % 2 === 1);
    const polis = ext.map((e) => [e.r]);
    hue.forEach((h) => {
      const cand = ext.map((e, k) => [e, k]).filter(([e]) => dentroAnillo(h.r[0][0], h.r[0][1], e.r)).sort((a, b) => a[0].a - b[0].a)[0];
      if (cand) polis[cand[1]].push(h.r);
    });
    return polis;
  }
  const cerrado = (r) => { const c = r.map((p) => [p[0], p[1]]); c.push([c[0][0], c[0][1]]); return c; };
  const aPC = (z) => poligonos(z).map((p) => p.map(cerrado));
  // MultiPolygon de polygon-clipping -> anillos sin repetir el primer punto, sin migajas
  function dePC(mp) {
    const partes = [];
    mp.forEach((poli) => poli.forEach((ring) => {
      let r = ring.slice(0, -1).map(([x, y]) => [r6(x), r6(y)]);
      r = r.filter((p, i) => i === 0 || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1]);
      if (r.length >= 3 && Math.abs(areaFirmada(r)) > 2e-9) partes.push(r);
    }));
    return partes;
  }
  // La zona "ganadora" se queda con su área: a las demás se les resta (se parten y se adaptan)
  function recortarVecinas(ganadora) {
    const pc = window.polygonClipping;
    if (!pc) return [];
    const esArea = areas.includes(ganadora);
    const g = aPC(ganadora), eliminadas = [];
    const quedan = (esArea ? areas : zonas).filter((z) => {
      if (z === ganadora) return true;
      try {
        const res = dePC(pc.difference(aPC(z), g));
        if (!res.length) { if (esArea) return true; eliminadas.push(z); return false; }
        z.partes = res;
      } catch { /* geometría rara: se deja igual */ }
      return true;
    });
    if (esArea) areas = quedan; else zonas = quedan;
    return eliminadas;
  }

  // Zonas de reparto iniciales: Voronoi de los centros recortado al municipio
  function recortarSemiplano(ring, ci, cj) {
    const mx = ((ci[0] + cj[0]) / 2) * KX, my = (ci[1] + cj[1]) / 2, nx = (cj[0] - ci[0]) * KX, ny = cj[1] - ci[1];
    const f = (p) => (p[0] * KX - mx) * nx + (p[1] - my) * ny;
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], fp = f(p), fq = f(q);
      if (fp <= 0) out.push(p);
      if ((fp <= 0) !== (fq <= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out;
  }
  function zonasIniciales() {
    const cob = Object.fromEntries(Object.entries(COBERTURA).map(([k, v]) => [k, v.map(([la, lo]) => [lo, la])]));
    const zonas0 = SEMILLAS.map((s) => {
      let ring = cob[s.municipio];
      const c = [s.centro[1], s.centro[0]];
      if (s.municipio === 'bogota') for (const o of SEMILLAS) if (o !== s && o.municipio === 'bogota') ring = recortarSemiplano(ring, c, [o.centro[1], o.centro[0]]);
      return { id: SEMILLAS.indexOf(s) + 1, nombre: `Zona ${SEMILLAS.indexOf(s) + 1}`, municipio: s.municipio, repartidores: [...s.repartidores], prioridad: 0, partes: [ring.map(([x, y]) => [r6(x), r6(y)])] };
    });
    // cortes sobre el borde de Funza/Soacha: vértices compartidos
    const sobre = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L || 1);
      return t > 1e-6 && t < 1 - 1e-6 && Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.sqrt(L || 1) < 2e-6;
    };
    const bog = zonas0.filter((z) => z.municipio === 'bogota').flatMap((z) => z.partes[0]);
    zonas0.filter((z) => z.municipio !== 'bogota').forEach((z) => {
      const ring = z.partes[0];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const en = bog.filter((p) => sobre(p, a, b) && !ring.some((w) => Math.abs(w[0] - p[0]) < 1e-6 && Math.abs(w[1] - p[1]) < 1e-6));
        if (!en.length) continue;
        en.sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1]));
        const u = en.filter((p, k) => !k || Math.abs(p[0] - en[k - 1][0]) > 1e-6 || Math.abs(p[1] - en[k - 1][1]) > 1e-6);
        ring.splice(i + 1, 0, ...u.map((p) => [...p])); i += u.length;
      }
    });
    zonas0.forEach((z) => { z.municipio = AREA_NUM[z.municipio]; });
    return zonas0;
  }

  const enCobertura = ([lo, la]) => areas.some((a) => dentroZona(lo, la, a));
  const areaDe = (id) => areas.find((a) => a.id === Number(id));
  const pesos = (n) => '$' + fmt(Math.round(Number(n) || 0));

  // Un color propio para cada localidad (ninguno se repite): tonos repartidos con el ángulo áureo
  // Paleta de la marca (fríos, lavandas, menta, lima, ámbar y rosas), alternando familias para que vecinas no se parezcan
  const PALETA_LOC = ['#8FD3FF', '#FFB547', '#B79CFF', '#5EE0B8', '#FF8FB1', '#C7E356', '#5B8CFF', '#FFD97A', '#E58CF2', '#43C6E8',
    '#FF9F6E', '#9BE38A', '#9F7BFF', '#FF7A9C', '#2FD3A8', '#F2C14E', '#7FB0FF', '#F7A6D4', '#B5DB2E', '#8C6BFF',
    '#FFC1A1', '#6FE3E3', '#D6A8FF', '#FFE08A', '#4FA3FF', '#A8EFC9', '#FF9E9E', '#C6B6FF', '#E8F08A', '#9AD0F5', '#FFAEC2'];
  // k de 0 a 1: celeste suave → lima → ámbar → coral
  // Recogida y entrega se pintan con escalas distintas: verde azulado (recoger en el comercio) y amarillo → naranja → rojo
  // (llevar al cliente). Los no entregados (vuelven a despacharse) tienen su propio color, único: fucsia (NO_ENTREGADO).
  const ESCALAS = { recogida: [[196, 243, 230], [95, 214, 190], [20, 160, 150], [0, 96, 110]], entrega: [[255, 226, 140], [255, 170, 60], [245, 100, 30], [200, 30, 30]] };
  const NO_ENTREGADO = '#E6007E';
  function colorCalor(k) {
    const pasos = ESCALAS[typeof modoOp === 'undefined' ? 'entrega' : modoOp] || ESCALAS.entrega;
    const x = Math.max(0, Math.min(1, k)) * (pasos.length - 1), i = Math.min(pasos.length - 2, Math.floor(x)), f = x - i;
    const c = pasos[i].map((v, j) => Math.round(v + (pasos[i + 1][j] - v) * f));
    return `rgba(${c[0]},${c[1]},${c[2]},${0.25 + 0.45 * k})`;
  }
  const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
  const colorLocalidad = (i, a = 1) => hexA(PALETA_LOC[i % PALETA_LOC.length], a);

  // Tema: en claro el mapa va en papel (fondo claro, líneas oscuras)
  const esClaro = () => { const t = document.documentElement.dataset.tema; return t === 'claro' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches); };
  const T = () => esClaro()
    ? { calle: 'rgba(30,24,70,.22)', avenida: 'rgba(30,24,70,.5)', borde: 'rgba(30,24,70,.35)', cob: 'rgba(30,24,70,.45)', resalte: '#1B1370', relleno: 'rgba(27,19,112,.06)', etiFondo: 'rgba(255,255,255,.92)', etiTexto: '#1B1370', alfaLoc: 0.22 }
    : { calle: 'rgba(214,208,255,.16)', avenida: 'rgba(230,226,255,.32)', borde: 'rgba(236,233,248,.26)', cob: 'rgba(236,233,248,.32)', resalte: '#FFFFFF', relleno: 'rgba(255,255,255,.08)', etiFondo: 'rgba(18,12,82,.82)', etiTexto: '#F4F2FF', alfaLoc: 0.3 };
  document.addEventListener('le:tema', () => { callesSucias = true; if (typeof arrancar === 'function') arrancar(); });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { callesSucias = true; arrancar(); });

  // ---------- Estado ----------
  let zonas = [];        // zonas de reparto (editables)
  let territorio = [];   // localidades (solo lectura)
  let areas = [];        // áreas de cobertura (editables solo en el panel de sistema)
  let puedeAreas = false;
  let esSistema = false;   // el mapa del panel de sistema (ya no se usa): sin despacho
  let tipo = 'localidades';
  function cargarAreas() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE_AREAS) || 'null');
      if (d && Array.isArray(d.areas) && d.areas.length) { areas = d.areas; return; }
    } catch { /* datos dañados */ }
    areas = AREAS_INICIALES();
  }
  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
      if (d && Array.isArray(d.zonas) && d.zonas.length) {
        zonas = d.zonas;
        // ids enteros como en la base: las zonas guardadas antes con texto se renumeran
        const usados = new Set();
        zonas.forEach((z) => { z.id = idEntero(z.id); if (z.id && !usados.has(z.id)) usados.add(z.id); else z.id = null; });
        zonas.forEach((z) => { if (!z.id) { z.id = Math.max(0, ...usados) + 1; usados.add(z.id); } z.municipio = idArea(z.municipio); });
        // las zonas de reparto no llevan nombre de localidad
        zonas.forEach((z) => {
          const k = z.nombre && SEMILLAS.findIndex((x) => x.nombre === z.nombre);
          if (k >= 0 && SEMILLAS[k].nombre === z.nombre) z.nombre = `Zona ${k + 1}`;
          if (k >= 0 && !z.repartidores.length) z.repartidores = [...SEMILLAS[k].repartidores];   // ninguna zona sin repartidor
          z.repartidores = z.repartidores.slice(0, 1);
        });
        return;
      }
    } catch { /* datos dañados */ }
    zonas = [];   // todavía no hay repartidores en la plataforma: sin zonas iniciales
  }
  // ---------- Servidor (admin.loentrego.com): las zonas y áreas viven en la base ----------
  const API = !!(window.LESesion && LESesion.real);
  const TXT_GUARDA = API ? 'Se guarda en el servidor' : 'Se guarda en este navegador';
  async function cargarDelServidor() {
    // Las zonas fijas ya no existen: el día se reparte por localidad o UPZ (despacho)
    const [reps, ar] = await Promise.all([LESesion.pedir('GET', '/api/admin/repartidores'), LESesion.pedir('GET', '/api/admin/areas')]);
    window.LEAdmin = window.LEAdmin || { riders: [] };
    const lista = window.LEAdmin.riders;
    const activos = reps.repartidores.filter((x) => x.estado === 'activo').map((x) => ({ id: x.id, nombre: x.nombre, celular: x.celular, minutos: x.minutos_entrega }));
    lista.splice(0, lista.length, ...activos);
    areas = ar.features.length ? areasDeGeoJSON(ar) : [];
    zonas = [];
  }
  let enviando = 0, pendienteEnvio = false;
  async function enviarAlServidor() {
    const el = $('#mz-guardado');
    if (enviando) { pendienteEnvio = true; return; }
    enviando = 1;
    if (el) { el.textContent = 'Guardando…'; el.classList.remove('ok'); }
    try {
      if (puedeAreas) await LESesion.pedir('PUT', '/api/admin/areas', areasGeoJSON());
      if (el) { el.textContent = 'Guardado en el servidor'; el.classList.add('ok'); clearTimeout(avisoGuardado); avisoGuardado = setTimeout(() => { el.classList.remove('ok'); el.textContent = TXT_GUARDA; }, 1800); }
    } catch (e) {
      // La base no aceptó el cambio: se muestra por qué y se vuelve a lo que hay guardado
      aviso(`No se guardó: ${e.message}`, 'error');
      if (el) el.textContent = 'No se guardó';
      try { const id = tipo === 'areas' && elegida !== null && areas[elegida] ? areas[elegida].id : null; await cargarDelServidor(); const k = id === null ? -1 : areas.findIndex((x) => x.id === id); elegida = k >= 0 ? k : null; huboCambio(); pintarDetalle(); arrancar(); } catch { /* */ }
    } finally {
      enviando = 0;
      if (pendienteEnvio) { pendienteEnvio = false; enviarAlServidor(); }
    }
  }
  let temporizadorEnvio = 0;
  let avisoGuardado = 0;
  function guardar() {
    if (API) { clearTimeout(temporizadorEnvio); temporizadorEnvio = setTimeout(enviarAlServidor, 700); huboCambio(); return; }
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ version: 1, actualizado: new Date().toISOString(), zonas }));
      if (puedeAreas) localStorage.setItem(CLAVE_AREAS, JSON.stringify({ version: 1, actualizado: new Date().toISOString(), areas }));
    } catch { /* modo privado */ }
    const el = $('#mz-guardado');
    if (el) { el.textContent = 'Cambios guardados'; el.classList.add('ok'); clearTimeout(avisoGuardado); avisoGuardado = setTimeout(() => { el.classList.remove('ok'); el.textContent = TXT_GUARDA; }, 1800); }
    huboCambio();
  }

  // ---------- GeoJSON ----------
  const cerrar = (ring) => { const r = ring.map(([x, y]) => [r6(x), r6(y)]); const a = r[0], b = r[r.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) r.push([...a]); return r; };
  const antihorario = (ring) => (areaFirmada(ring) < 0 ? [...ring].reverse() : ring);
  const horario = (ring) => (areaFirmada(ring) > 0 ? [...ring].reverse() : ring);
  const geometria = (z) => {
    const polis = poligonos(z).map((p) => [cerrar(antihorario(p[0])), ...p.slice(1).map((h) => cerrar(horario(h)))]);
    return polis.length === 1 ? { type: 'Polygon', coordinates: polis[0] } : { type: 'MultiPolygon', coordinates: polis };
  };
  function aGeoJSON() {
    return {
      type: 'FeatureCollection', name: 'zonas_loentrego',
      features: zonas.map((z) => ({ type: 'Feature', id: z.id, properties: { id: z.id, nombre: z.nombre, area_id: z.municipio, repartidor_id: z.repartidores[0] || null, activa: z.activa !== false }, geometry: geometria(z) })),
    };
  }
  function areasGeoJSON() {
    return {
      type: 'FeatureCollection', name: 'areas_loentrego',
      features: areas.map((a) => ({ type: 'Feature', id: a.id, properties: { id: a.id, nombre: a.nombre, tarifa: Number(a.tarifa) || 0, activa: a.activa !== false }, geometry: geometria(a) })),
    };
  }
  function areasDeGeoJSON(gj) {
    const feats = gj && gj.type === 'FeatureCollection' ? gj.features || [] : gj && gj.type === 'Feature' ? [gj] : null;
    if (!feats) throw new Error('El archivo no es un GeoJSON de polígonos (FeatureCollection o Feature).');
    const salida = [];
    feats.forEach((f, n) => {
      const g = f && f.geometry, p = (f && f.properties) || {};
      if (!g) return;
      const partes = partesDe(g);
      if (!partes.length) return;
      let id = idEntero(p.id ?? f.id);
      if (!id || salida.some((a) => a.id === id)) id = siguienteId(salida);
      salida.push({ id, nombre: String(p.nombre || p.name || `Área ${n + 1}`), tarifa: Math.max(0, Math.round(Number(p.tarifa ?? TARIFA_BASE)) || 0), activa: p.activa !== false, partes });
    });
    if (!salida.length) throw new Error('No se encontró ningún área válida en el archivo.');
    return salida;
  }
  function territorioGeoJSON() {
    return { type: 'FeatureCollection', name: 'localidades_loentrego', features: territorio.map((t) => ({ type: 'Feature', id: t.id, properties: { id: t.id, nombre: t.nombre, municipio: t.municipio, tipo: t.tipo, aproximado: t.aproximado, fuente: t.fuente }, geometry: geometria(t) })) };
  }
  function partesDe(g) {
    const polis = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polis.flatMap((p) => p.map((ring) => { const r = ring.map((c) => [r6(+c[0]), r6(+c[1])]); if (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]) r.pop(); return r; })).filter((r) => r.length >= 3);
  }
  function deGeoJSON(gj) {
    const avisos = [];
    let feats;
    if (gj && gj.type === 'FeatureCollection') feats = gj.features || [];
    else if (gj && gj.type === 'Feature') feats = [gj];
    else if (gj && (gj.type === 'Polygon' || gj.type === 'MultiPolygon')) feats = [{ type: 'Feature', properties: {}, geometry: gj }];
    else throw new Error('El archivo no es un GeoJSON de polígonos (FeatureCollection, Feature o Polygon).');
    const valido = (c) => Array.isArray(c) && c.length >= 2 && isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
    const usados = new Set(), salida = [];
    feats.forEach((f, n) => {
      const g = f && f.geometry, p = (f && f.properties) || {};
      if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) { avisos.push(`Elemento ${n + 1}: no es un polígono, se omitió.`); return; }
      const polis = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      const partes = [];
      (polis || []).forEach((poli) => {
        if (!Array.isArray(poli) || !poli.length) return;
        poli.forEach((anillo) => {
          const ring = (anillo || []).filter(valido).map((c) => [r6(+c[0]), r6(+c[1])]);
          if (ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring.pop();
          if (ring.length >= 3) partes.push(ring);
        });
      });
      if (!partes.length) { avisos.push(`Elemento ${n + 1}: sin coordenadas válidas, se omitió.`); return; }
      const [x, y] = partes[0][0];
      if (Math.abs(x) < 20 && Math.abs(y) > 60) { partes.forEach((r) => r.forEach((c) => c.reverse())); avisos.push(`"${p.nombre || n + 1}": venía como [lat, lon]; se invirtió a [lon, lat].`); }
      let id = idEntero(p.id ?? f.id);
      if (!id || usados.has(id)) id = Math.max(0, ...usados, ...salida.map((z) => z.id)) + 1;
      usados.add(id);
      salida.push({
        id, nombre: String(p.nombre || p.name || `Zona ${n + 1}`),
        municipio: idArea(p.area_id ?? p.area ?? p.municipio),
        repartidores: p.repartidor_id ? [String(p.repartidor_id)] : Array.isArray(p.repartidores) ? p.repartidores.map(String).slice(0, 1) : [],
        activa: p.activa !== false, prioridad: Number(p.prioridad) || 0, partes,
      });
    });
    if (!salida.length) throw new Error('No se encontró ninguna zona válida en el archivo.');
    return { zonas: salida, avisos };
  }
  function descargar(nombre, texto, tipoMime) {
    const url = URL.createObjectURL(new Blob([texto], { type: tipoMime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const sqlTexto = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  function aSQL() {
    const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });   // fecha de Bogotá, no la de UTC
    const filas = aGeoJSON().features.map((f) => {
      const p = f.properties;
      return `INSERT INTO zonas (id, nombre, area_id, repartidor_id, activa, contorno)
VALUES (${Number(p.id)}, ${sqlTexto(p.nombre)}, ${Number(p.area_id)}, ${p.repartidor_id ? sqlTexto(p.repartidor_id) : 'NULL'}, ${p.activa},
  ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${sqlTexto(JSON.stringify(f.geometry))}), 4326))))
ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, area_id = EXCLUDED.area_id, repartidor_id = EXCLUDED.repartidor_id,
  activa = EXCLUDED.activa, contorno = EXCLUDED.contorno;`;
    });
    return `-- LoEntrego · Zonas para PostGIS (generado desde el panel admin, ${fecha})
-- Carga en la tabla "zonas" de la base (tecnico_loentrego/db/esquema.sql).
-- Coordenadas WGS84 (EPSG:4326). repartidor_id debe ser el id (uuid) del repartidor en la base.
-- Ver docs/zonas-geojson-postgis.md

BEGIN;
SET LOCAL app.interno = 'si';   -- carga del equipo técnico: puede traer zonas o áreas inactivas
${filas.join('\n\n')}
SELECT setval(pg_get_serial_sequence('zonas', 'id'), (SELECT max(id) FROM zonas));   -- las zonas nuevas siguen desde aquí
COMMIT;

-- Ejemplo:  SELECT * FROM zona_para_punto(4.6486, -74.0628);
`;
  }

  function aSQLAreas() {
    const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });   // fecha de Bogotá, no la de UTC
    const filas = areasGeoJSON().features.map((f) => {
      const p = f.properties;
      return `INSERT INTO areas (id, nombre, tarifa, activa, contorno)
VALUES (${Number(p.id)}, ${sqlTexto(p.nombre)}, ${p.tarifa}, ${p.activa},
  ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${sqlTexto(JSON.stringify(f.geometry))}), 4326))))
ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, tarifa = EXCLUDED.tarifa,
  activa = EXCLUDED.activa, contorno = EXCLUDED.contorno;`;
    });
    return `-- LoEntrego · Áreas de cobertura para PostGIS (generado desde el panel de sistema, ${fecha})
-- Carga en la tabla "areas" (tecnico_loentrego/db/esquema.sql). Cárgalas ANTES que las zonas:
-- zonas.area_id apunta a areas.id. Coordenadas WGS84 (EPSG:4326).

BEGIN;
SET LOCAL app.interno = 'si';   -- carga del equipo técnico: puede traer zonas o áreas inactivas
${filas.join('\n\n')}
SELECT setval(pg_get_serial_sequence('areas', 'id'), (SELECT max(id) FROM areas));
COMMIT;
`;
  }

  // ---------- Validación ----------
  const LAT = [4.465, 4.808], LON = [-74.288, -74.016];
  function validar() {
    const res = { solapes: new Map(), huecos: 0, muestras: 0, cruzadas: [] };
    zonas.forEach((z) => z.partes.forEach((r) => { if (autoCruce(r)) res.cruzadas.push(z.nombre); }));
    const N = 140, TOL = 2e-5;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const lon = LON[0] + (LON[1] - LON[0]) * i / N, lat = LAT[0] + (LAT[1] - LAT[0]) * j / N;
      if (!areas.some((a) => a.activa !== false && dentroZona(lon, lat, a))) continue;
      res.muestras++;
      const en = zonas.filter((z) => dentroZona(lon, lat, z) && distBorde(lon, lat, z) > TOL);
      if (!en.length && !zonas.some((z) => dentroZona(lon, lat, z) || distBorde(lon, lat, z) <= TOL)) res.huecos++;
      for (let a = 0; a < en.length; a++) for (let b = a + 1; b < en.length; b++) {
        const k = [en[a].nombre, en[b].nombre].sort().join(' y ');
        res.solapes.set(k, (res.solapes.get(k) || 0) + 1);
      }
    }
    return res;
  }

  // ---------- Autoasignación y localidad de un punto ----------
  const zonaViva = (z) => z.activa !== false && (areaDe(z.municipio) || {}).activa !== false;
  function asignar(lat, lon) {
    const vivas = zonas.filter(zonaViva);
    const dentro = vivas.filter((z) => dentroZona(lon, lat, z)).sort((a, b) => (b.prioridad || 0) - (a.prioridad || 0));
    const loc = territorio.find((t) => dentroZona(lon, lat, t)) || null;
    if (dentro.length) return { zona: dentro[0], dentro: true, otras: dentro.slice(1), localidad: loc };
    if (!vivas.length) return { zona: null, dentro: false, localidad: loc };
    const cerca = vivas.map((z) => [z, distBorde(lon, lat, z)]).sort((a, b) => a[1] - b[1])[0];
    return { zona: cerca[0], dentro: false, km: cerca[1] * 111.32, localidad: loc };
  }

  // ---------- Estadísticas ----------
  let periodo = 'hoy';
  const PERIODOS = { hoy: [1, 'hoy'], semana: [6, 'en 1 semana'], mes: [26, 'en 1 mes'], semestre: [156, 'en 1 semestre'], anio: [312, 'en 1 año'], historico: [720, 'en total'] };
  const factor = () => PERIODOS[periodo][0];
  const textoPeriodo = () => PERIODOS[periodo][1];
  function statsLocalidad(t) {
    if (despacho()) {
      const c = CONTEOS.get(t.id) || { total: 0, abiertos: 0, sin_asignar: 0 };
      const nivel = NIVELES.find((n) => c.total / factor() >= n.min) || NIVELES[NIVELES.length - 1];
      return { pedidos: c.total, abiertos: c.abiertos, sinAsignar: c.sin_asignar, tiempo: null, nivel, entregados: 0, novedades: 0, enCurso: 0, cubre: [], km2: areaKm2(t) };
    }
    const [p, tiempo] = DEMANDA[t.id] || [0, 0];
    const pedidos = Math.round(p * factor());
    const nivel = NIVELES.find((n) => p >= n.min);
    const entregados = Math.round(pedidos * 0.71), novedades = Math.round(pedidos * 0.05);
    const cubre = zonas.filter((z) => muestraCruza(z, t));
    return { pedidos, tiempo, nivel, entregados, novedades, enCurso: Math.max(0, pedidos - entregados - novedades), cubre, km2: areaKm2(t) };
  }
  // ¿la zona de reparto toca la localidad? (muestreo de los vértices y centros)
  const cacheCruce = new Map();
  function muestraCruza(z, t) {
    const clave = z.id + '|' + t.id + '|' + z.partes.map((r) => r.length + ':' + r[0]).join('/');
    if (cacheCruce.has(clave)) return cacheCruce.get(clave);
    const [cx, cy] = puntoEtiqueta(t);
    let si = dentroZona(cx, cy, z) || z.partes.some((r) => r.some(([lo, la]) => dentroZona(lo, la, t))) || t.partes.some((r) => r.some(([lo, la], i) => i % 3 === 0 && dentroZona(lo, la, z)));
    cacheCruce.set(clave, si);
    return si;
  }
  // pedidos de una zona de reparto: los puntos de demanda que caen dentro
  function statsReparto(z) {
    const dentro = puntos.filter(([lo, la]) => dentroZona(lo, la, z)).length;
    const pedidosDia = Math.round(dentro / 3);
    const r = z.repartidores.length;
    return { pedidos: Math.round(pedidosDia * factor()), repartidores: r, km2: areaKm2(z) };
  }

  // ---------- Calles ----------
  let calles = null;
  // A = avenidas, C = calles, R = residenciales (solo en el archivo detallado del admin). "#escala N" cambia la precisión.
  function leerCalles(texto) {
    const av = [], ca = [], re = [];
    let escala = 5000;
    for (const ln of texto.split('\n')) {
      if (ln.startsWith('#escala ')) { escala = Number(ln.slice(8)) || 5000; continue; }
      const t = ln[0];
      if (t !== 'A' && t !== 'C' && t !== 'R') continue;
      const pts = [];
      let i = 1, la = 0, lo = 0;
      while (i < ln.length) {
        for (let k = 0; k < 2; k++) {
          let r = 0, sh = 0, b;
          do { b = ln.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
          const v = r & 1 ? ~(r >> 1) : r >> 1;
          if (k) lo += v; else la += v;
        }
        pts.push([lo / escala, la / escala]);
      }
      if (t === 'R') {   // con su recuadro, para dibujar solo las que se ven
        let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
        for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        pts.caja = [x0, y0, x1, y1];
        re.push(pts);
      } else (t === 'A' ? av : ca).push(pts);
    }
    return { av, ca, re };
  }

  // ---------- Vista ----------
  let canvas, ctx, W = 0, H = 0, DPR = 1, esc0 = 1, bx = 0, by = 0, zoom = 1, panX = 0, panY = 0;
  const aPx = (lon, lat) => [(bx + (lon - LON[0]) * KX * esc0) * zoom + panX, (by + (LAT[1] - lat) * esc0) * zoom + panY];
  const aGeo = (x, y) => { const sx = (x - panX) / zoom, sy = (y - panY) / zoom; return [LON[0] + (sx - bx) / (KX * esc0), LAT[1] - (sy - by) / esc0]; };
  const capas = { calor: true, calles: true, localidades: true };
  // Subdivisión que se dibuja: localidades (Bogotá) o UPZ (Bogotá). En Soacha y Funza no hay UPZ:
  // en las dos se muestran sus comunas y sectores. Los archivos se piden una sola vez.
  let division = 'localidades';
  const ARCHIVO_DIVISION = { localidades: '../Scripts/territorio.json?v=1', upz: '../Scripts/upz.json?v=1' };
  const cacheDivision = {};
  function cargarDivision(d) {
    const listo = cacheDivision[d] || (cacheDivision[d] = fetch(ARCHIVO_DIVISION[d]).then((r) => (r.ok ? r.json() : Promise.reject())));
    return listo.then((gj) => {
      division = d;
      territorio = gj.features.map((f) => ({ ...f.properties, partes: partesDe(f.geometry) })).filter((t) => t.partes.length);
      if (tipo === 'localidades') { tipo = 'reparto'; elegida = null; }
      generar(); pintarCalor(); cacheCruce.clear(); pintarPaneles(); marcarCapas(); arrancar();
      dsp.clave = ''; cargarConteos();
    }).catch(() => { delete cacheDivision[d]; aviso(d === 'upz' ? 'No se pudieron cargar las UPZ.' : 'No se pudieron cargar las localidades.', 'error'); });
  }
  const marcarCapas = () => {
    $$('[data-capa]').forEach((b) => {
      const on = b.dataset.capa === 'calor' ? capas.calor : capas.localidades && division === b.dataset.capa;
      b.setAttribute('aria-pressed', String(on));
    });
    // Resumen en el botón "Capas": qué división y si hay calor
    const res = document.getElementById('mz-capas-res');
    if (res) res.textContent = [capas.localidades ? (division === 'upz' ? 'UPZ' : 'Localidades') : 'Sin división', capas.calor ? 'Calor' : null].filter(Boolean).join(' · ');
  };
  // Pestañas del panel: "Por zona" o "Pasar pedidos"
  const tabActual = () => (tipo === 'areas' ? 'areas' : (typeof pasar !== 'undefined' && pasar.activo) ? 'pasar' : 'zonas');
  const marcarTabs = () => { const t = tabActual(); $$('[data-mz-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mzTab === t))); const v = $('#view-mapa'); if (v) v.dataset.tab = t; };
  let modo = 'ver';
  let elegida = null;        // índice en la lista del tipo activo
  // ---------- Despacho del día (panel admin con servidor) ----------
  //  Recogida: pedidos por recoger, agrupados donde está el comercio. Entrega: pedidos abiertos, donde está el destino.
  //  El calor pinta cada localidad o UPZ según sus pedidos; al elegir una se reparten sus pedidos entre repartidores.
  const despacho = () => API && !esSistema;
  let modoOp = 'recogida',   // Recogida: se reparte. Entrega: el mismo mapa solo para ver (cada repartidor escanea en bodega lo que lleva)
  nombres = true, verPines = true, CONTEOS = new Map();
  let dsp = { clave: '', pedidos: [], cargando: false, forma: 'iguales', elegidos: new Set(), cambios: new Map() };
  const capaApi = () => (division === 'upz' ? 'upz' : 'localidad');
  const PERIODO_API = { hoy: 'dia', semana: 'semana', mes: 'mes', semestre: 'semestre', anio: 'ano', historico: 'historico' };
  async function cargarConteos() {
    if (!despacho()) return;
    try {
      const d = await LESesion.pedir('GET', `/api/admin/despacho?modo=${modoOp}&capa=${capaApi()}&periodo=${PERIODO_API[periodo] || 'dia'}`);
      CONTEOS = new Map(d.conteos.map((c) => [c.territorio_id, c]));
    } catch (e) { aviso(`No se pudieron cargar los pedidos: ${e.message}`, 'error'); }
    if (tipo === 'areas') return;   // editando áreas: no se toca el panel
    pintarPaneles(); arrancar();
  }
  // Los más rápidos primero (minutos promedio por entrega; sin historial, al final)
  const porVelocidad = (ids) => [...ids].sort((a, b) => (riders().find((x) => x.id === a)?.minutos ?? 1e9) - (riders().find((x) => x.id === b)?.minutos ?? 1e9));
  // Partes iguales: a cada uno lo mismo; lo que sobra, uno por uno a los más rápidos. Los pedidos van en orden
  // de dirección, así a cada repartidor le tocan direcciones seguidas.
  function partesIguales(pedidos, ids) {
    const orden = porVelocidad(ids), n = pedidos.length, k = orden.length;
    const cuantos = orden.map((_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
    const plan = []; let j = 0;
    orden.forEach((id, i) => { for (let c = 0; c < cuantos[i]; c++) plan.push({ pedido_id: pedidos[j++].id, repartidor_id: id }); });
    return { plan, cuantos: new Map(orden.map((id, i) => [id, cuantos[i]])) };
  }
  const colRep = () => (modoOp === 'recogida' ? 'repartidor_recoge_id' : 'repartidor_entrega_id');
  // ---------- Pasar pedidos de un repartidor a otro (antes "Intercambio") ----------
  // jornada (fecha) de un momento: de 2:00 a. m. a 2:00 a. m., hora de Bogotá
  const guiaB = (g) => (/^\d{10}$/.test(String(g)) ? `${String(g).slice(0, 3)} ${String(g).slice(3, 6)} ${String(g).slice(6)}` : String(g || ''));
  const jornadaDe = (t) => new Date(new Date(t).getTime() - 7200000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  let pasar = { activo: false, de: '', a: '', sel: new Set(), todos: [], cargando: false, forma: 'rep', fecha: jornadaDe(Date.now()), guia: '', uno: null, unoA: '', buscando: false };
  async function cargarPasar() {
    pasar.cargando = true; pintarDetalle();
    try { pasar.todos = (await LESesion.pedir('GET', '/api/admin/pedidos')).pedidos; }
    catch (e) { aviso(e.message, 'error'); pasar.todos = []; }
    pasar.cargando = false; pintarDetalle();
  }
  // Los pedidos abiertos que ese repartidor tiene para recoger o para entregar
  const pedidosDe = (id) => pasar.todos.filter((p) => p[colRep()] === id
    && (modoOp === 'recogida' ? p.estado === 'por_recoger' : ['por_recoger', 'recogido', 'en_bodega'].includes(p.estado))
    && (!pasar.fecha || jornadaDe(p.creado) === pasar.fecha));
  let encima = null;
  let suelto = false;      // editar un área sin arrastrar los bordes de las vecinas
  let redibujar = null;    // índice del área a la que se le está dibujando un borde nuevo
  let dibujo = [], prueba = null, cursor = null, callesSucias = true, arrastre = null, paneo = null, repNuevo = null;
  const capaCalles = document.createElement('canvas');
  const capaCalor = document.createElement('canvas');
  let puntos = [];
  const listaDe = (t) => (t === 'localidades' ? territorio : t === 'areas' ? areas : zonas);
  const lista = () => listaDe(tipo);
  const editables = () => (tipo === 'areas' ? areas : zonas);   // lo que se edita con el ratón
  const editando = () => (tipo === 'reparto' || tipo === 'areas') && modo === 'editar' && elegida !== null && !!editables()[elegida];

  function medir() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // encuadre en el espacio libre que dejan los menús flotantes
    const ancho = W > 900;
    const panel = document.querySelector('.mz-panel');
    const pl = ancho ? 24 : 12, pr = ancho ? (panel ? panel.offsetWidth : 360) + 40 : 12;
    const pt = ancho ? 150 : (W < 640 ? 200 : 250), pb = ancho ? 60 : Math.round(H * 0.32);
    const spanX = (LON[1] - LON[0]) * KX, spanY = LAT[1] - LAT[0];
    esc0 = Math.min((W - pl - pr) / spanX, (H - pt - pb) / spanY);
    bx = pl + (W - pl - pr - spanX * esc0) / 2;
    by = pt + (H - pt - pb - spanY * esc0) / 2;
    callesSucias = true;
    pintarCalor();
  }

  // Pedidos de ejemplo: puntos dentro de cada localidad según su demanda
  function generar() {
    semilla = 11; puntos = [];
    const focos = [[-74.054, 4.668], [-74.042, 4.700], [-74.090, 4.755], [-74.150, 4.628], [-74.063, 4.651], [-74.220, 4.587]];
    territorio.forEach((t) => {
      const [cx, cy] = puntoEtiqueta(t);
      const n = (DEMANDA[t.id] || [0])[0] * 3;
      for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) {
        const f = rnd() < 0.3 ? focos[Math.floor(rnd() * focos.length)] : [cx, cy];
        const lon = f[0] + gauss() * 0.012, lat = f[1] + gauss() * 0.012;
        if (!dentroZona(lon, lat, t)) continue;
        puntos.push([lon, lat]); k++;
      }
    });
  }

  function pintarCalles() {
    capaCalles.width = canvas.width; capaCalles.height = canvas.height;
    const c = capaCalles.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    callesSucias = false;
    if (!capas.calles || !calles) return;
    const trazo = (l) => { c.beginPath(); for (const pts of l) pts.forEach(([lo, la], i) => { const [x, y] = aPx(lo, la); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); };
    c.lineJoin = 'round';
    // Residenciales: solo al acercar (si no, se ve un manchón y el mapa se pone lento) y solo las que están a la vista
    if (calles.re && calles.re.length && zoom >= 1.4) {
      const [lo0, la1] = aGeo(0, 0), [lo1, la0] = aGeo(W, H);
      const vistas = calles.re.filter((q) => q.caja[2] >= lo0 && q.caja[0] <= lo1 && q.caja[3] >= la0 && q.caja[1] <= la1);
      c.globalAlpha = Math.min(1, (zoom - 1.4) / 0.8 + 0.35); c.strokeStyle = T().calle; c.lineWidth = 0.4; trazo(vistas); c.globalAlpha = 1;
    }
    c.strokeStyle = T().calle; c.lineWidth = 0.6; trazo(calles.ca);
    c.strokeStyle = T().avenida; c.lineWidth = 1.1; trazo(calles.av);
  }

  function pintarCalor() {
    if (!canvas || !W) return;
    capaCalor.width = canvas.width; capaCalor.height = canvas.height;
    const c = capaCalor.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!capas.calor || !puntos.length) return;
    const proj = (lon, lat) => [bx + (lon - LON[0]) * KX * esc0, by + (LAT[1] - lat) * esc0];
    const rad = Math.max(14, esc0 * 0.012);
    const sello = document.createElement('canvas');
    sello.width = sello.height = Math.ceil(rad * 2 * DPR);
    const s = sello.getContext('2d'), g = s.createRadialGradient(sello.width / 2, sello.width / 2, 0, sello.width / 2, sello.width / 2, sello.width / 2);
    g.addColorStop(0, 'rgba(0,0,0,.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    s.fillStyle = g; s.fillRect(0, 0, sello.width, sello.width);
    for (const [lon, lat] of puntos) { const [x, y] = proj(lon, lat); c.drawImage(sello, x - rad, y - rad, rad * 2, rad * 2); }
    const img = c.getImageData(0, 0, capaCalor.width, capaCalor.height), d = img.data;
    // cielo -> ámbar -> coral: más color y se lee como "más caliente"
    const paleta = [[0, [143, 211, 255, 0]], [0.25, [143, 211, 255, 80]], [0.5, [255, 181, 71, 140]], [0.78, [255, 107, 131, 185]], [1, [255, 220, 230, 225]]];
    for (let i = 3; i < d.length; i += 4) {
      if (!d[i]) continue;
      const v = Math.min(1, (d[i] / 255) * 1.1);
      let j = 1; while (j < paleta.length - 1 && v > paleta[j][0]) j++;
      const [t0, c0] = paleta[j - 1], [t1, c1] = paleta[j], u = (v - t0) / (t1 - t0 || 1);
      for (let k = 0; k < 4; k++) d[i - 3 + k] = c0[k] + (c1[k] - c0[k]) * u;
    }
    c.putImageData(img, 0, 0);
  }

  function trazar(z) {
    ctx.beginPath();
    for (const ring of z.partes) { ring.forEach(([lo, la], i) => { const [x, y] = aPx(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); }
  }
  function imanVertice(x, y, excluir) {
    let mejor = null, d = 10;
    editables().forEach((z, zi) => z.partes.forEach((ring, pi) => ring.forEach((v, vi) => {
      if (excluir && ((excluir.zi === zi && excluir.pi === pi && excluir.vi === vi) || v === excluir.v || (excluir.gemelos || []).includes(v))) return;
      const [px, py] = aPx(v[0], v[1]), dd = Math.hypot(px - x, py - y);
      if (dd < d) { d = dd; mejor = v; }
    })));
    return mejor;
  }
  // Proyección de un punto (px) sobre un segmento (px)
  function proyectar(x, y, pa, pb) {
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L = dx * dx + dy * dy || 1;
    const t = ((x - pa[0]) * dx + (y - pa[1]) * dy) / L, qx = pa[0] + t * dx, qy = pa[1] + t * dy;
    return { t, x: qx, y: qy, d: Math.hypot(x - qx, y - qy) };
  }
  // Imán a bordes: si no hay una esquina cerca, el punto se pega sobre el borde de otra zona
  function imanBorde(x, y, excluir, tol = 10) {
    let mejor = null, d = tol;
    editables().forEach((z) => z.partes.forEach((ring) => ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (excluir && [a, b].some((v) => v === excluir.v || (excluir.gemelos || []).includes(v))) return;
      const q = proyectar(x, y, aPx(a[0], a[1]), aPx(b[0], b[1]));
      if (q.t > 0 && q.t < 1 && q.d < d) { d = q.d; mejor = aGeo(q.x, q.y).map(r6); }
    })));
    return mejor;
  }
  // Une la zona con sus vecinas cuando quedan casi pegadas, para que no quede una franja sin repartidor.
  // Las esquinas cercanas se pegan al borde de la vecina y las esquinas de la vecina se copian al borde
  // de esta zona: así comparten el mismo borde exacto. Tolerancia: unos 32 px en pantalla (entre 40 y 400 m).
  function pegarVecinas(z) {
    const otras = (areas.includes(z) ? areas : zonas).filter((o) => o !== z);
    if (!otras.length || !z.partes.length) return false;
    const [lo0, la0] = z.partes[0][0];
    const p1 = aPx(lo0, la0), p2 = aPx(lo0, la0 + 0.001);
    const pxPorM = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 111.32;
    const tol = Math.min(400, Math.max(40, 32 / pxPorM)) * pxPorM;
    const respaldo = JSON.stringify(z.partes);
    let cambio = false;
    // a) esquinas de esta zona -> esquina o borde de la vecina más cercana
    z.partes.forEach((ring) => ring.forEach((v) => {
      const [x, y] = aPx(v[0], v[1]);
      let dv = tol, vert = null, de = tol, borde = null;
      otras.forEach((o) => o.partes.forEach((r) => r.forEach((w, i) => {
        const [wx, wy] = aPx(w[0], w[1]), dd = Math.hypot(wx - x, wy - y);
        if (dd < dv) { dv = dd; vert = w; }
        const b = r[(i + 1) % r.length], q = proyectar(x, y, [wx, wy], aPx(b[0], b[1]));
        if (q.t > 0.001 && q.t < 0.999 && q.d < de) { de = q.d; borde = { r, i, q }; }
      })));
      if (vert && dv <= de + 6) {
        if (!mismo(v, vert)) { v[0] = vert[0]; v[1] = vert[1]; cambio = true; }
      } else if (borde && borde.q.d > 0.01) {
        const pt = aGeo(borde.q.x, borde.q.y).map(r6);
        borde.r.splice(borde.i + 1, 0, [pt[0], pt[1]]);   // la vecina también tiene ese punto: borde compartido
        v[0] = pt[0]; v[1] = pt[1]; cambio = true;
      }
    }));
    // b) esquinas de las vecinas que quedan cerca de un borde de esta zona -> se agregan a ese borde
    z.partes.forEach((ring) => {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], pa = aPx(a[0], a[1]), pb = aPx(b[0], b[1]);
        const cand = [];
        otras.forEach((o) => o.partes.forEach((r) => r.forEach((w) => {
          if (mismo(w, a) || mismo(w, b) || cand.some((c) => mismo(c.w, w))) return;
          const [wx, wy] = aPx(w[0], w[1]), q = proyectar(wx, wy, pa, pb);
          if (q.t > 0.001 && q.t < 0.999 && q.d < tol) cand.push({ w, t: q.t });
        })));
        if (cand.length) { cand.sort((m, n) => m.t - n.t); ring.splice(i + 1, 0, ...cand.map((c) => [c.w[0], c.w[1]])); i += cand.length; cambio = true; }
      }
    });
    // limpieza: sin puntos repetidos; si el contorno quedó cruzado, se deja como estaba
    z.partes = z.partes.map((ring) => ring.filter((v, i) => !mismo(v, ring[(i + 1) % ring.length])));
    if (z.partes.some((ring) => ring.length < 3 || autoCruce(ring))) { z.partes = JSON.parse(respaldo); return false; }
    return cambio;
  }
  function etiqueta(texto, x, y, fondo, color, punto) {
    const w = ctx.measureText(texto).width + (punto ? 26 : 16);
    ctx.fillStyle = fondo;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 11, w, 22, 11); else ctx.rect(x - w / 2, y - 11, w, 22); ctx.fill();
    if (punto) { ctx.fillStyle = punto; ctx.beginPath(); ctx.arc(x - w / 2 + 11, y, 4, 0, 7); ctx.fill(); }
    ctx.fillStyle = color; ctx.fillText(texto, x + (punto ? 5 : 0), y + 0.5);
    return w;
  }
  // Pin de no entregados: fucsia (color único), con el número; la punta marca el lugar. Va encima de todo.
  function pinNoEntregado(n, x, y) {
    ctx.save();
    ctx.font = `800 11px ${FUENTE_UI}`;
    const t = String(n), r = Math.max(12, ctx.measureText(t).width / 2 + 7), cy = y - r - 9;
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#E6007E';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - r * 0.62, cy + r * 0.72);
    ctx.arc(x, cy, r, Math.PI * 0.78, Math.PI * 0.22);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, cy + 0.5);
    ctx.restore();
  }

  function cuadro() {
    if (!W) return;
    if (callesSucias) pintarCalles();
    ctx.clearRect(0, 0, W, H);
    // todo se recorta a la zona de cobertura: fuera de ella no entregamos y no se dibuja nada
    const cob = new Path2D();
    areas.forEach((a) => a.partes.forEach((ring) => { ring.forEach(([lo, la], i) => { const [x, y] = aPx(lo, la); i ? cob.lineTo(x, y) : cob.moveTo(x, y); }); cob.closePath(); }));
    ctx.save(); ctx.clip(cob, 'evenodd');
    ctx.drawImage(capaCalles, 0, 0, W, H);
    const fs = Math.max(10.5, Math.min(12.5, W / 72));
    ctx.font = `600 ${fs}px ${FUENTE_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    if (capas.localidades) {
      territorio.forEach((t, i) => {
        trazar(t);
        if (despacho() && capas.calor && tipo !== 'areas') {   // calor por territorio: más intenso donde hay más pedidos
          const c = CONTEOS.get(t.id), max = Math.max(1, ...[...CONTEOS.values()].map((x) => x.total));
          const k = c ? c.total / max : 0;
          ctx.fillStyle = k ? colorCalor(k) : 'rgba(127,120,180,.06)'; ctx.fill('evenodd');
        } else if (t.tipo !== 'rural') { ctx.fillStyle = colorLocalidad(i, zonas.length ? T().alfaLoc * 0.6 : T().alfaLoc); ctx.fill('evenodd'); }
        ctx.strokeStyle = T().borde; ctx.lineWidth = 0.7; ctx.setLineDash(t.aproximado ? [1.5, 4] : [3, 4]); ctx.stroke(); ctx.setLineDash([]);
      });
    }
    if (capas.calor && !despacho()) { ctx.globalAlpha = zonas.length ? 0.6 : 1; ctx.drawImage(capaCalor, panX, panY, W * zoom, H * zoom); ctx.globalAlpha = 1; }
    zonas.forEach((z) => {
      trazar(z);
      if (z.activa === false) {   // inactiva: no recibe pedidos
        ctx.fillStyle = 'rgba(255,107,131,.08)'; ctx.fill('evenodd');
        ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(255,107,131,.8)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
        return;
      }
      const col = z.repartidores.length ? riderColor(z.repartidores[0]) : 'rgb(236,233,248)';
      ctx.fillStyle = `rgba(${col.startsWith('#') ? hex2rgb(col) : '236,233,248'},.24)`; ctx.fill('evenodd');
      ctx.setLineDash([5, 4]); ctx.strokeStyle = col.startsWith('#') ? `rgba(${hex2rgb(col)},.7)` : 'rgba(236,233,248,.45)'; ctx.lineWidth = 0.9; ctx.stroke(); ctx.setLineDash([]);
    });
    ctx.restore();
    // borde suave de la cobertura
    ctx.setLineDash([4, 5]); ctx.strokeStyle = T().cob; ctx.lineWidth = 0.9; ctx.stroke(cob); ctx.setLineDash([]);
    // áreas: inactivas en coral; al editar áreas se ven todas con su nombre y tarifa
    areas.forEach((a) => {
      if (tipo !== 'areas' && a.activa !== false) return;
      trazar(a);
      if (tipo === 'areas') { ctx.fillStyle = a.activa === false ? 'rgba(255,107,131,.10)' : 'rgba(181,219,46,.07)'; ctx.fill('evenodd'); }
      ctx.setLineDash(a.activa === false ? [6, 4] : []); ctx.strokeStyle = a.activa === false ? 'rgba(255,107,131,.85)' : 'rgba(181,219,46,.8)'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.setLineDash([]);
    });
    const L = lista();
    if (encima && !(encima.t === tipo && encima.i === elegida) && modo !== 'dibujar') { const o = listaDe(encima.t)[encima.i]; if (o) { trazar(o); ctx.strokeStyle = T().resalte; ctx.lineWidth = 2; ctx.stroke(); } }
    if (elegida !== null && L[elegida]) {
      trazar(L[elegida]);
      ctx.fillStyle = T().relleno; ctx.fill('evenodd');
      ctx.strokeStyle = T().resalte; ctx.lineWidth = 2.6; ctx.stroke();
    }
    // nombres
    if (capas.localidades && (nombres || verPines) && tipo !== 'areas') {   // al editar áreas mandan sus etiquetas
      ctx.font = `600 ${fs}px ${FUENTE_UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var pines = [];
      territorio.forEach((z, i) => {
        const sel = tipo === 'localidades' && i === elegida;
        if (z.tipo === 'rural' && !sel) return;
        // la etiqueta va en la parte de la localidad que está dentro de la cobertura
        let pe = puntoEtiqueta(z);
        if (!enCobertura(pe)) {
          const ring = parteMayor(z), pts = [];
          const ys = ring.map((q) => q[1]), xs = ring.map((q) => q[0]);
          for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) { const q = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 14, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 14]; if (dentroZona(q[0], q[1], z) && enCobertura(q)) pts.push(q); }
          if (!pts.length) return;
          pe = [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
          if (!enCobertura(pe) || !dentroZona(pe[0], pe[1], z)) pe = pts[Math.floor(pts.length / 2)];
        }
        const [x, y] = aPx(...pe);
        if (x < -80 || y < -20 || x > W + 80 || y > H + 20) return;
        const corto = z.nombre.replace(/^(Funza|Soacha) · /, '').replace(/^Comuna (\d) · /, 'C$1 · ').split(' · ')[0];
        const cc = despacho() ? (CONTEOS.get(z.id) || {}) : {};
        const n = cc.total || 0, re = modoOp === 'entrega' ? (cc.reintentos || 0) : 0;
        const chico = !sel && (zoom < 1.6 && areaKm2(z) < 6 || W < 640 && zoom < 2.2);   // nombres chicos (o en pantallas chicas) solo al acercar
        // no entregados: pin fucsia encima del mapa (no cambia el color del polígono), se pinta al final
        if (re && verPines) pines.push([re, x, chico || !nombres ? y : y - 14]);
        if (chico || !nombres) return;
        etiqueta(n ? `${corto} · ${n}` : corto, x, y, T().etiFondo, T().etiTexto);
      });
      pines.forEach(([n, x, y]) => pinNoEntregado(n, x, y));
    }
    if (tipo === 'areas') {
      ctx.font = `700 ${fs}px ${FUENTE_UI}`;
      areas.forEach((a) => { const [x, y] = aPx(...puntoEtiqueta(a)); etiqueta(`${a.nombre} · ${pesos(a.tarifa)}${a.activa === false ? ' · inactiva' : ''}`, x, y, T().etiFondo, T().etiTexto, a.activa === false ? '#FF6B83' : '#B5DB2E'); });
    }
    // edición
    if (editando()) {
      editables()[elegida].partes.forEach((ring) => ring.forEach((v, i) => {
        const w = ring[(i + 1) % ring.length], [x, y] = aPx(v[0], v[1]), [mx, my] = aPx((v[0] + w[0]) / 2, (v[1] + w[1]) / 2);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5; ctx.fillStyle = '#1B1370';
        ctx.beginPath(); ctx.arc(mx, my, 3.5, 0, 7); ctx.fill(); ctx.stroke();
        const activo = arrastre && arrastre.v === v;
        ctx.fillStyle = activo ? '#B5DB2E' : '#FFFFFF'; ctx.strokeStyle = '#1B1370'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, activo ? 7 : 5.5, 0, 7); ctx.fill(); ctx.stroke();
      }));
    }
    if (modo === 'dibujar' && dibujo.length) {
      ctx.beginPath();
      dibujo.forEach(([lo, la], i) => { const [x, y] = aPx(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      if (cursor) { const [x, y] = aPx(...cursor); ctx.lineTo(x, y); }
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
      if (dibujo.length > 2) { ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fill(); }
      dibujo.forEach(([lo, la], i) => { const [x, y] = aPx(lo, la); ctx.fillStyle = i ? '#FFFFFF' : '#B5DB2E'; ctx.beginPath(); ctx.arc(x, y, i ? 4.5 : 6, 0, 7); ctx.fill(); });
    }
    if (prueba) {
      const [x, y] = aPx(prueba.lon, prueba.lat);
      ctx.fillStyle = '#B5DB2E'; ctx.strokeStyle = '#12092E'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y - 16, 8, Math.PI * 0.75, Math.PI * 2.25); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#12092E'; ctx.beginPath(); ctx.arc(x, y - 16, 3, 0, 7); ctx.fill();
    }
  }

  // ---------- Paneles ----------
  const nivelPill = (n) => `<span class="mz-nivel" data-nivel="${n.id}">${n.label}</span>`;
  const munTexto = (m) => (m === 'bogota' ? 'Bogotá D.C.' : `${MUNICIPIOS[m] || m}, Cundinamarca`);
  const areaTexto = (id) => { const a = areaDe(id); return a ? `${esc(a.nombre)} · envío ${pesos(a.tarifa)}${a.activa === false ? ' · área inactiva' : ''}` : munTexto(id); };
  const tipoTexto = { localidad: 'Localidad', upz: 'UPZ', sector: 'Sector urbano', comuna: 'Comuna', rural: 'Zona rural' };
  const kpi = (tono, label, valor, pie, icono) => `<div class="kpi" data-tono="${tono}"><span class="kpi-label"><i class="kpi-ico">${icono}</i>${label}</span><span class="kpi-value">${valor}</span><span class="kpi-foot">${pie}</span></div>`;
  const ICO = {
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/></svg>',
    caja: '<svg viewBox="0 0 24 24"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
    moto: '<svg viewBox="0 0 24 24"><circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M8.5 17h7M15 6h2.5l2.5 8.5M11 10h5l-1.5 7"/></svg>',
    fuego: '<svg viewBox="0 0 24 24"><path d="M12 3s5 4.5 5 9.5A5 5 0 0 1 7 12.5C7 9.8 9 8 9 8s.5 3 2.5 3C11.5 7 12 3 12 3Z"/></svg>',
    mapa: '<svg viewBox="0 0 24 24"><path d="m9 4-6 2.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5Z"/><path d="M9 4v13.5M15 6.5V20"/></svg>',
  };

  function pintarResumen() {
    if (!$('#mz-kpis')) return;
    if (tipo === 'localidades') {
      const st = territorio.map(statsLocalidad);
      const total = st.reduce((s, x) => s + x.pedidos, 0);
      const iTop = st.reduce((m, x, i) => (x.pedidos > st[m].pedidos ? i : m), 0);
      const calientes = st.filter((x) => x.nivel.id === 'caliente').length;
      const sinCubrir = territorio.filter((t, i) => t.tipo !== 'rural' && !st[i].cubre.length).length;
      $('#mz-kpis').innerHTML = territorio.length ? `
        <div class="kpi kpi-hero"><span class="kpi-label">${division === 'upz' ? 'UPZ' : 'Localidad'} con más pedidos</span><span class="kpi-value mz-top">${esc(territorio[iTop].nombre.replace(/^(Funza|Soacha) · /, ''))}</span><span class="kpi-foot">${fmt(st[iTop].pedidos)} pedidos ${periodo === 'hoy' ? 'hoy' : 'en 7 días'}</span></div>
        ${kpi('cielo', `Pedidos ${periodo === 'hoy' ? 'hoy' : '7 días'}`, fmt(total), `en ${territorio.length} ${division === 'upz' ? 'UPZ' : 'localidades'} y sectores`, ICO.caja)}
        ${kpi('coral', 'Zonas calientes', calientes, 'demanda alta de pedidos', ICO.fuego)}
        ${kpi('ambar', 'Sin zona de reparto', sinCubrir, sinCubrir ? 'localidades sin repartidor' : 'todas cubiertas', ICO.pin)}` : '';
    } else {
      const st = zonas.map(statsReparto);
      const conZona = new Set(zonas.flatMap((z) => z.repartidores));
      const sinRep = zonas.filter((z) => !z.repartidores.length).length;
      const sinRepPedidos = zonas.reduce((s, z, i) => s + (z.repartidores.length ? 0 : st[i].pedidos), 0);
      const km2 = st.reduce((s, x) => s + x.km2, 0);
      $('#mz-kpis').innerHTML = `
        <div class="kpi kpi-hero"><span class="kpi-label">Zonas de reparto</span><span class="kpi-value mz-top">${zonas.length}</span><span class="kpi-foot">${fmt(Math.round(km2))} km² asignables</span></div>
        ${kpi('cielo', 'Repartidores con zona', `${conZona.size}<small> / ${riders().length}</small>`, 'asignados en el mapa', ICO.moto)}
        ${kpi('ambar', 'Zonas sin repartidor', sinRep, sinRep ? 'sin autoasignación' : 'todas asignadas', ICO.mapa)}
        ${kpi('coral', 'Pedidos sin repartidor', fmt(sinRepPedidos), sinRepPedidos ? 'caen en zonas sin asignar' : 'todos con repartidor', ICO.caja)}`;
    }
  }

  // Cuántos repartidores le tocan a cada localidad: cada zona (1 repartidor) se reparte
  // entre las localidades según la fracción de su área que cae en cada una.
  const cacheReps = new Map();
  function repartidoresEn(t) {
    if (!cacheReps.size) {
      // por cada zona: área que cae en cada localidad, normalizada para que la zona sume 1 repartidor
      const pc = window.polygonClipping, acum = new Map(territorio.map((x) => [x.id, 0]));
      if (pc) zonas.forEach((z) => {
        if (!z.repartidores.length) return;
        const partes = territorio.map((loc) => {
          try { const inter = dePC(pc.intersection(aPC(z), aPC(loc))); return inter.length ? areaKm2({ partes: inter }) : 0; } catch { return 0; }
        });
        const tot = partes.reduce((x, y) => x + y, 0);
        if (tot > 0) territorio.forEach((loc, i) => acum.set(loc.id, acum.get(loc.id) + (partes[i] / tot) * z.repartidores.length));
      });
      acum.forEach((v, k) => cacheReps.set(k, Math.round(v * 100) / 100));
      if (!cacheReps.size) cacheReps.set('_', 0);
    }
    return cacheReps.get(t.id) || 0;
  }
  const fmtReps = (n) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })} repartidor${n === 1 ? '' : 'es'}`;

  function pintarListaAreas(box) {
    $('#mz-lista-titulo').textContent = 'Áreas de cobertura';
    $('#mz-lista-sub').textContent = 'tarifa del envío';
    box.innerHTML = areas.length ? areas.map((a, i) => {
      const n = zonas.filter((z) => z.municipio === a.id).length, act = elegida === i;
      return `<li><button type="button" class="mz-fila${act ? ' activa' : ''}" data-mz-area="${i}" aria-pressed="${act}">
        <span class="mz-fila-top"><b><i class="mz-punto" style="--c:${a.activa === false ? '#FF6B83' : '#B5DB2E'}"></i>${esc(a.nombre)}</b>${a.activa === false ? '<span class="mz-nivel" data-nivel="caliente">Inactiva</span>' : ''}</span>
        <span class="mz-fila-datos"><span>${pesos(a.tarifa)}</span>${despacho() ? '' : `<span>${n} zona${n === 1 ? '' : 's'}</span>`}<span>${areaKm2(a).toFixed(0)} km²</span></span>
      </button></li>`;
    }).join('') : '<li class="mz-vacio">No hay áreas. Crea una con <b>+ Nueva área</b>.</li>';
    if (despacho()) box.insertAdjacentHTML('afterbegin', `<li class="mz-areas-acc"><button type="button" class="mz-btn-lima" data-mz-modo="dibujar">+ Nueva área</button>${modo !== 'ver' ? '<button type="button" class="btn-ghost" data-mz-modo="ver">Listo</button>' : '<button type="button" class="btn-ghost" data-mz-modo="editar">Editar límites</button>'}</li>`);
  }
  function pintarLista() {
    const box = $('#mz-lista');
    if (tipo === 'areas') { pintarListaAreas(box); return; }
    if (despacho()) { pintarListaDespacho(box); return; }
    const conZonas = riders().map((r) => ({ id: r.id, nombre: r.nombre, color: riderColor(r.id) }))
      .map((g) => ({ ...g, mias: zonas.map((z, i) => [z, i]).filter(([z]) => z.repartidores.includes(g.id)) }))
      .filter((g) => g.mias.length);
    const porDemanda = capas.calor && zonas.length;
    $('#mz-lista-titulo').textContent = porDemanda ? 'Zonas por demanda' : 'Zonas de reparto';
    $('#mz-lista-sub').textContent = porDemanda ? 'pedidos ' + textoPeriodo() : 'autoasignación';
    let html;
    if (porDemanda) {
      const st = zonas.map(statsReparto);
      const max = Math.max(1, ...st.map((x) => x.pedidos));
      html = zonas.map((_, i) => i).sort((x, y) => st[y].pedidos - st[x].pedidos).map((i) => {
        const z = zonas[i], s2 = st[i], act = tipo === 'reparto' && elegida === i;
        const nivel = NIVELES.find((n) => s2.pedidos / factor() >= n.min);
        const rid = z.repartidores[0];
        return `<li><button type="button" class="mz-fila${act ? ' activa' : ''}" data-mz-zona="${i}" aria-pressed="${act}">
          <span class="mz-fila-top"><b>${esc(z.nombre)}</b>${z.activa === false ? '<span class="mz-nivel" data-nivel="caliente">Inactiva</span>' : nivelPill(nivel)}</span>
          <span class="mz-barra"><i style="--w:${(s2.pedidos / max) * 100}%;--c:${nivel.color}"></i></span>
          <span class="mz-fila-datos"><span>${fmt(s2.pedidos)} pedidos</span><span>${s2.km2.toFixed(1)} km²</span>${rid ? `<span><i class="mz-punto" style="--c:${riderColor(rid)}"></i>${esc(riderNombre(rid).split(' ')[0])}</span>` : ''}</span>
        </button></li>`;
      }).join('');
    } else html = conZonas.length ? conZonas.map((g) => `<li class="mz-grupo"><div class="mz-grupo-cab"><span class="mz-avatar" style="--c:${g.color}">${iniciales(g.nombre)}</span><b>${esc(g.nombre)}</b><small>${g.mias.length} zona${g.mias.length === 1 ? '' : 's'}</small></div>
        <ul>${g.mias.map(([z, i]) => { const s2 = statsReparto(z); const act = tipo === 'reparto' && elegida === i; return `<li><button type="button" class="mz-fila mini${act ? ' activa' : ''}" data-mz-zona="${i}" aria-pressed="${act}"><span class="mz-fila-top"><b>${esc(z.nombre)}</b><span class="mz-fila-datos"><span>${fmt(s2.pedidos)} pedidos</span><span>${s2.km2.toFixed(1)} km²</span></span></span></button></li>`; }).join('')}</ul></li>`).join('')
      : `<li class="mz-vacio mz-vacio-zonas">Aún no hay zonas de reparto. Cuando tengas repartidores, créalas con <b>+ Nueva zona</b>.</li>`;
    if (capas.localidades && territorio.length) {
      const st = territorio.map(statsLocalidad);
      const orden = territorio.map((_, i) => i).sort((x, y) => st[y].pedidos - st[x].pedidos);
      const max = Math.max(1, ...st.map((x) => x.pedidos));
      html += `<li class="mz-sep"><b>${division === 'upz' ? 'UPZ' : 'Localidades'} por demanda</b><small>pedidos ${textoPeriodo()}</small></li>` + orden.map((i) => {
        const t = territorio[i], s2 = st[i], act = tipo === 'localidades' && elegida === i;
        return `<li><button type="button" class="mz-fila${act ? ' activa' : ''}" data-mz-loc="${i}" aria-pressed="${act}">
          <span class="mz-fila-top"><b><i class="mz-punto" style="--c:${colorLocalidad(i)}"></i>${esc(t.nombre)}</b>${t.aproximado ? '<span class="mz-aprox" title="Límite aproximado">aprox.</span>' : ''}${nivelPill(s2.nivel)}</span>
          <span class="mz-barra"><i style="--w:${(s2.pedidos / max) * 100}%;--c:${s2.nivel.color}"></i></span>
          <span class="mz-fila-datos"><span>${fmt(s2.pedidos)} pedidos</span><span>${s2.tiempo} min</span><span>${fmtReps(repartidoresEn(t))}</span></span>
        </button></li>`;
      }).join('');
    }
    box.innerHTML = html;
  }

  function pintarListaDespacho(box) {
    const nom = division === 'upz' ? 'UPZ' : 'Localidades';
    $('#mz-lista-titulo').textContent = `${nom} · ${modoOp === 'recogida' ? 'recogidas' : 'entregas'}`;
    $('#mz-lista-sub').textContent = 'pedidos ' + textoPeriodo();
    if (!capas.localidades) { box.innerHTML = '<li class="mz-vacio">Prende Localidades o UPZ para ver y repartir los pedidos.</li>'; return; }
    const st = territorio.map(statsLocalidad);
    const orden = territorio.map((_, i) => i).filter((i) => st[i].pedidos || st[i].abiertos).sort((x, y) => ((CONTEOS.get(territorio[y].id) || {}).reintentos || 0) * (modoOp === 'entrega') - ((CONTEOS.get(territorio[x].id) || {}).reintentos || 0) * (modoOp === 'entrega') || st[y].sinAsignar - st[x].sinAsignar || st[y].pedidos - st[x].pedidos);
    const max = Math.max(1, ...st.map((x) => x.pedidos));
    const sinAsignar = st.reduce((n, x) => n + x.sinAsignar, 0);
    const reTot = modoOp === 'entrega' ? territorio.reduce((n, t) => n + ((CONTEOS.get(t.id) || {}).reintentos || 0), 0) : 0;
    box.innerHTML = (reTot ? `<li class="mz-sep mz-noent"><b><i class="mz-cuadrito" aria-hidden="true"></i>${fmt(reTot)} no entregado${reTot === 1 ? '' : 's'} para volver a despachar</b><small>el pin fucsia en el mapa los ubica</small></li>` : '')
      + (modoOp === 'recogida' ? `<li class="mz-asg"><button type="button" class="mz-asg-btn" data-asg-abrir><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg><span><b>Asignar recogidas</b><small>${sinAsignar ? `${fmt(sinAsignar)} sin asignar · ` : ''}equipo, reglas y propuesta</small></span></button></li>` : '')
      + (sinAsignar ? `<li class="mz-sep"><b>${fmt(sinAsignar)} pedido${sinAsignar === 1 ? '' : 's'} sin ${modoOp === 'recogida' ? 'quién los recoja' : 'quién los entregue'}</b><small>${modoOp === 'recogida' ? 'elige una para repartir' : 'esperan que un repartidor los escanee en bodega'}</small></li>` : '')
      + (orden.length ? orden.map((i) => {
        const t = territorio[i], s2 = st[i], act = tipo === 'localidades' && elegida === i;
        return `<li><button type="button" class="mz-fila${act ? ' activa' : ''}" data-mz-loc="${i}" aria-pressed="${act}">
          <span class="mz-fila-top"><b>${esc(t.nombre)}</b>${modoOp === 'entrega' && (CONTEOS.get(t.id) || {}).reintentos ? `<span class="mz-noent-pill">${(CONTEOS.get(t.id) || {}).reintentos} no entregado${(CONTEOS.get(t.id) || {}).reintentos === 1 ? '' : 's'}</span>` : ''}${s2.sinAsignar ? `<span class="mz-nivel" data-nivel="caliente">${fmt(s2.sinAsignar)} sin asignar</span>` : (s2.abiertos ? '<span class="mz-nivel" data-nivel="tranquila">Asignados</span>' : '')}</span>
          <span class="mz-barra"><i style="--w:${(s2.pedidos / max) * 100}%;--c:${colorCalor(s2.pedidos / max)}"></i></span>
          <span class="mz-fila-datos"><span>${fmt(s2.pedidos)} pedidos ${textoPeriodo()}</span><span>${fmt(s2.abiertos)} abiertos</span></span>
        </button></li>`;
      }).join('') : `<li class="mz-vacio">No hay pedidos ${textoPeriodo()} para ${modoOp === 'recogida' ? 'recoger' : 'entregar'}.</li>`);
  }

  // ---------- Panel de reparto de una localidad o UPZ ----------
  function pintarDespacho(box, t) {
    const clave = `${modoOp}|${capaApi()}|${t.id}`;
    if (dsp.clave !== clave) {
      dsp = { clave, pedidos: [], cargando: true, forma: dsp.forma, elegidos: new Set(), cambios: new Map() };
      LESesion.pedir('GET', `/api/admin/despacho/pedidos?modo=${modoOp}&capa=${capaApi()}&territorio=${encodeURIComponent(t.id)}`)
        .then((d) => { if (dsp.clave === clave) { dsp.pedidos = d.pedidos; dsp.cargando = false; pintarDetalle(); } })
        .catch((e) => { dsp.cargando = false; aviso(e.message, 'error'); pintarDetalle(); });
    }
    const s = statsLocalidad(t), ped = dsp.pedidos, col = colRep(), reps = riders();
    const soloVer = modoOp === 'entrega';   // las entregas no se asignan: cada repartidor escanea en bodega lo que va a llevar
    const accion = modoOp === 'recogida' ? 'recoger' : 'entregar';
    const actual = (p) => (dsp.cambios.has(p.id) ? dsp.cambios.get(p.id) : p[col]);
    const cuenta = new Map(); ped.forEach((p) => { const k = actual(p) || ''; cuenta.set(k, (cuenta.get(k) || 0) + 1); });
    const barra = ped.length ? `<div class="dsp-barra">${[...cuenta.entries()].map(([id, n]) => `<i style="--w:${(n / ped.length) * 100}%;--c:${id ? riderColor(id) : 'rgba(127,120,180,.35)'}" title="${esc(id ? riderNombre(id) : 'Sin asignar')}: ${n}"></i>`).join('')}</div>
      <p class="dsp-leyenda">${[...cuenta.entries()].map(([id, n]) => `<span><i style="--c:${id ? riderColor(id) : 'rgba(127,120,180,.5)'}"></i>${esc(id ? riderNombre(id).split(' ')[0] : 'Sin asignar')} <b>${n}</b></span>`).join('')}</p>` : '';
    let cuerpo;
    if (dsp.cargando) cuerpo = '<p class="mz-vacio">Cargando pedidos…</p>';
    else if (!ped.length) cuerpo = `<p class="mz-vacio">No hay pedidos abiertos para ${accion} aquí.</p>`;
    else if (soloVer) {
      const est = { por_recoger: 'Por recoger', recogido: 'Recogido', en_bodega: 'En bodega', en_reparto: 'En reparto', devolucion: 'Devolución' };
      cuerpo = `<p class="dsp-ayuda">Las entregas no se asignan desde aquí: cada repartidor escanea en bodega la guía de los paquetes que va a llevar y quedan a su nombre.</p>
        <ul class="dsp-lista">${ped.map((p) => `<li${p.reintentos ? ' class="dsp-noent"' : ''}><span class="dsp-ped"><b>${p.reintentos ? `<i class="mz-cuadrito" title="No entregado · intento ${p.reintentos + 1}"></i>` : ''}${esc(p.destinatario_nombre)}</b><small>${esc(p.direccion)} · ${esc(guiaB(p.codigo))}</small></span>
          <span class="dsp-quien"><b${p[col] ? ` style="--c:${riderColor(p[col])}"` : ''}>${p[col] ? esc(riderNombre(p[col])) : 'Sin tomar'}</b><small>${est[p.estado] || esc(p.estado)}</small></span></li>`).join('')}</ul>`;
    }
    else if (!reps.length) cuerpo = '<p class="mz-consejo alerta">No hay repartidores activos. Regístralos con un enlace en <b>Enlaces</b>.</p>';
    else if (dsp.forma === 'iguales') {
      const ids = [...dsp.elegidos];
      const vista = ids.length ? partesIguales(ped, ids).cuantos : null;
      cuerpo = `<p class="dsp-ayuda">Elige los repartidores: los ${fmt(ped.length)} pedidos se reparten en partes iguales. Si sobra alguno, se lo lleva el más rápido.</p>
        <div class="dsp-reps">${reps.map((r) => `<button type="button" class="dsp-rep" data-dsp-rep="${esc(r.id)}" aria-pressed="${dsp.elegidos.has(r.id)}" style="--c:${riderColor(r.id)}">
          <span class="mz-avatar" style="--c:${riderColor(r.id)}">${iniciales(r.nombre)}</span><span><b>${esc(r.nombre)}</b><small>${r.minutos ? `${r.minutos} min por entrega` : 'sin historial'}</small></span>
          ${vista && vista.has(r.id) ? `<em>${vista.get(r.id)}</em>` : ''}</button>`).join('')}</div>
        <div class="mz-acciones"><button type="button" class="mz-btn-lima" data-dsp-accion="repartir" ${ids.length ? '' : 'disabled'}>Repartir ${fmt(ped.length)} pedido${ped.length === 1 ? '' : 's'}</button></div>`;
    } else {
      cuerpo = `<p class="dsp-ayuda">Elige quién ${modoOp === 'recogida' ? 'recoge' : 'entrega'} cada pedido.</p>
        <ul class="dsp-lista">${ped.map((p) => `<li${p.reintentos ? ' class="dsp-noent"' : ''}><span class="dsp-ped"><b>${p.reintentos ? `<i class="mz-cuadrito" title="No entregado · intento ${p.reintentos + 1}"></i>` : ''}${esc(modoOp === 'recogida' ? p.comercio : p.destinatario_nombre)}</b><small>${esc(modoOp === 'recogida' ? p.comercio_direccion : p.direccion)} · ${esc(guiaB(p.codigo))}</small></span>
          <select class="select dsp-sel" data-dsp-pedido="${esc(p.id)}"><option value="">Sin asignar</option>${reps.map((r) => `<option value="${esc(r.id)}"${actual(p) === r.id ? ' selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></li>`).join('')}</ul>
        <div class="mz-acciones"><button type="button" class="mz-btn-lima" data-dsp-accion="guardar" ${dsp.cambios.size ? '' : 'disabled'}>Guardar ${dsp.cambios.size ? `(${dsp.cambios.size})` : ''}</button></div>`;
    }
    box.innerHTML = `
      <header class="mz-det-cab"><div><small>${modoOp === 'recogida' ? 'Recogidas' : 'Entregas'} · ${esc(tipoTexto[t.tipo] || 'Zona')} · ${munTexto(t.municipio)}</small><h3>${esc(t.nombre.replace(/^(Funza|Soacha) · /, ''))}</h3></div>
        <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar detalle">×</button></header>
      <dl class="mz-det-datos">
        <div data-tono="cielo"><dt>Pedidos ${textoPeriodo()}</dt><dd>${fmt(s.pedidos)}</dd></div><div data-tono="lavanda"><dt>Abiertos</dt><dd>${fmt(s.abiertos)}</dd></div><div data-tono="coral"><dt>Sin asignar</dt><dd>${fmt(s.sinAsignar)}</dd></div>
      </dl>
      ${barra}
      ${ped.length && reps.length && !soloVer ? `<div class="seg seg-sm dsp-forma" role="group" aria-label="Cómo repartir">
        <button type="button" data-dsp-forma="iguales" aria-pressed="${dsp.forma === 'iguales'}">Partes iguales</button>
        <button type="button" data-dsp-forma="especifico" aria-pressed="${dsp.forma === 'especifico'}">Específico</button></div>` : ''}
      ${cuerpo}`;
  }
  function pintarPasar(box) {
    const reps = riders(), accion = modoOp === 'recogida' ? 'recoger' : 'entregar';
    const opciones = (sel, quitar) => `<option value="">Elegir…</option>` + reps.filter((r) => r.id !== quitar)
      .map((r) => `<option value="${esc(r.id)}"${sel === r.id ? ' selected' : ''}>${esc(r.nombre)}</option>`).join('');
    const cab = `
      <header class="mz-det-cab"><div><small>${modoOp === 'recogida' ? 'Recogidas' : 'Entregas'} · cambia arriba con Recogida / Entrega</small><h3>Pasar pedidos</h3></div></header>
      <div class="pas-forma" role="group" aria-label="Cómo pasar">
        <button type="button" data-pas-forma="rep" aria-pressed="${pasar.forma === 'rep'}">De un repartidor</button>
        <button type="button" data-pas-forma="uno" aria-pressed="${pasar.forma === 'uno'}">Un pedido</button>
      </div>`;
    if (modoOp === 'entrega') {
      box.innerHTML = cab.replace(/<div class="pas-forma"[\s\S]*$/, '') + `<p class="dsp-ayuda">Las entregas no se pasan entre repartidores: cada uno escanea en bodega la guía de lo que va a llevar. Cambia arriba a <b>Recogida</b> para pasar recogidas.</p>`;
      return;
    }
    if (pasar.forma === 'uno') {
      const p = pasar.uno, col = colRep(), actual = p && p[col];
      const abierto = p && (modoOp === 'recogida' ? p.estado === 'por_recoger' : ['por_recoger', 'recogido', 'en_bodega'].includes(p.estado));
      const estTxt = { por_recoger: 'Por recoger', recogido: 'Recogido', en_bodega: 'En bodega', en_reparto: 'En reparto', devolucion: 'Devolución', entregado: 'Entregado', no_entregado: 'Devuelto al comercio', cancelado: 'Cancelado' };
      box.innerHTML = cab + `
        <form class="pas-guia" data-pas-form-guia>
          <label>Guía del pedido<input class="input" data-pas-guia value="${esc(pasar.guia)}" placeholder="100 000 0008" inputmode="numeric" autocomplete="off" spellcheck="false"></label>
          <button type="submit" class="btn-ghost" ${pasar.buscando ? 'disabled' : ''}>${pasar.buscando ? 'Buscando…' : 'Buscar'}</button>
        </form>
        ${!p ? '<p class="dsp-ayuda">Escribe la guía (10 números) y búscala. Luego eliges el repartidor que lo va a tomar.</p>' : `
        <article class="pas-uno">
          <div class="pas-uno-top"><code>${esc(guiaB(p.codigo))}</code><span class="pas-estado">${estTxt[p.estado] || esc(p.estado)}</span></div>
          <b>${esc(modoOp === 'recogida' ? p.comercio : p.destinatario_nombre)}</b>
          <small>${esc(modoOp === 'recogida' ? p.comercio_direccion : p.direccion)}</small>
          <p class="pas-uno-quien">Quién lo ${modoOp === 'recogida' ? 'recoge' : 'entrega'} ahora: <b>${actual ? esc(riderNombre(actual)) : 'nadie'}</b></p>
        </article>
        ${!abierto ? `<p class="mz-vacio">Este pedido ya no se puede pasar para ${accion} (${(estTxt[p.estado] || p.estado).toLowerCase()}).</p>` : `
        <label class="pas-uno-a">Pasarlo a<select class="select" data-pas-uno-a>${opciones(pasar.unoA, actual)}</select></label>
        <div class="mz-acciones"><button type="button" class="mz-btn-lima" data-pas-uno-pasar ${pasar.unoA ? '' : 'disabled'}>${pasar.unoA ? `Pasar ${esc(guiaB(p.codigo))} a ${esc(riderNombre(pasar.unoA).split(' ')[0])}` : 'Elige el repartidor'}</button></div>`}`}`;
      return;
    }
    const lista = pasar.de ? pedidosDe(pasar.de) : [];
    pasar.sel = new Set([...pasar.sel].filter((id) => lista.some((p) => p.id === id)));
    const n = pasar.sel.size;
    box.innerHTML = cab + `
      <div class="pas-de-a">
        <label>De<select class="select" data-pas-de>${opciones(pasar.de, '')}</select></label>
        <span class="pas-flecha" aria-hidden="true">→</span>
        <label>A<select class="select" data-pas-a>${opciones(pasar.a, pasar.de)}</select></label>
      </div>
      <div class="pas-fecha">
        <label>Pedidos del<input type="date" class="input" data-pas-fecha value="${esc(pasar.fecha)}"></label>
        <button type="button" class="btn-ghost" data-pas-fecha-todas aria-pressed="${!pasar.fecha}">Todas las fechas</button>
      </div>
      ${pasar.cargando ? '<p class="mz-vacio">Cargando pedidos…</p>'
        : !pasar.de ? `<p class="dsp-ayuda">Elige quién tiene los pedidos y a quién se los pasas. Se abren todos los que tiene asignados en esa fecha y marcas cuáles pasar. El nuevo repartidor los ve de inmediato en su app.</p>`
        : !lista.length ? `<p class="mz-vacio">${esc(riderNombre(pasar.de))} no tiene pedidos abiertos para ${accion}${pasar.fecha ? ' en esa fecha' : ''}.</p>`
        : `<label class="pas-todos"><input type="checkbox" data-pas-todos ${n === lista.length ? 'checked' : ''}> Todos (${lista.length})</label>
          <ul class="pas-lista">${lista.map((p) => `<li><label><input type="checkbox" data-pas-sel="${esc(p.id)}" ${pasar.sel.has(p.id) ? 'checked' : ''}>
            <span><b>${esc(modoOp === 'recogida' ? p.comercio : p.destinatario_nombre)}</b><small>${esc(modoOp === 'recogida' ? p.comercio_direccion : p.direccion)} · ${esc(guiaB(p.codigo))}</small></span>
            <span class="pas-estado">${{ por_recoger: 'Por recoger', recogido: 'Recogido', en_bodega: 'En bodega' }[p.estado] || p.estado}${p.reintentos ? ` · ↻${p.reintentos}` : ''}</span></label></li>`).join('')}</ul>
          <div class="mz-acciones"><button type="button" class="mz-btn-lima" data-pas-accion="pasar" ${n && pasar.a ? '' : 'disabled'}>${n ? `Pasar ${n} pedido${n === 1 ? '' : 's'}` : 'Marca los pedidos'}${pasar.a && n ? ` a ${esc(riderNombre(pasar.a).split(' ')[0])}` : ''}</button></div>`}`;
  }
  async function buscarGuia() {
    if (!pasar.guia.trim()) return;
    pasar.buscando = true; pasar.uno = null; pasar.unoA = ''; pintarDetalle();
    try { pasar.uno = await LESesion.pedir('GET', `/api/admin/pedidos/buscar?codigo=${encodeURIComponent(pasar.guia.trim())}`); }
    catch (e) { aviso(e.message, 'error'); }
    pasar.buscando = false; pintarDetalle();
  }
  async function guardarDespacho(asignaciones, msg) {
    try {
      const r = await LESesion.pedir('POST', '/api/admin/despacho/asignar', { modo: modoOp, asignaciones });
      aviso(`${msg} · ${r.asignados} cambio${r.asignados === 1 ? '' : 's'}`);
      dsp.clave = '';   // recarga la lista del territorio
      await cargarConteos();
    } catch (e) { aviso(e.message, 'error'); }
  }

  function pintarDetalleArea(box) {
    if (modo === 'dibujar') {
      const re = redibujar !== null && areas[redibujar];
      box.innerHTML = `<header class="mz-det-cab"><div><small>${re ? 'Borde nuevo' : 'Nueva área de cobertura'}</small><h3>${re ? esc(re.nombre) : 'Dibuja el área'}</h3></div>
          <button type="button" class="mz-cerrar" data-mz-accion="cancelar-dibujo" aria-label="Cancelar">×</button></header>
        <p class="mz-vacio">${dibujo.length ? `${dibujo.length} punto${dibujo.length === 1 ? '' : 's'} marcados.` : 'Toca el mapa para marcar el contorno: cada toque agrega una esquina.'} Para terminar toca el primer punto o pulsa <kbd>Enter</kbd>. Las áreas vecinas se recortan solas y, si quedan casi pegadas, se unen.</p>
        <div class="mz-acciones"><button type="button" class="btn-ghost" data-mz-accion="deshacer-punto" ${dibujo.length ? '' : 'disabled'}>Quitar último</button><button type="button" class="mz-btn-lima" data-mz-accion="cerrar-dibujo" ${dibujo.length > 2 ? '' : 'disabled'}>${re ? 'Guardar borde' : 'Crear área'}</button></div>`;
      return;
    }
    const a = areas[elegida];
    if (!a) {
      box.innerHTML = `<p class="mz-vacio">${modo === 'editar' ? 'Toca un área para editarla. Arrastra un vértice para moverlo (los compartidos con áreas vecinas se mueven juntos; con <kbd>Alt</kbd> solo ese), arrastra un punto medio para agregar uno y haz doble clic en un vértice para borrarlo.' : 'Toca un área para ver su detalle.'}</p>`;
      return;
    }
    const suyas = zonas.filter((z) => z.municipio === a.id);
    if (modo === 'editar') {
      box.innerHTML = `<header class="mz-det-cab"><div><small>Editando área · <code>${esc(a.id)}</code></small><h3>${esc(a.nombre)}</h3></div>
          <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar">×</button></header>
        <form class="mz-form" data-mz-form="area">
          <label class="ancho"><span>Nombre</span><input name="nombre" value="${esc(a.nombre)}" required maxlength="40"></label>
          <label class="ancho"><span>Tarifa del envío (pesos)</span><input name="tarifa" type="number" min="0" step="500" value="${Number(a.tarifa) || 0}"></label>
          <label class="ancho mz-check"><input type="checkbox" name="activa" ${a.activa === false ? '' : 'checked'}><span>Activa: hay cobertura y se reciben pedidos</span></label>
        </form>
        <label class="mz-check mz-pegado"><input type="checkbox" data-mz-pegado ${suelto ? '' : 'checked'}><span><b>Pegada a las vecinas</b><small>${suelto ? 'Apagado: los puntos se mueven solos y el borde se separa de las otras áreas.' : 'Al mover un punto compartido, la vecina se mueve también. Apágalo para despegarla.'}</small></span></label>
        <div class="mz-herr" role="group" aria-label="Puntos del borde">
          <button type="button" class="btn-ghost" data-mz-accion="simplificar-area" title="Quita los puntos que sobran sin cambiar la forma">Simplificar borde</button>
          <button type="button" class="btn-ghost" data-mz-accion="deshacer" ${historial.length ? '' : 'disabled'} title="Ctrl+Z">Deshacer</button>
        </div>
        <p class="mz-tip-puntos">Arrastra un punto para moverlo · arrastra un punto pequeño para agregar uno · <b>clic derecho</b> o doble clic sobre un punto lo quita. Al soltar, los puntos casi encimados o en línea recta se quitan solos.</p>
        <div class="mz-acciones"><button type="button" class="btn-ghost" data-mz-accion="redibujar-area">Redibujar el borde</button><button type="button" class="btn-ghost danger" data-mz-accion="borrar-area">Eliminar área</button></div>`;
      return;
    }
    box.innerHTML = `
      <header class="mz-det-cab"><div><small>Área de cobertura</small><h3>${esc(a.nombre)}</h3></div>${a.activa === false ? '<span class="mz-nivel" data-nivel="caliente">Inactiva</span>' : ''}
        <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar detalle">×</button></header>
      <dl class="mz-det-datos">
        <div data-tono="lima"><dt>Tarifa</dt><dd>${pesos(a.tarifa)}</dd></div><div data-tono="ambar"><dt>Zonas</dt><dd>${suyas.length}</dd></div><div data-tono="lavanda"><dt>Área</dt><dd>${areaKm2(a).toFixed(0)}<small> km²</small></dd></div>
      </dl>
      <p class="mz-sub-titulo">Zonas de reparto en esta área</p>
      <p class="mz-locs">${suyas.length ? suyas.map((z) => esc(z.nombre)).join(' · ') : '—'}</p>
      <p class="mz-fuente">Código en la base: <code>${esc(a.id)}</code></p>
      <div class="mz-acciones"><button type="button" class="btn-ghost" data-mz-accion="editar-esta">Editar área</button></div>`;
  }
  function pintarDetalle() {
    const box = $('#mz-detalle');
    if (despacho() && pasar.activo) { $('#view-mapa').dataset.detalle = 'si'; pintarPasar(box); return; }
    $('#view-mapa').dataset.detalle = modo === 'dibujar' || (elegida !== null && lista()[elegida]) ? 'si' : 'no';
    if (tipo === 'areas') { pintarDetalleArea(box); return; }
    if (modo === 'dibujar') {
      const listo = repNuevo && dibujo.length > 2;
      box.innerHTML = `<header class="mz-det-cab"><div><small>Nueva zona de reparto</small><h3>${repNuevo ? 'Dibuja la zona' : '¿Para qué repartidor?'}</h3></div>
          <button type="button" class="mz-cerrar" data-mz-accion="cancelar-dibujo" aria-label="Cancelar">×</button></header>
        <p class="mz-paso"><span>1</span>Elige el repartidor</p>
        <div class="mz-reps-elegir" role="radiogroup" aria-label="Repartidor de la zona nueva">
          ${riders().map((r) => `<button type="button" role="radio" class="mz-rep-op" data-mz-rep="${esc(r.id)}" aria-checked="${repNuevo === r.id}" style="--c:${riderColor(r.id)}"><span class="mz-avatar" style="--c:${riderColor(r.id)}">${iniciales(r.nombre)}</span>${esc(r.nombre)}</button>`).join('')}
        </div>
        <p class="mz-paso${repNuevo ? '' : ' apagado'}"><span>2</span>Toca el mapa para marcar el contorno</p>
        <p class="mz-vacio">${dibujo.length ? `${dibujo.length} punto${dibujo.length === 1 ? '' : 's'} marcados.` : 'Cada toque agrega una esquina.'} Para terminar toca el primer punto o pulsa <kbd>Enter</kbd>. Las zonas de alrededor se recortan solas para que no queden encima, y si quedan casi pegadas se unen solas.</p>
        <div class="mz-acciones"><button type="button" class="btn-ghost" data-mz-accion="deshacer-punto" ${dibujo.length ? '' : 'disabled'}>Quitar último</button><button type="button" class="mz-btn-lima" data-mz-accion="cerrar-dibujo" ${listo ? '' : 'disabled'}>Crear zona</button></div>`;
      return;
    }
    if (modo === 'probar') {
      const r = prueba && prueba.res;
      box.innerHTML = `<header class="mz-det-cab"><div><small>Autoasignación</small><h3>Probar un punto</h3></div></header>
        <form class="mz-probar" data-mz-form="probar"><label><span>Coordenada (latitud, longitud)</span>
          <input name="coord" inputmode="decimal" placeholder="4.6486, -74.0628" value="${prueba ? `${r6(prueba.lat)}, ${r6(prueba.lon)}` : ''}" autocomplete="off"></label>
          <button type="submit" class="mz-btn-lima">Probar</button></form>
        <p class="mz-vacio">También puedes tocar el mapa. Regla: la zona de reparto que contiene el punto (la de mayor prioridad si hay solape) o, si cae en un hueco, la más cercana.</p>
        ${r ? `<div class="mz-resultado ${r.dentro ? '' : 'alerta'}">
            <span class="mz-res-loc">${r.localidad ? `${esc(tipoTexto[r.localidad.tipo] || 'Localidad')}: <b>${esc(r.localidad.nombre)}</b>` : 'Fuera de las localidades cargadas'}</span>
            ${r.zona ? `<span>${r.dentro ? 'Zona de reparto' : 'Fuera de las zonas · la más cercana'}</span><strong>${esc(r.zona.nombre)}</strong>${r.dentro ? '' : `<small>a ${r.km.toFixed(2)} km del borde</small>`}
            <span class="mz-res-reps">${r.zona.repartidores.length ? r.zona.repartidores.map((id) => `<span class="mz-chip-rep" style="--c:${riderColor(id)}">${esc(riderNombre(id))}</span>`).join('') : 'Sin repartidor asignado a esta zona'}</span>` : '<span>No hay zonas de reparto.</span>'}
          </div>` : ''}`;
      return;
    }
    const L = lista();
    if (elegida === null || !L[elegida]) {
      box.innerHTML = modo === 'editar'
          ? `<p class="mz-vacio">Toca una zona para editarla. Arrastra un vértice para moverlo (los compartidos con zonas vecinas se mueven juntos; con <kbd>Alt</kbd> solo ese), arrastra un punto medio para agregar uno y haz doble clic en un vértice para borrarlo.</p>`
          : `<p class="mz-vacio">${despacho() ? `Toca una ${division === 'upz' ? 'UPZ' : 'localidad'} para repartir sus ${modoOp === 'recogida' ? 'recogidas' : 'entregas'}.` : 'Toca una zona o una localidad para ver su detalle.'}</p>`;
      return;
    }
    if (tipo === 'localidades' && despacho()) { pintarDespacho(box, L[elegida]); return; }
    if (tipo === 'localidades') {
      const t = L[elegida], s = statsLocalidad(t);
      const pct = s.pedidos ? Math.round((s.entregados / s.pedidos) * 100) : 0;
      const reps = [...new Set(s.cubre.flatMap((z) => z.repartidores))];
      box.innerHTML = `
        <header class="mz-det-cab"><div><small>${esc(tipoTexto[t.tipo] || 'Zona')} · ${munTexto(t.municipio)}</small><h3>${esc(t.nombre.replace(/^(Funza|Soacha) · /, ''))}</h3></div>${nivelPill(s.nivel)}
          <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar detalle">×</button></header>
        <dl class="mz-det-datos">
          <div data-tono="cielo"><dt>Pedidos</dt><dd>${fmt(s.pedidos)}</dd></div><div data-tono="lima"><dt>Entregados</dt><dd>${pct}%</dd></div><div data-tono="lavanda"><dt>En curso</dt><dd>${fmt(s.enCurso)}</dd></div>
          <div data-tono="ambar"><dt>Tiempo prom.</dt><dd>${s.tiempo}<small> min</small></dd></div><div data-tono="coral"><dt>Novedades</dt><dd>${fmt(s.novedades)}</dd></div><div><dt>Área</dt><dd>${s.km2.toFixed(1)}<small> km²</small></dd></div>
        </dl>
        <p class="mz-sub-titulo">Repartidores que la cubren</p>
        <p class="mz-res-reps">${reps.length ? reps.map((id) => `<span class="mz-chip-rep" style="--c:${riderColor(id)}">${esc(riderNombre(id))}</span>`).join('') : '<i class="mz-sin">Ninguna zona de reparto la cubre</i>'}</p>
        ${t.barrios ? `<details class="mz-barrios"><summary>${t.barrios.length} barrios</summary><p>${t.barrios.map(esc).join(' · ')}</p></details>` : ''}
        <p class="mz-fuente">${t.aproximado ? '<b>Límite aproximado.</b> Reemplázalo con el archivo oficial cuando lo tengas. ' : ''}Fuente: ${esc(t.fuente)}</p>`;
      return;
    }
    const z = zonas[elegida], s = statsReparto(z);
    if (modo === 'editar') {
      box.innerHTML = `<header class="mz-det-cab"><div><small>Editando zona</small><h3>${esc(z.nombre)}</h3></div>
          <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar">×</button></header>
        <p class="mz-vacio">Arrastra los puntos blancos para mover el borde, o los pequeños para agregar uno. Doble clic en un punto lo quita. Las zonas vecinas se adaptan solas.</p>
        <form class="mz-form" data-mz-form="zona">
          <label class="ancho"><span>Nombre</span><input name="nombre" value="${esc(z.nombre)}" required maxlength="40"></label>
          <fieldset class="ancho"><legend>Repartidor</legend>
            <div class="mz-reps-elegir">${riders().map((r) => `<label class="mz-rep-op" style="--c:${riderColor(r.id)}"><input type="radio" name="rep" value="${esc(r.id)}" ${z.repartidores[0] === r.id ? 'checked' : ''}><span class="mz-avatar" style="--c:${riderColor(r.id)}">${iniciales(r.nombre)}</span>${esc(r.nombre)}</label>`).join('')}</div>
          </fieldset>
          ${puedeAreas ? `<label class="ancho mz-check"><input type="checkbox" name="activa" ${z.activa === false ? '' : 'checked'}><span>Activa: recibe pedidos</span></label>` : ''}
        </form>
        ${!puedeAreas && z.activa === false ? '<p class="mz-consejo alerta"><b>Zona inactiva.</b> No recibe pedidos. Solo el equipo técnico la puede volver a activar.</p>' : ''}
        <div class="mz-acciones"><button type="button" class="btn-ghost danger" data-mz-accion="borrar-zona">Eliminar zona</button></div>`;
      return;
    }
    const locs = territorio.filter((t) => muestraCruza(z, t)).map((t) => t.nombre.replace(/^(Funza|Soacha) · /, ''));
    const consejo = !z.repartidores.length
      ? `<p class="mz-consejo alerta"><b>Sin repartidor.</b> Los pedidos de esta zona irán a la zona vecina más cercana. Asígnale uno en <b>Editar</b>.</p>`
      : z.repartidores.map((id) => {
          const suyas = zonas.filter((q) => q.repartidores.includes(id));
          const carga = Math.round(suyas.reduce((n, q) => n + statsReparto(q).pedidos / q.repartidores.length, 0));
          // sobrecarga: se compara con el promedio de los repartidores que tienen zona (solo con los pedidos)
          const conZona = [...new Set(zonas.flatMap((q) => q.repartidores))];
          const prom = conZona.length ? zonas.reduce((n, q) => n + statsReparto(q).pedidos, 0) / conZona.length : 0;
          const alta = prom > 0 && carga > prom * 1.3;
          return `<p class="mz-consejo${alta ? ' alerta' : ''}"><b>${esc(riderNombre(id).split(' ')[0])}</b>: ${fmt(carga)} pedidos ${textoPeriodo()} en ${suyas.length} zona${suyas.length > 1 ? 's' : ''}${alta ? ` · ${Math.round((carga / prom - 1) * 100)}% más que el promedio (${fmt(Math.round(prom))})` : ''}.</p>`;
        }).join('');
    box.innerHTML = `
      <header class="mz-det-cab"><div><small>Zona de reparto · ${areaTexto(z.municipio)}</small><h3>${esc(z.nombre)}</h3></div>${z.activa === false ? '<span class="mz-nivel" data-nivel="caliente">Inactiva</span>' : ''}
        <button type="button" class="mz-cerrar" data-mz-accion="cerrar" aria-label="Cerrar detalle">×</button></header>
      <p class="mz-res-reps">${z.repartidores.length ? z.repartidores.map((id) => `<span class="mz-chip-rep" style="--c:${riderColor(id)}">${esc(riderNombre(id))}</span>`).join('') : '<i class="mz-sin">Sin repartidor asignado</i>'}</p>
      <dl class="mz-det-datos">
        <div data-tono="cielo"><dt>Pedidos</dt><dd>${fmt(s.pedidos)}</dd></div><div data-tono="lavanda"><dt>Área</dt><dd>${s.km2.toFixed(1)}<small> km²</small></dd></div><div data-tono="ambar"><dt>Localidades</dt><dd>${territorio.filter((t) => muestraCruza(z, t)).length}</dd></div>
      </dl>
      ${consejo}
      <p class="mz-sub-titulo">Localidades que cubre</p>
      <p class="mz-locs">${locs.length ? locs.map(esc).join(' · ') : '—'}</p>
      <div class="mz-acciones"><button type="button" class="btn-ghost" data-mz-accion="editar-esta">Editar zona</button></div>`;
  }

  function pintarPaneles() { pintarResumen(); pintarLista(); pintarDetalle(); }
  let generarPendiente = 0;
  function huboCambio() { cacheCruce.clear(); cacheReps.clear(); pintarResumen(); pintarLista(); clearTimeout(generarPendiente); generarPendiente = setTimeout(arrancar, 50); }
  function cambiarTipo(t) {
    tipo = t; elegida = null; encima = null; dibujo = []; repNuevo = null;

    cambiarModo(modo);
    pintarPaneles(); arrancar();
  }
  function cambiarModo(m) {
    modo = m;
    if (m !== 'dibujar') { dibujo = []; repNuevo = null; redibujar = null; }
    if (m !== 'probar') prueba = null;
    $$('#mz-modo button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mzModo === m));
    const v = $('#view-mapa'); v.dataset.modo = m; v.dataset.tipo = tipo;
    $$('#view-mapa [data-mz-tipo]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.mzTipo === 'areas') === (tipo === 'areas'))));
    const nb = $('#view-mapa .mz-nueva'); if (nb) nb.textContent = tipo === 'areas' ? '+ Nueva área' : '+ Nueva zona';
    pintarDetalle();
  }
  function aviso(msg, t = 'ok') {
    const el = $('#mz-aviso');
    el.innerHTML = msg; el.dataset.tipo = t; el.hidden = false;
    clearTimeout(aviso.t); aviso.t = setTimeout(() => { el.hidden = true; }, t === 'error' ? 9000 : 6000);
  }

  // ---------- Interacción ----------
  const posEvento = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function objetoEn(lon, lat, soloZonas) {
    if (tipo === 'areas') { for (let i = areas.length - 1; i >= 0; i--) if (dentroZona(lon, lat, areas[i])) return { t: 'areas', i }; return null; }
    for (let i = zonas.length - 1; i >= 0; i--) if (dentroZona(lon, lat, zonas[i])) return { t: 'reparto', i };
    if (!soloZonas && capas.localidades && enCobertura([lon, lat])) for (let i = territorio.length - 1; i >= 0; i--) if (dentroZona(lon, lat, territorio[i])) return { t: 'localidades', i };
    return null;
  }
  const mismo = (a, b) => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;
  function gemelos(v) { const out = []; editables().forEach((z) => z.partes.forEach((r) => r.forEach((w) => { if (w !== v && mismo(w, v)) out.push(w); }))); return out; }
  function partirBorde(a, b, medio) {
    editables().forEach((z, zi) => z.partes.forEach((ring) => {
      if (zi === elegida && ring.includes(a) && ring.includes(b)) return;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        if ((mismo(p, a) && mismo(q, b)) || (mismo(p, b) && mismo(q, a))) { ring.splice(i + 1, 0, [...medio]); return; }
      }
    }));
  }
  function handleEn(x, y) {
    if (!editando()) return null;
    const z = editables()[elegida];
    for (let pi = 0; pi < z.partes.length; pi++) {
      const ring = z.partes[pi];
      for (let vi = 0; vi < ring.length; vi++) { const [px, py] = aPx(...ring[vi]); if (Math.hypot(px - x, py - y) < 9) return { tipo: 'v', pi, vi }; }
      for (let vi = 0; vi < ring.length; vi++) {
        const a = ring[vi], b = ring[(vi + 1) % ring.length], [mx, my] = aPx((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        if (Math.hypot(mx - x, my - y) < 8) return { tipo: 'm', pi, vi };
      }
    }
    return null;
  }

  function enlazarMapa() {
    canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = posEvento(e);
      canvas.setPointerCapture(e.pointerId);
      const h = handleEn(x, y);
      if (h) {
        const ring = editables()[elegida].partes[h.pi];
        if (h.tipo === 'm') {
          const a = ring[h.vi], b = ring[(h.vi + 1) % ring.length], medio = [r6((a[0] + b[0]) / 2), r6((a[1] + b[1]) / 2)];
          if (!e.altKey && !suelto) partirBorde(a, b, medio);
          ring.splice(h.vi + 1, 0, medio); h.vi += 1;
        }
        if (tipo === 'areas') recordar();
        const v = ring[h.vi];
        arrastre = { zi: elegida, pi: h.pi, vi: h.vi, v, gemelos: e.altKey || suelto ? [] : gemelos(v) };
        arrancar();
        return;
      }
      paneo = { x, y, px: panX, py: panY, movido: false };
    });
    canvas.addEventListener('pointermove', (e) => {
      const [x, y] = posEvento(e);
      const [lon, lat] = aGeo(x, y);
      cursor = [lon, lat];
      arrancar();
      if (arrastre) {
        const iman = suelto ? null : imanVertice(x, y, arrastre) || imanBorde(x, y, arrastre);
        const nx = r6(iman ? iman[0] : lon), ny = r6(iman ? iman[1] : lat);
        for (const w of [arrastre.v, ...arrastre.gemelos]) { w[0] = nx; w[1] = ny; }
        return;
      }
      if (paneo) {
        if (Math.hypot(x - paneo.x, y - paneo.y) > 4) paneo.movido = true;
        if (paneo.movido && zoom > 1) { panX = paneo.px + x - paneo.x; panY = paneo.py + y - paneo.y; limitarVista(); callesSucias = true; }
        return;
      }
      const h = handleEn(x, y);
      encima = objetoEn(lon, lat, modo === 'editar');
      canvas.style.cursor = h ? (h.tipo === 'v' ? 'grab' : 'copy') : modo === 'dibujar' || modo === 'probar' ? 'crosshair' : encima !== null ? 'pointer' : 'default';
      const tip = $('#mz-tip');
      if (encima !== null && modo === 'ver') {
        const z = listaDe(encima.t)[encima.i];
        const linea = encima.t === 'areas' ? `Envío ${pesos(z.tarifa)}${z.activa === false ? ' · inactiva' : ''}` : encima.t === 'localidades' ? `${fmt(statsLocalidad(z).pedidos)} pedidos · ${esc(tipoTexto[z.tipo] || '')}` : (z.repartidores.length ? z.repartidores.map((id) => esc(riderNombre(id))).join(', ') : 'Sin repartidor');
        tip.innerHTML = `<b>${esc(z.nombre)}</b><span>${linea}</span>`;
        tip.hidden = false;
        tip.style.transform = `translate(${Math.min(x + 14, W - 220)}px, ${Math.min(y + 14, H - 50)}px)`;
      } else tip.hidden = true;
    });
    canvas.addEventListener('pointerup', (e) => {
      const [x, y] = posEvento(e);
      if (arrastre) {
        arrastre = null;
        const z = editables()[elegida];
        if (z && tipo === 'areas') limpiarElegida(true);
        if (z) { if (!suelto) pegarVecinas(z); const q = recortarVecinas(z); elegida = editables().indexOf(z); if (q.length) aviso(`Se eliminaron zonas que quedaron cubiertas: ${q.map((x) => esc(x.nombre)).join(', ')}.`); }
        guardar(); pintarDetalle(); return;
      }
      if (paneo && !paneo.movido) clic(x, y);
      paneo = null;
    });
    canvas.addEventListener('pointercancel', () => { arrastre = null; paneo = null; });
    canvas.addEventListener('pointerleave', () => { $('#mz-tip').hidden = true; encima = null; });
    canvas.addEventListener('dblclick', (e) => {
      const [x, y] = posEvento(e);
      if (modo === 'dibujar') { e.preventDefault(); if (dibujo.length > 3) dibujo.pop(); cerrarDibujo(); return; }
      const h = handleEn(x, y);
      if (h && h.tipo === 'v') borrarVertice(h.pi, h.vi);
    });
    canvas.addEventListener('contextmenu', (e) => {
      const [x, y] = posEvento(e);
      const h = handleEn(x, y);
      if (h && h.tipo === 'v') { e.preventDefault(); borrarVertice(h.pi, h.vi); }
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = posEvento(e); acercar(e.deltaY < 0 ? 1.2 : 1 / 1.2, x, y); }, { passive: false });
  }
  function clic(x, y) {
    const [lon, lat] = aGeo(x, y);
    if (modo === 'dibujar') {
      if (tipo !== 'areas' && !repNuevo) { aviso('Primero elige el repartidor de la zona.', 'error'); return; }
      if (dibujo.length > 2) { const [fx, fy] = aPx(...dibujo[0]); if (Math.hypot(fx - x, fy - y) < 10) { cerrarDibujo(); return; } }
      const iman = suelto ? null : imanVertice(x, y) || imanBorde(x, y);
      dibujo.push(iman ? [...iman] : [r6(lon), r6(lat)]);
      pintarDetalle(); return;
    }
    if (modo === 'probar') { probar(lat, lon); return; }
    const o = objetoEn(lon, lat, modo === 'editar');
    if (!o) { if (!(modo === 'editar' && tipo === 'areas')) elegida = null; }
    else if (o.t === tipo && o.i === elegida && modo === 'ver') elegida = null;
    else { tipo = o.t; elegida = o.i; }
    if (elegida !== null && pasar.activo) { pasar.activo = false; marcarTabs(); }
    pintarLista(); pintarDetalle();
  }
  // Zoom animado: se interpola hacia el destino en ~320 ms (suavizado)
  let anim = null;
  function limitar(z, px, py) {
    if (z <= 1) return [1, 0, 0];
    return [z, Math.min(W * 0.4, Math.max(W * (0.6 - z), px)), Math.min(H * 0.4, Math.max(H * (0.6 - z), py))];
  }
  function animarA(nz, npx, npy, ms = 320) {
    const [z1, x1, y1] = limitar(nz, npx, npy);
    anim = { z0: zoom, x0: panX, y0: panY, z1, x1, y1, t0: performance.now(), ms };
    arrancar();
  }
  function pasoAnim(now) {
    if (!anim) return false;
    const k = Math.min(1, (now - anim.t0) / anim.ms), e = 1 - Math.pow(1 - k, 3);
    // interpolación geométrica del zoom: se siente uniforme al acercar y alejar
    zoom = anim.z0 * Math.pow(anim.z1 / anim.z0, e);
    const f = (zoom - anim.z0) / ((anim.z1 - anim.z0) || 1);
    panX = anim.x0 + (anim.x1 - anim.x0) * (anim.z1 === anim.z0 ? e : f);
    panY = anim.y0 + (anim.y1 - anim.y0) * (anim.z1 === anim.z0 ? e : f);
    callesSucias = true;
    if (k >= 1) { zoom = anim.z1; panX = anim.x1; panY = anim.y1; anim = null; }
    return true;
  }
  function acercar(f, x = W / 2, y = H / 2) {
    const base = anim ? anim.z1 : zoom, bx0 = anim ? anim.x1 : panX, by0 = anim ? anim.y1 : panY;
    const nz = Math.max(1, Math.min(14, base * f));
    animarA(nz, x - (x - bx0) * (nz / base), y - (y - by0) * (nz / base), 260);
  }
  function limitarVista() {
    if (zoom <= 1) { zoom = 1; panX = 0; panY = 0; return; }
    panX = Math.min(W * 0.4, Math.max(W * (0.6 - zoom), panX));
    panY = Math.min(H * 0.4, Math.max(H * (0.6 - zoom), panY));
  }
  function encuadrar(z) {
    // medir en la vista sin zoom
    const xs = [], ys = [];
    z.partes.forEach((r) => r.forEach(([lo, la]) => { const sx = bx + (lo - LON[0]) * KX * esc0, sy = by + (LAT[1] - la) * esc0; xs.push(sx); ys.push(sy); }));
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const nz = Math.max(1, Math.min(6, Math.min(W / (w * 1.6 || 1), H / (h * 1.6 || 1))));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    animarA(nz, W / 2 - cx * nz, H / 2 - cy * nz);
  }
  // ----- Puntos inteligentes -----
  // Distancia (px) de p al segmento a-b
  const distSeg = (p, a, b) => { const q = proyectar(p[0], p[1], a, b); return q.t <= 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : q.t >= 1 ? Math.hypot(p[0] - b[0], p[1] - b[1]) : q.d; };
  // Limpia un anillo: junta puntos casi encima (< junta px), quita los que están casi en línea recta (< recta px)
  // y los picos muy finos (ida y vuelta). Nunca deja menos de 3 puntos.
  function limpiarAnillo(ring, junta = 7, recta = 2.5) {
    let r = ring.slice();
    let cambio = true;
    while (cambio && r.length > 3) {
      cambio = false;
      for (let i = 0; i < r.length && r.length > 3; i++) {
        const a = aPx(...r[(i - 1 + r.length) % r.length]), v = aPx(...r[i]), b = aPx(...r[(i + 1) % r.length]);
        const cerca = Math.hypot(v[0] - b[0], v[1] - b[1]) < junta;
        const enLinea = distSeg(v, a, b) < recta;
        // pico: el punto sale y vuelve casi por el mismo camino (ángulo muy cerrado)
        const ux = a[0] - v[0], uy = a[1] - v[1], wx = b[0] - v[0], wy = b[1] - v[1];
        const lu = Math.hypot(ux, uy) || 1, lw = Math.hypot(wx, wy) || 1;
        const pico = (ux * wx + uy * wy) / (lu * lw) > 0.985;
        if (cerca || enLinea || pico) { r.splice(i, 1); cambio = true; i--; }
      }
    }
    return r;
  }
  // Douglas-Peucker en pantalla: deja solo los puntos que dan la forma (tolerancia en px)
  function simplificarAnillo(ring, tol) {
    if (ring.length <= 4) return ring.slice();
    const px = ring.map((v) => aPx(...v));
    // se parte el anillo en el punto más lejano del primero para tratarlo como dos líneas
    let lejos = 0, dmax = -1;
    px.forEach((q, i) => { const d = Math.hypot(q[0] - px[0][0], q[1] - px[0][1]); if (d > dmax) { dmax = d; lejos = i; } });
    const marca = new Array(ring.length).fill(false); marca[0] = marca[lejos] = true;
    const dp = (i, j) => {   // i < j, índices en el anillo (j puede ser ring.length = vuelve al 0)
      let k = -1, d = tol;
      for (let m = i + 1; m < j; m++) { const dd = distSeg(px[m], px[i], px[j % ring.length]); if (dd > d) { d = dd; k = m; } }
      if (k >= 0) { marca[k] = true; dp(i, k); dp(k, j); }
    };
    dp(0, lejos); dp(lejos, ring.length);
    const out = ring.filter((_, i) => marca[i]);
    return out.length >= 3 ? out : ring.slice();
  }
  // Deshacer: copias de las áreas antes de cada cambio (hasta 40)
  const historial = [];
  function recordar() {
    historial.push({ areas: JSON.stringify(areas), id: elegida !== null && areas[elegida] ? areas[elegida].id : null });
    if (historial.length > 40) historial.shift();
  }
  function deshacer() {
    const h = historial.pop();
    if (!h) { aviso('No hay nada para deshacer.'); return; }
    areas = JSON.parse(h.areas);
    const k = h.id === null ? -1 : areas.findIndex((a) => a.id === h.id);
    elegida = k >= 0 ? k : null;
    guardar(); pintarDetalle(); arrancar();
    aviso('Se deshizo el último cambio.');
  }
  function limpiarElegida(conAviso) {
    const z = editables()[elegida]; if (!z) return;
    const antes = z.partes.reduce((n, r) => n + r.length, 0);
    z.partes = z.partes.map((r) => limpiarAnillo(r));
    const quitados = antes - z.partes.reduce((n, r) => n + r.length, 0);
    if (conAviso && quitados) aviso(`Se quitaron ${quitados} punto${quitados === 1 ? '' : 's'} que sobraban.`);
  }
  function simplificarElegida() {
    const z = editables()[elegida]; if (!z) return;
    recordar();
    const antes = z.partes.reduce((n, r) => n + r.length, 0);
    z.partes = z.partes.map((r) => limpiarAnillo(simplificarAnillo(r, 5)));
    const quitados = antes - z.partes.reduce((n, r) => n + r.length, 0);
    if (!quitados) { historial.pop(); aviso('El borde ya está limpio: no hay puntos de más.'); return; }
    recortarVecinas(z); elegida = editables().indexOf(z);
    guardar(); pintarDetalle(); arrancar();
    aviso(`Borde simplificado: ${quitados} punto${quitados === 1 ? '' : 's'} menos. Si no te gusta, pulsa <b>Deshacer</b> o <kbd>Ctrl</kbd>+<kbd>Z</kbd>.`);
  }
  function borrarVertice(pi, vi) {
    if (tipo === 'areas') recordar();
    const ring = editables()[elegida].partes[pi];
    if (ring.length <= 3) { aviso('Un polígono necesita al menos 3 vértices.', 'error'); return; }
    const v = ring[vi];
    editables().forEach((z) => z.partes.forEach((r) => { if (r !== ring && r.length > 3) { const k = r.findIndex((w) => mismo(w, v)); if (k >= 0) r.splice(k, 1); } }));
    ring.splice(vi, 1); guardar(); pintarDetalle();
  }
  function cerrarArea() {
    if (dibujo.length < 3) { aviso('Marca al menos 3 puntos para crear el área.', 'error'); return; }
    if (autoCruce(dibujo)) { aviso('El contorno se cruza consigo mismo. Quita el último punto y vuelve a marcarlo.', 'error'); return; }
    if (redibujar !== null && areas[redibujar]) {
      recordar();
      const a = areas[redibujar];
      a.partes = [limpiarAnillo(dibujo.map((q) => [...q]))];
      if (!suelto) pegarVecinas(a);
      recortarVecinas(a);
      dibujo = []; redibujar = null; elegida = areas.indexOf(a);
      cambiarModo('editar'); guardar(); pintarDetalle(); arrancar();
      aviso(`Borde nuevo de ${esc(a.nombre)} guardado.`);
      return;
    }
    const n = siguienteId(areas);
    const nueva = { id: n, nombre: `Área ${n}`, tarifa: TARIFA_BASE, activa: true, partes: [dibujo.map((q) => [...q])] };
    areas.push(nueva);
    pegarVecinas(nueva); recortarVecinas(nueva);
    dibujo = [];
    elegida = areas.indexOf(nueva);
    cambiarModo('editar'); guardar(); pintarDetalle(); arrancar();
    aviso('Área creada. Ponle nombre y tarifa; el código (<code>' + esc(nueva.id) + '</code>) es el que usan las zonas.');
  }
  function cerrarDibujo() {
    if (tipo === 'areas') { cerrarArea(); return; }
    if (!repNuevo) { aviso('Primero elige el repartidor de la zona.', 'error'); return; }
    if (dibujo.length < 3) { aviso('Marca al menos 3 puntos para crear la zona.', 'error'); return; }
    if (autoCruce(dibujo)) { aviso('El contorno se cruza consigo mismo. Quita el último punto y vuelve a marcarlo.', 'error'); return; }
    const n = siguienteId(zonas);
    const [lo, la] = centroide(dibujo);
    const mun = areas.find((a) => dentroZona(lo, la, a)) || areas[0];
    const nueva = { id: n, nombre: `Zona ${n}`, municipio: mun ? mun.id : 1, repartidores: [repNuevo], prioridad: 0, partes: [dibujo.map((q) => [...q])] };
    zonas.push(nueva);
    const pegada = pegarVecinas(nueva);
    const quitadas = recortarVecinas(nueva);
    dibujo = []; repNuevo = null;
    elegida = zonas.indexOf(nueva);
    cambiarModo('ver'); guardar(); pintarDetalle();
    aviso(`Zona creada para <b>${esc(riderNombre(nueva.repartidores[0]))}</b>. Las zonas de alrededor se ajustaron a su borde${pegada ? ' y se unieron las que estaban casi pegadas, para que no quede espacio sin repartidor' : ''}.${quitadas.length ? `<br>Quedaron cubiertas por completo y se eliminaron: ${quitadas.map((z) => esc(z.nombre)).join(', ')}.` : ''}`);
  }
  function probar(lat, lon) {
    if (!isFinite(lat) || !isFinite(lon)) { aviso('Escribe la coordenada como <b>latitud, longitud</b> (por ejemplo 4.6486, -74.0628).', 'error'); return; }
    if (Math.abs(lat) > 20 && Math.abs(lon) < 20) [lat, lon] = [lon, lat];
    prueba = { lat, lon, res: asignar(lat, lon) };
    if (tipo === 'reparto' && prueba.res.zona) elegida = zonas.indexOf(prueba.res.zona);
    else if (tipo === 'localidades' && prueba.res.localidad) elegida = territorio.indexOf(prueba.res.localidad);
    pintarLista(); pintarDetalle(); arrancar();
  }

  // ---------- Herramientas ----------
  function cerrarMenu() { const m = $('#mz-menu'); if (m) { m.hidden = true; $('[data-mz-accion="menu"]').setAttribute('aria-expanded', 'false'); } }
  function enlazarHerramientas() {
    const vista = $('#view-mapa');
    vista.addEventListener('change', (e) => {
      if (e.target.matches('[data-pas-de]')) { pasar.de = e.target.value; if (pasar.a === pasar.de) pasar.a = ''; pasar.sel = new Set(pedidosDe(pasar.de).map((p) => p.id)); pintarDetalle(); return; }
      if (e.target.matches('[data-pas-a]')) { pasar.a = e.target.value; pintarDetalle(); return; }
      if (e.target.matches('[data-pas-fecha]')) { pasar.fecha = e.target.value; pasar.sel = new Set(pedidosDe(pasar.de).map((p) => p.id)); pintarDetalle(); return; }
      if (e.target.matches('[data-pas-uno-a]')) { pasar.unoA = e.target.value; pintarDetalle(); return; }
      if (e.target.matches('[data-pas-guia]')) { pasar.guia = e.target.value; return; }
      if (e.target.matches('[data-pas-todos]')) { pasar.sel = e.target.checked ? new Set(pedidosDe(pasar.de).map((p) => p.id)) : new Set(); pintarDetalle(); return; }
      if (e.target.matches('[data-pas-sel]')) { const id = e.target.dataset.pasSel; e.target.checked ? pasar.sel.add(id) : pasar.sel.delete(id); pintarDetalle(); return; }
      const sel = e.target.closest('[data-dsp-pedido]');
      if (!sel) return;
      const p = dsp.pedidos.find((x) => x.id === sel.dataset.dspPedido);
      const v = sel.value || null;
      if (p && (p[colRep()] || null) === v) dsp.cambios.delete(p.id); else dsp.cambios.set(sel.dataset.dspPedido, v);
      pintarDetalle();
    });
    vista.addEventListener('click', (e) => {
      // Menú de capas
      const ca = e.target.closest('[data-capas-abrir]');
      if (ca) { const pop = document.getElementById('mz-capas-pop'); pop.hidden = !pop.hidden; ca.setAttribute('aria-expanded', String(!pop.hidden)); return; }
      // Pestañas del panel
      const tab = e.target.closest('[data-mz-tab]');
      if (tab) {
        const t = tab.dataset.mzTab;
        if (t === tabActual()) return;
        pasar.activo = t === 'pasar'; pasar.sel = new Set();
        dibujo = []; elegida = null;
        if (t === 'areas') tipo = 'areas';
        else if (tipo === 'areas') tipo = capas.localidades ? 'localidades' : 'reparto';
        cambiarModo('ver');
        if (t === 'pasar') cargarPasar();
        marcarTabs(); pintarLista(); pintarDetalle(); arrancar(); return;
      }
      if (e.target.closest('[data-pasar-abrir]')) {
        pasar.activo = !pasar.activo; pasar.sel = new Set(); marcarTabs();
        $$('[data-pasar-abrir].mz-pasar-btn').forEach((b) => b.setAttribute('aria-pressed', String(pasar.activo)));
        if (pasar.activo) { elegida = null; cargarPasar(); } else pintarDetalle();
        pintarLista(); return;
      }
      const pf = e.target.closest('[data-pas-forma]');
      if (pf) { pasar.forma = pf.dataset.pasForma; pintarDetalle(); return; }
      if (e.target.closest('[data-pas-fecha-todas]')) { pasar.fecha = ''; pasar.sel = new Set(pedidosDe(pasar.de).map((p) => p.id)); pintarDetalle(); return; }
      if (e.target.closest('[data-pas-uno-pasar]')) {
        const p = pasar.uno, a = pasar.unoA;
        guardarDespacho([{ pedido_id: p.id, repartidor_id: a }], `${p.codigo} a ${riderNombre(a).split(' ')[0]}`)
          .then(() => { pasar.unoA = ''; buscarGuia(); cargarPasar(); });
        return;
      }
      if (e.target.closest('[data-pas-accion="pasar"]')) {
        const a = pasar.a, ids = [...pasar.sel];
        guardarDespacho(ids.map((pedido_id) => ({ pedido_id, repartidor_id: a })), `${ids.length} pedido${ids.length === 1 ? '' : 's'} a ${riderNombre(a).split(' ')[0]}`)
          .then(() => { pasar.sel = new Set(); cargarPasar(); });
        return;
      }
      const bOp = e.target.closest('[data-modo-op]');
      if (bOp) {
        modoOp = bOp.dataset.modoOp; elegida = tipo === 'localidades' ? elegida : null; dsp.clave = '';
        $$('[data-modo-op]').forEach((b) => b.setAttribute('aria-pressed', String(b === bOp)));
        if (pasar.activo) { pasar.sel = new Set(pedidosDe(pasar.de).map((p) => p.id)); }
        cargarConteos(); return;
      }
      if (e.target.closest('[data-pines]')) {
        verPines = !verPines; e.target.closest('[data-pines]').setAttribute('aria-pressed', String(verPines)); arrancar(); return;
      }
      if (e.target.closest('[data-nombres]')) {
        nombres = !nombres; e.target.closest('[data-nombres]').setAttribute('aria-pressed', String(nombres)); arrancar(); return;
      }
      const fo = e.target.closest('[data-dsp-forma]');
      if (fo) { dsp.forma = fo.dataset.dspForma; pintarDetalle(); return; }
      const rp = e.target.closest('[data-dsp-rep]');
      if (rp) { const id = rp.dataset.dspRep; dsp.elegidos.has(id) ? dsp.elegidos.delete(id) : dsp.elegidos.add(id); pintarDetalle(); return; }
      const da = e.target.closest('[data-dsp-accion]');
      if (da) {
        if (da.dataset.dspAccion === 'repartir') {
          const { plan, cuantos } = partesIguales(dsp.pedidos, [...dsp.elegidos]);
          guardarDespacho(plan, [...cuantos].map(([id, n]) => `${riderNombre(id).split(' ')[0]} ${n}`).join(' · '));
        } else if (da.dataset.dspAccion === 'guardar') {
          guardarDespacho([...dsp.cambios].map(([pedido_id, repartidor_id]) => ({ pedido_id, repartidor_id })), 'Asignación guardada');
        }
        return;
      }
      const t = e.target.closest('[data-mz-tipo]');
      if (t) { cambiarTipo(t.dataset.mzTipo); return; }
      const capa = e.target.closest('[data-capa]');
      if (capa) {
        const c = capa.dataset.capa;
        if (c === 'calor') { capas.calor = !capas.calor; pintarCalor(); pintarLista(); }
        else if (capas.localidades && division === c) {   // tocar la capa prendida la apaga
          capas.localidades = false; if (tipo === 'localidades') { tipo = 'reparto'; elegida = null; } pintarLista(); pintarDetalle();
        } else {                                           // Localidades ↔ UPZ: una a la vez
          capas.localidades = true;
          if (division !== c) cargarDivision(c); else { pintarLista(); pintarDetalle(); }
        }
        marcarCapas(); arrancar(); return;
      }
      const per = e.target.closest('[data-periodo]');
      if (per) { periodo = per.dataset.periodo; $$('#mz-periodo button').forEach((b) => b.setAttribute('aria-pressed', b === per)); pintarPaneles(); cargarConteos(); return; }
      const m = e.target.closest('[data-mz-modo]');
      if (m) { if (m.dataset.mzModo !== 'ver' && tipo !== 'reparto' && tipo !== 'areas') { tipo = 'reparto'; elegida = null; } cambiarModo(m.dataset.mzModo); pintarLista(); arrancar(); return; }
      const filaLoc = e.target.closest('[data-mz-loc]');
      if (filaLoc) {
        const i = Number(filaLoc.dataset.mzLoc);
        if (tipo === 'localidades' && elegida === i) elegida = null; else { tipo = 'localidades'; elegida = i; encuadrar(territorio[i]); }
        if (pasar.activo) { pasar.activo = false; marcarTabs(); }
        pintarLista(); pintarDetalle(); arrancar(); return;
      }
      const filaA = e.target.closest('[data-mz-area]');
      if (filaA) {
        const i = Number(filaA.dataset.mzArea);
        elegida = elegida === i && modo === 'ver' ? null : i;
        if (elegida !== null) encuadrar(areas[elegida]);
        pintarLista(); pintarDetalle(); arrancar(); return;
      }
      const fila = e.target.closest('[data-mz-zona]');
      if (fila) {
        const i = Number(fila.dataset.mzZona);
        if (tipo !== 'reparto') { tipo = 'reparto'; elegida = null; }
        elegida = elegida === i && modo === 'ver' ? null : i;
        if (elegida !== null && (modo === 'editar' || tipo === 'localidades')) encuadrar(lista()[elegida]);
        pintarLista(); pintarDetalle(); arrancar(); return;
      }
      const op = e.target.closest('[data-mz-rep]');
      if (op) { repNuevo = op.dataset.mzRep; pintarDetalle(); arrancar(); return; }
      const b = e.target.closest('[data-mz-accion]');
      if (!b) { if (!e.target.closest('#mz-menu')) cerrarMenu(); return; }
      const acc = b.dataset.mzAccion;
      if (acc !== 'menu') cerrarMenu();
      if (acc === 'menu') { const mm = $('#mz-menu'); mm.hidden = !mm.hidden; b.setAttribute('aria-expanded', String(!mm.hidden)); }
      else if (acc === 'cerrar') { elegida = null; pintarLista(); pintarDetalle(); }
      else if (acc === 'editar-esta') { cambiarModo('editar'); if (elegida !== null) encuadrar(lista()[elegida]); }
      else if (acc === 'borrar-area') {
        const a = areas[elegida], n = zonas.filter((z) => z.municipio === a.id).length;
        if (n) { aviso(`El área <b>${esc(a.nombre)}</b> tiene ${n} zona${n > 1 ? 's' : ''} de reparto. Muévelas o elimínalas antes de borrar el área, o márcala como inactiva.`, 'error'); return; }
        if (!confirm(`¿Eliminar el área "${a.nombre}"? Puedes recuperarla importando un GeoJSON guardado.`)) return;
        areas.splice(elegida, 1); elegida = null; guardar(); pintarDetalle(); arrancar();
      }
      else if (acc === 'borrar-vertice') { const [pi, vi] = b.dataset.v.split(',').map(Number); borrarVertice(pi, vi); }
      else if (acc === 'borrar-zona') { if (!confirm(`¿Eliminar la zona "${zonas[elegida].nombre}"? Puedes recuperarla importando un GeoJSON guardado.`)) return; zonas.splice(elegida, 1); elegida = null; guardar(); pintarDetalle(); }
      else if (acc === 'deshacer-punto') { dibujo.pop(); pintarDetalle(); arrancar(); }
      else if (acc === 'cancelar-dibujo') { const r = redibujar; dibujo = []; repNuevo = null; cambiarModo(r !== null ? 'editar' : 'ver'); arrancar(); }
      else if (acc === 'simplificar-area') simplificarElegida();
      else if (acc === 'deshacer') deshacer();
      else if (acc === 'redibujar-area') { if (elegida === null) return; const r = elegida; cambiarModo('dibujar'); redibujar = r; elegida = r; pintarDetalle(); arrancar(); aviso('Marca el borde nuevo tocando el mapa. Al terminar toca el primer punto o pulsa <kbd>Enter</kbd>.'); }
      else if (acc === 'cerrar-dibujo') cerrarDibujo();
      else if (acc === 'acercar') acercar(1.4);
      else if (acc === 'alejar') acercar(1 / 1.4);
      else if (acc === 'encuadrar') { animarA(1, 0, 0); }
      else if (acc === 'exportar') { descargar('zonas-reparto-loentrego.geojson', JSON.stringify(aGeoJSON(), null, 2), 'application/geo+json'); aviso(`Zonas de reparto descargadas (${zonas.length}) · GeoJSON WGS84.`); }
      else if (acc === 'exportar-localidades') { descargar('localidades-loentrego.geojson', JSON.stringify(territorioGeoJSON(), null, 2), 'application/geo+json'); aviso(`Localidades descargadas (${territorio.length}) · GeoJSON WGS84.`); }
      else if (acc === 'exportar-areas') { descargar('areas-loentrego.geojson', JSON.stringify(areasGeoJSON(), null, 2), 'application/geo+json'); aviso(`Áreas descargadas (${areas.length}) · GeoJSON WGS84.`); }
      else if (acc === 'sql-areas') { descargar('areas-loentrego.sql', aSQLAreas(), 'application/sql'); aviso('SQL de las áreas descargado. Cárgalo antes que el de las zonas.'); }
      else if (acc === 'importar-areas') { importarA = 'areas'; $('#mz-archivo').click(); }
      else if (acc === 'sql') { descargar('zonas-loentrego.sql', aSQL(), 'application/sql'); aviso('SQL para PostGIS descargado: las zonas listas para cargar en la tabla <code>zonas</code> de la base.'); }
      else if (acc === 'importar') { importarA = 'zonas'; $('#mz-archivo').click(); }
      else if (acc === 'validar') informeValidacion();
      else if (acc === 'restablecer') { if (!confirm('¿Volver a las zonas de reparto iniciales? Se perderán los cambios que no hayas exportado.')) return; zonas = zonasIniciales(); elegida = null; guardar(); pintarDetalle(); aviso('Zonas de reparto iniciales restablecidas.'); }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.mz-menu-wrap')) cerrarMenu(); });
    vista.addEventListener('submit', (e) => {
      if (e.target.closest('[data-pas-form-guia]')) { e.preventDefault(); const i = e.target.querySelector('[data-pas-guia]'); pasar.guia = i ? i.value : pasar.guia; buscarGuia(); return; }
      const f = e.target.closest('[data-mz-form]');
      if (!f) return;
      e.preventDefault();
      if (f.dataset.mzForm === 'probar') { const [a, b] = String(f.coord.value).split(/[,;\s]+/).filter(Boolean).map(Number); probar(a, b); }
    });
    vista.addEventListener('change', (e) => {
      if (e.target.matches('[data-mz-pegado]')) { suelto = !e.target.checked; pintarDetalle(); return; }
      const fa = e.target.closest('[data-mz-form="area"]');
      if (fa && elegida !== null && tipo === 'areas') {
        recordar();
        const a = areas[elegida];
        a.nombre = fa.nombre.value.trim() || a.nombre;
        a.tarifa = Math.max(0, Math.round(Number(fa.tarifa.value) || 0));
        fa.tarifa.value = a.tarifa;
        a.activa = fa.activa.checked;
        guardar(); arrancar();
        $('.mz-det-cab h3').textContent = a.nombre;
        return;
      }
      const f = e.target.closest('[data-mz-form="zona"]');
      if (f && elegida !== null && tipo === 'reparto') {
        const z = zonas[elegida];
        z.nombre = f.nombre.value.trim() || z.nombre;
        const elegido = $('input[name="rep"]:checked', f);
        if (elegido) z.repartidores = [elegido.value];   // siempre uno: no hay zonas sin repartidor
        if (puedeAreas && f.activa) z.activa = f.activa.checked;   // activar/desactivar: solo el panel de sistema
        guardar(); arrancar();
        $('.mz-det-cab h3').textContent = z.nombre;
        return;
      }
      const v = e.target.closest('[data-mz-vert]');
      if (v && elegida !== null) {
        const [pi, vi, k] = v.dataset.mzVert.split(',').map(Number), n = Number(String(v.value).replace(',', '.'));
        const ok = isFinite(n) && (k === 1 ? Math.abs(n) <= 90 : Math.abs(n) <= 180);
        if (!ok) { v.value = editables()[elegida].partes[pi][vi][k]; aviso('Coordenada no válida. Usa grados decimales, por ejemplo 4.6486 y -74.0628.', 'error'); return; }
        const v0 = editables()[elegida].partes[pi][vi];
        for (const w of [v0, ...gemelos(v0)]) w[k] = r6(n);
        guardar(); arrancar();
      }
    });
    $('#mz-archivo').addEventListener('change', async (e) => {
      const archivo = e.target.files[0];
      e.target.value = '';
      if (!archivo) return;
      try {
        if (importarA === 'areas') {
          const nuevas = areasDeGeoJSON(JSON.parse(await archivo.text()));
          if (!confirm(`El archivo tiene ${nuevas.length} área${nuevas.length > 1 ? 's' : ''}. ¿Reemplazar las ${areas.length} actuales?`)) return;
          areas = nuevas; elegida = null; tipo = 'areas';
          const sin = zonas.filter((z) => !areaDe(z.municipio)).length;
          cambiarModo('ver'); guardar(); pintarPaneles(); arrancar();
          aviso(`Importadas ${nuevas.length} áreas.${sin ? `<br>${sin} zona${sin > 1 ? 's' : ''} apunta${sin > 1 ? 'n' : ''} a un área que ya no existe.` : ''}`, sin ? 'error' : 'ok');
          return;
        }
        const { zonas: nuevas, avisos } = deGeoJSON(JSON.parse(await archivo.text()));
        if (!confirm(`El archivo tiene ${nuevas.length} zona${nuevas.length > 1 ? 's' : ''} de reparto. ¿Reemplazar las ${zonas.length} actuales?`)) return;
        zonas = nuevas; elegida = null; zoom = 1; panX = 0; panY = 0; callesSucias = true;
        tipo = 'reparto';
        guardar(); pintarDetalle(); arrancar();
        aviso(`Importadas ${nuevas.length} zonas de reparto.${avisos.length ? '<br>' + avisos.slice(0, 4).map(esc).join('<br>') : ''}`, avisos.length ? 'error' : 'ok');
      } catch (err) {
        aviso(esc(err instanceof SyntaxError ? 'El archivo no es un JSON válido.' : err.message), 'error');
      }
    });
    document.addEventListener('keydown', (e) => {
      if ($('#view-mapa').hidden || /input|textarea|select/i.test(document.activeElement.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && tipo === 'areas') { e.preventDefault(); deshacer(); return; }
      if (e.key === 'Escape') { cerrarMenu(); if (modo === 'dibujar' && dibujo.length) { dibujo = []; pintarDetalle(); } else if (modo !== 'ver') cambiarModo('ver'); else { elegida = null; pintarPaneles(); } }
      else if (e.key === 'Enter' && modo === 'dibujar') cerrarDibujo();
      else if (e.key === 'Backspace' && modo === 'dibujar') { e.preventDefault(); dibujo.pop(); pintarDetalle(); }
      else if (e.key === '+' || e.key === '=') acercar(1.3);
      else if (e.key === '-') acercar(1 / 1.3);
      else return;
      arrancar();
    });
  }
  function informeValidacion() {
    const v = validar(), prob = [];
    if (v.cruzadas.length) prob.push(`Se cruzan consigo mismas: <b>${v.cruzadas.map(esc).join(', ')}</b>`);
    if (v.solapes.size) prob.push(`Solapes: ${[...v.solapes.keys()].slice(0, 5).map((k) => `<b>${esc(k)}</b>`).join(', ')}${v.solapes.size > 5 ? '…' : ''} (se resuelven por prioridad)`);
    const pct = v.muestras ? (v.huecos / v.muestras) * 100 : 0;
    if (pct >= 0.5) prob.push(`Huecos: el ${pct.toFixed(1)}% de la cobertura no tiene zona (se asigna la más cercana)`);
    const sinRep = zonas.filter((z) => !z.repartidores.length).map((z) => z.nombre);
    if (sinRep.length) prob.push(`Sin repartidor: ${sinRep.slice(0, 4).map(esc).join(', ')}${sinRep.length > 4 ? '…' : ''}`);
    aviso(prob.length ? `<b>Revisión de zonas de reparto</b><br>${prob.join('<br>')}` : `<b>Zonas en orden.</b> Sin solapes, sin huecos y todas con repartidor (${zonas.length} zonas).`, prob.length ? 'error' : 'ok');
  }

  // ---------- Montaje ----------
  let montado = false, raf = 0, importarA = 'zonas';
  function bucle(now) { raf = 0; if (!canvas.isConnected || canvas.offsetParent === null || document.hidden) return; const animando = pasoAnim(now || performance.now()); cuadro(); if (arrastre || paneo || animando) raf = requestAnimationFrame(bucle); }
  function arrancar() { if (canvas && !raf) raf = requestAnimationFrame(bucle); }   // se dibuja solo cuando algo cambia

  // El periodo va arriba, dentro de la barra superior (entre el título y el buscador) si cabe; si la pantalla es
  // angosta, vuelve a la fila de Recogida / Entrega. Solo se ve en el mapa (lo oculta el CSS en las demás vistas).
  let casaPeriodo = null;
  function ubicarPeriodo() {
    const per = document.getElementById('mz-periodo'), barra = document.querySelector('.topbar');
    const tit = document.querySelector('.topbar .topbar-title'), buscar = document.querySelector('.topbar .search');
    if (!per || !barra || !tit || !buscar || !despacho()) return;
    if (per.closest('.mzp-mando')) return;   // en el mapa de despacho el periodo vive en el panel de la derecha
    if (!casaPeriodo) {
      casaPeriodo = per.parentElement;
      // Su propio escuchador: así funciona dentro o fuera del mapa, sin que el del mapa lo cuente dos veces
      per.addEventListener('click', (e) => {
        const b = e.target.closest('[data-periodo]'); if (!b) return;
        e.stopPropagation();
        periodo = b.dataset.periodo; per.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        pintarPaneles(); cargarConteos();
      });
    }
    // Se mide en la barra, compacto; si no cabe, vuelve a su fila
    per.classList.add('compacto', 'en-cabecera'); tit.after(per);
    const hueco = buscar.getBoundingClientRect().left - per.getBoundingClientRect().right;
    const cuenta = barra.querySelector('.account'), tTop = tit.getBoundingClientRect().top;
    const seBaja = [buscar, cuenta].some((el) => el && el.getBoundingClientRect().top > tTop + 24);   // algo pasó a otra fila
    if (hueco < 8 || seBaja) { per.classList.remove('compacto', 'en-cabecera'); casaPeriodo.appendChild(per); }
  }
  window.addEventListener('resize', () => requestAnimationFrame(ubicarPeriodo));
  document.addEventListener('click', (e) => {
    const pop = document.getElementById('mz-capas-pop');
    if (pop && !pop.hidden && !e.target.closest('.mz-capas-wrap')) { pop.hidden = true; document.querySelector('[data-capas-abrir]')?.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', (e) => {
    const pop = document.getElementById('mz-capas-pop');
    if (e.key === 'Escape' && pop && !pop.hidden) { pop.hidden = true; document.querySelector('[data-capas-abrir]')?.setAttribute('aria-expanded', 'false'); }
  });

  function montar(opc = {}) {
    if (opc.areas) { puedeAreas = true; esSistema = true; }
    if (API) puedeAreas = true;   // el admin de operación edita las áreas desde la pestaña Áreas
    if (!montado) {
      montado = true;
      canvas = $('#mz-mapa'); ctx = canvas.getContext('2d');
      if (API) {
        areas = []; zonas = [];
        const el = $('#mz-guardado'); if (el) el.textContent = 'Cargando del servidor…';
        cargarDelServidor().then(() => { if (el) el.textContent = TXT_GUARDA; huboCambio(); pintarPaneles(); arrancar(); })
          .catch((e) => { aviso(`No se pudo cargar el mapa: ${e.message}`, 'error'); if (el) el.textContent = 'Sin conexión con el servidor'; });
      } else { cargarAreas(); cargar(); }   // primero las áreas: las zonas viejas se pasan a su id
      enlazarMapa(); enlazarHerramientas();
      new ResizeObserver(() => { if (canvas.offsetParent !== null) { medir(); arrancar(); ubicarPeriodo(); } }).observe(canvas);
      document.addEventListener('visibilitychange', arrancar);
      cargarDivision('localidades');
      // En el admin, si el servidor tiene el archivo detallado (vps/calles-detalle.sh), se usa ese; si no, el liviano
      (despacho() ? fetch('../Scripts/bogota-calles-detalle.txt').then((r) => (r.ok ? r : Promise.reject())) : Promise.reject())
        .catch(() => fetch('../Scripts/bogota-calles.txt?v=1')).then((r) => (r.ok ? r.text() : Promise.reject()))
        .then((t) => { calles = leerCalles(t); callesSucias = true; arrancar(); })
        .catch(() => { /* sin calles */ });
      if (!API) window.addEventListener('storage', (e) => {
        if (e.key === CLAVE) { cargar(); elegida = null; huboCambio(); pintarDetalle(); }
        if (e.key === CLAVE_AREAS) { cargarAreas(); if (tipo === 'areas') elegida = null; huboCambio(); pintarDetalle(); arrancar(); }
      });
    }
    if (!montar.listo) { montar.listo = true; tipo = 'reparto'; }   // solo la primera vez: volver al mapa no corta lo que se estaba editando
    cambiarModo(modo); pintarPaneles(); arrancar();
    requestAnimationFrame(ubicarPeriodo); marcarCapas(); marcarTabs();
    if (despacho()) { cargarConteos(); if (!montar.refresco) montar.refresco = setInterval(() => { if (!document.hidden && canvas.offsetParent !== null) cargarConteos(); }, 30000); }
    requestAnimationFrame(() => { medir(); arrancar(); });
  }

  // API para el equipo técnico / backend (no aparece en la interfaz)
  window.LEMapa = { recargar: () => { dsp.clave = ''; return cargarConteos(); }, montar, zonasGeoJSON: () => aGeoJSON(), areasGeoJSON: () => areasGeoJSON(), localidadesGeoJSON: () => territorioGeoJSON(), asignar, sql: () => aSQL(), sqlAreas: () => aSQLAreas() };
})();
