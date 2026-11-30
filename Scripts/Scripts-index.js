// ============ Admin · Inicio de sesión ============
(() => {
  'use strict';

  // En el servidor real el login es POST /api/login (la base revisa la clave). Esta lista solo sirve
  // en GitHub Pages / local, donde no hay servidor.
  const CUENTAS = {
    // Usuario técnico: entra al panel admin y también al de sistema. Su clave NO está aquí:
    // solo el hash sha256('loentrego-verifica:' + clave), el mismo de la página de acceso técnico.
    tecnico: { hash: '17f158cab1762e7a90df354f71ec388a0c6b91cae11855b4ff3c61ffa498f878', token: 'demo-tecnico', destino: 'sistema/panel.html' },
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
    const fallo = (msg) => {
      formError.textContent = msg;
      btn.disabled = false;
      btn.querySelector('.submit-text').textContent = 'Entrar al panel';
      pass.value = '';
      pass.focus();
      shake();
    };
    const entrar = (destino) => { document.body.classList.add('leaving'); setTimeout(() => { window.location.href = destino; }, 350); };

    // En admin.loentrego.com: la API real revisa la clave y abre la sesión
    if (window.LESesion && LESesion.real) {
      LESesion.pedir('POST', '/api/login', { usuario: u, password: p, sitio: 'admin' })
        .then((yo) => entrar(LESesion.esSistema(yo) ? 'sistema/panel.html' : yo.destino.replace(/^\//, '')))   // el técnico siempre va al panel de sistema
        .catch((err) => fallo(err.estado === 401 ? 'Usuario o contraseña incorrectos.' : err.message));
      return;
    }
    // GitHub Pages / local (sin servidor): solo el usuario técnico, con su hash
    setTimeout(async () => {
      const c = CUENTAS[u.toLowerCase()];
      if (c && await claveOk(c, p)) { localStorage.setItem('auth_token', c.token); entrar(c.destino); return; }
      fallo('Usuario o contraseña incorrectos.');
    }, 450);
  });
})();
