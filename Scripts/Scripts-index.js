// ============ Admin · Inicio de sesión ============
(() => {
  'use strict';

  // ⚠️ TEMPORAL: cuentas de prueba mientras no hay backend. QUITAR al conectar los endpoints.
  // Un solo login: según el rol de la cuenta va al panel de operación o al panel de sistema.
  const CUENTAS = {
    admin: { password: 'admin123', token: 'demo-admin', destino: 'Pages/paneladmin.html' },
    sistema: { password: 'sistema123', token: 'demo-sistema', destino: 'sistema/panel.html' },
    // Usuario técnico: entra al panel admin y también al de sistema. Su clave NO está aquí:
    // solo el hash sha256('loentrego-verifica:' + clave), el mismo de la página de acceso técnico.
    tecnico: { hash: '17f158cab1762e7a90df354f71ec388a0c6b91cae11855b4ff3c61ffa498f878', token: 'demo-tecnico', destino: 'Pages/paneladmin.html' },
  };
  const sha256 = async (t) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (x) => x.toString(16).padStart(2, '0')).join('');
  const claveOk = async (c, p) => (c.hash ? (await sha256('loentrego-verifica:' + p)) === c.hash : p === c.password);

  const $ = (id) => document.getElementById(id);
  const form = $('login-form');
  const user = $('usuario');
  const pass = $('password');
  const btn = $('submit-btn');
  const formError = $('form-error');

  function fieldError(input, msg) {
    const hint = $('err-' + input.id);
    input.setAttribute('aria-invalid', String(Boolean(msg)));
    input.classList.toggle('invalid', Boolean(msg));
    if (hint) hint.textContent = msg || '';
  }

  function shake() {
    const card = document.querySelector('.card');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }

  $('toggle-pass').addEventListener('click', (e) => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(show));
    e.currentTarget.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });

  [user, pass].forEach((i) => i.addEventListener('input', () => { fieldError(i, ''); formError.textContent = ''; }));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    formError.textContent = '';
    const u = user.value.trim();
    const p = pass.value;
    fieldError(user, u ? '' : 'Ingresa tu usuario.');
    fieldError(pass, p ? '' : 'Ingresa tu contraseña.');
    if (!u || !p) { shake(); (u ? pass : user).focus(); return; }

    btn.disabled = true;
    btn.querySelector('.submit-text').textContent = 'Entrando…';
    setTimeout(async () => {
      const c = CUENTAS[u.toLowerCase()];
      if (c && await claveOk(c, p)) {
        localStorage.setItem('auth_token', c.token);
        document.body.classList.add('leaving');
        setTimeout(() => { window.location.href = c.destino; }, 350);
        return;
      }
      // Aquí irá la llamada a la API de autenticación real (POST /api/login devuelve el rol:
      // admin → Pages/paneladmin.html · sistema → sistema/panel.html)
      formError.textContent = 'Usuario o contraseña incorrectos.';
      btn.disabled = false;
      btn.querySelector('.submit-text').textContent = 'Entrar al panel';
      pass.value = '';
      pass.focus();
      shake();
    }, 450);
  });
})();
