// =====================================================================
//  LoEntrego · Admin — sesión y llamadas a la API
//  En admin.loentrego.com todo va contra la API real (cookie de sesión HttpOnly).
//  En GitHub Pages o en local no hay servidor: se usa el modo de prueba del navegador.
//  Se carga en el <head>, antes que los demás scripts.
// =====================================================================
(() => {
  'use strict';
  const real = /(^|\.)loentrego\.com$/.test(location.hostname);
  const raiz = location.pathname.replace(/\/(Pages|sistema)\/[^/]*$/, '/').replace(/[^/]*$/, '');
  const login = raiz + 'index.html';
  const enSistema = /\/sistema\//.test(location.pathname);   // el panel de sistema usa su propia sesión

  async function pedir(metodo, ruta, cuerpo, { ms = 8000 } = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(ruta, { method: metodo, signal: ctl.signal, credentials: 'same-origin',
        headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(enSistema ? { 'X-Panel': 'sistema' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && ruta !== '/api/login') { location.replace(login); throw new Error('Tu sesión terminó'); }
      if (!r.ok) { const e = new Error(j.mensaje || `Error ${r.status}`); e.estado = r.status; e.campos = j.campos; throw e; }
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('El servidor no respondió. Revisa tu conexión.');
      throw e;
    } finally { clearTimeout(t); }
  }

  const esSistema = (yo) => yo && (yo.rol === 'sistema' || yo.acceso_sistema === true);

  // Protege una página: sin sesión vuelve al login. Devuelve una promesa con "quién soy".
  const mostrar = () => { document.documentElement.style.visibility = ''; };
  // sistema: la página es del panel de sistema (solo cuentas de sistema).
  // operacion: la página es del panel de operación; las cuentas de sistema (el técnico) no entran aquí.
  function proteger({ sistema = false, operacion = false, mostrar: verYa = true } = {}) {
    if (!real) {
      const tk = localStorage.getItem('auth_token');
      const ok = sistema ? ['demo-sistema', 'demo-tecnico'].includes(tk) : !!tk;
      if (!ok) { location.replace(login); return new Promise(() => {}); }
      if (operacion && (tk === 'demo-tecnico' || tk === 'demo-sistema')) { location.replace(raiz + 'sistema/panel.html'); return new Promise(() => {}); }
      const yo = { nombre: 'Equipo técnico', rol: 'admin', correo: 'tecnico@loentrego.com', celular: '3000000003', acceso_sistema: tk === 'demo-tecnico' || tk === 'demo-sistema', prueba: true };
      return Promise.resolve(yo);
    }
    document.documentElement.style.visibility = 'hidden';   // no mostrar nada hasta saber quién es
    // Quién soy en este panel (sin redirigir solo si no hay sesión: eso lo decide proteger)
    const yoDe = (sis) => fetch('/api/yo', { credentials: 'same-origin', headers: sis ? { 'X-Panel': 'sistema' } : {} })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    return yoDe(enSistema).then((yo) => {
      if (sistema && !esSistema(yo)) { location.replace(raiz + 'Pages/paneladmin.html'); return new Promise(() => {}); }
      if (operacion && esSistema(yo)) { location.replace(raiz + 'sistema/panel.html'); return new Promise(() => {}); }
      if (verYa) mostrar();
      return yo;
    }).catch(async () => {
      // El técnico que abre el panel de operación (sin sesión de operación) vuelve a su panel de sistema
      if (operacion) { const y = await yoDe(true).catch(() => null); if (esSistema(y)) { location.replace(raiz + 'sistema/panel.html'); return new Promise(() => {}); } }
      location.replace(login); return new Promise(() => {});
    });
  }

  async function salir() {
    if (real) { try { await pedir('POST', '/api/salir'); } catch { /* igual sale */ } }
    localStorage.removeItem('auth_token');
    location.replace(login);
  }

  window.LESesion = { real, pedir, proteger, salir, esSistema, login, mostrar };
})();
