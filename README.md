# APIGeneral

API Express con Clerk, PostgreSQL y Stripe, preparada para pruebas locales antes de desplegar en Vercel.

- [Preparación y uso local](API/README.md)
- [Cambios y pasos pendientes antes de publicar](API/ACTUALIZACION_LOCAL.md)
- [Resultados de verificación](API/VERIFICACION_LOCAL.md)
- [Esquema portable y restauración](API/database/README.md)
- [Diagrama de tablas](API/database/DIAGRAMA.md)
- [Informe inicial de revisión](INFORME_REVISION_APIGENERAL.md)

Desde API, con Docker iniciado, Node 26.13.1 y npm 11.21.2:

```powershell
npm ci --ignore-scripts
npm run local:setup
npm run dev
```

La API utiliza http://localhost:3000. También puede ejecutarse completamente con Docker mediante npm run docker:up.

En este PC hay un runtime portable dentro de `API/.local`. Desde `API`, ejecuta `. ./scripts/use-local-toolchain.ps1` antes de usar npm para seleccionar las versiones del proyecto en esa terminal.

Vercel tiene configurada una comprobación diaria de `/ready`, que consulta PostgreSQL para generar actividad y comprobar disponibilidad. Además, un cron privado semanal comprueba Stripe, Clerk, Cloudinary y los dos frontends. Los cron se activan al desplegar en producción. Su alcance y los límites del plan gratuito están en [disponibilidad y respaldos](API/DISPONIBILIDAD_Y_RESPALDOS.md).

Los secretos van en archivos locales ignorados o en variables de Vercel. Las migraciones son explícitas y se prueban contra una base separada. No se ejecutan al arrancar el servidor.
