# APIGeneral

API Express con Clerk, PostgreSQL y Stripe, preparada para pruebas locales antes de desplegar en Vercel.

- [Preparación y uso local](API/README.md)
- [Cambios y pasos pendientes antes de publicar](API/ACTUALIZACION_LOCAL.md)
- [Resultados de verificación](API/VERIFICACION_LOCAL.md)
- [Esquema portable y restauración](API/database/README.md)
- [Diagrama de tablas](API/database/DIAGRAMA.md)
- [Informe inicial de revisión](INFORME_REVISION_APIGENERAL.md)

Desde API, con Docker Desktop iniciado y Node 24:

~~~powershell
npm ci --ignore-scripts
npm run local:setup
npm run dev
~~~

La API utiliza http://localhost:3000. También puede ejecutarse completamente con Docker mediante npm run docker:up.

Los secretos van en archivos locales ignorados o en variables de Vercel. Las migraciones son explícitas y se prueban contra una base separada. No se ejecutan al arrancar el servidor.
