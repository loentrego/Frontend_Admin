# Panel de sistema

UI aparte del panel de operación (`Pages/paneladmin.html`): su propio HTML, estilos y código. El **login es el mismo** del admin (`index.html`): según la cuenta, entra a uno u otro panel.

| Archivo | Qué es |
|---|---|
| `panel.html` + `sistema.js` + `sistema.css` | El panel. |

Cuentas de prueba (temporales, sin backend): `sistema` / `sistema123` entra aquí; `admin` / `admin123` entra al panel de operación.

## Secciones

- **Estado**: salud general, alertas, CPU, memoria, disco, red, servicios (Nginx, API, PostgreSQL, Redis, fail2ban) y sitios.
- **Recursos**: gráficas de CPU, memoria y red en vivo (cada 5 s) o de 24 h; carga, conexiones a la base y disco libre.
- **Canales**: el "Estado de los servicios" que muestra la página de mantenimiento (tabla `estado_canales`).
- **Mantenimiento**: poner un sitio en mantenimiento ya, o programarlo con inicio, regreso y mensaje (tabla `mantenimientos`).
- **Nginx**: habilitar o deshabilitar archivos de `sites-available`; "Probar y aplicar" corre `nginx -t` y recarga solo si pasa. La configuración no se edita aquí.
- **Respaldos y HTTPS**: último respaldo, respaldar ahora y días que le quedan a cada certificado.
- **Mapa** (`mapa.html`): el mismo mapa del admin, pero aquí también se editan las **áreas** (tabla `areas`): límite, nombre, departamento, tarifa del envío y si están activas. El admin solo edita zonas. Exporta e importa GeoJSON y genera el SQL de áreas y de zonas (las áreas se cargan primero). Por ahora se guarda en este navegador (`loentrego-areas-v1`) y el mapa del admin lee esas mismas áreas.
- **Seguridad**: intentos de ingreso fallidos, IPs bloqueadas por fail2ban (con desbloquear) y errores 5xx recientes.

## Datos

Todo pasa por la API (`/api/sistema/…`, ver Técnico). Sin backend, el panel dice "Sin conexión" y ofrece **Ver con datos de ejemplo**, marcados como tales; esos cambios solo se guardan en el navegador.

## Seguridad

- La API debe aceptar estas rutas solo para usuarios con rol `sistema`.
- Las acciones sobre el servidor (Nginx, mantenimiento, fail2ban, respaldos) las ejecuta la API con scripts fijos autorizados en `sudoers`, nunca comandos libres.
- Recomendado: restringir `/sistema/` por IP en Nginx (ejemplo comentado en `backend_loentrego/nginx/loentrego.conf`).
