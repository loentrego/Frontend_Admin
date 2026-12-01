# Panel de sistema

UI aparte del panel de operación (`Pages/paneladmin.html`): su propio HTML, estilos y código. El **login es el mismo** del admin (`index.html`): según la cuenta, entra a uno u otro panel.

| Archivo | Qué es |
|---|---|
| `panel.html` + `sistema.js` + `sistema.css` | El panel. |


Entra el usuario técnico (`tecnico`), desde el mismo login del admin; en el panel admin tiene el acceso **Sistema**.

## Secciones

- **Estado**, con tres pestañas:
  - *Resumen*: salud general, alertas, CPU, memoria, disco, red, servicios y sitios.
  - *Recursos*: gráficas de CPU, memoria y red en vivo (cada 5 s) o de 24 h.
  - *Canales*: el "Estado de los servicios" de la página de mantenimiento (tabla `estado_canales`).
- **Mantenimiento**: poner un sitio en mantenimiento ya, o programarlo con inicio, regreso y mensaje (tabla `mantenimientos`).
- **Servidor**, con tres pestañas:
  - *Respaldos y HTTPS*: último respaldo, respaldar ahora y días que le quedan a cada certificado.
  - *Nginx*: solo lectura. Muestra los sitios y si están habilitados; cambiarlos o recargar se hace por SSH.
  - *Seguridad*: intentos de ingreso fallidos, IPs bloqueadas por fail2ban y errores 5xx recientes.
- **Contacto y redes** y **Administradores**.

Las áreas de cobertura (límite, nombre, tarifa, activa) ya no se editan aquí: el admin de operación las edita en su mapa, pestaña **Áreas** (`PUT /api/admin/areas`).

## Datos

Todo pasa por la API (`/api/sistema/…`, ver Técnico). Sin backend, el panel dice "Sin conexión" y ofrece **Ver con datos de ejemplo**, marcados como tales; esos cambios solo se guardan en el navegador.

## Seguridad

- La API debe aceptar estas rutas solo para usuarios con rol `sistema`.
- Las acciones sobre el servidor (Nginx, mantenimiento, fail2ban, respaldos) las ejecuta la API con scripts fijos autorizados en `sudoers`, nunca comandos libres.
- Recomendado: restringir `/sistema/` por IP en Nginx (ejemplo comentado en `backend_loentrego/nginx/loentrego.conf`).
