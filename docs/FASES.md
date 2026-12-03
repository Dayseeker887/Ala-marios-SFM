# Informe de implementación y verificación

## Punto de partida

La versión original agrupaba interfaz, catálogo y carrito en `index.html`. Había 28 productos, cinco categorías, 19 recursos gráficos del menú, el logo, dos archivos PWA, el instructivo y un ZIP con la versión entregada. Se mantuvieron las descripciones, tamaños y precios de esa transcripción, incluida La Sencilla con precio nulo. Las cartas originales escaneadas no estaban entre los archivos entregados. Los archivos de tacos eran rótulos y otros productos compartían foto.

## Trabajo por fase

| Fase | Archivos principales | Implementación y comprobación |
| --- | --- | --- |
| 1. Auditoría | HTML y ZIP originales, imágenes, LEEME, manifiesto y service worker | Se inventariaron entradas y se revisaron los recursos. Se detectaron filtros con comillas mal formadas, carrito volátil, WhatsApp vacío, ausencia de backend e iconos y omisión de bebidas en caché. |
| 2. Arquitectura | `src/`, `scripts/`, `package.json`, `.gitignore` | Se separaron dominio, interfaz, datos y transporte. Se inicializó Git en la carpeta. El acceso al registro npm devolvió EACCES. Se eligieron módulos nativos. Compilación sin dependencias ejecutada. |
| 3. Menú | `index.html`, `src/menu.json`, `src/style.css`, `src/themes.css`, `src/theme.js`, `images/` | Se conservaron búsqueda, categorías, detalle y logo. Se agregaron 13 referencias. Pruebas de integridad de las 28 fotos, precio pendiente y tema persistente aprobadas. |
| 4. Base y autenticación | `supabase/migrations/`, `src/api.js` | Se prepararon tablas, relaciones, permisos, función de checkout, bucket y catálogo. La sesión de administrador comprueba el rol. El transporte de autenticación se probó con respuestas controladas; falta ejecución en Supabase. |
| 5. Carrito y checkout | `src/domain.js`, `src/app.js` | Se implementaron cantidades, eliminación, observaciones, revisión de recogida o domicilio y reintento idempotente. Pasaron pruebas de cálculos, disponibilidad y contrato de solicitud. |
| 6. WhatsApp | `src/domain.js`, `src/app.js` | Se construye el enlace a partir del recibo del servidor. Se verificaron identificador, productos, cantidades, importe, entrega y notas. Falta entrega manual de un mensaje al número oficial. |
| 7. Administración | `src/admin.js`, `src/api.js` | Se implementaron edición de catálogo, carga de fotos, categorías, zonas, configuración y pedidos con historial. Se verificaron los parámetros de filtro y detección de edición concurrente con respuestas controladas. Falta prueba integral con cuentas reales de prueba. |
| 8. Seguridad | `supabase/tests/checkout.sql`, `tests/` | La aplicación escapa texto editable y mantiene la sesión administrativa en memoria. Se prepararon pruebas transaccionales de permisos e integridad. Los ensayos de transporte en Node no ejecutan RLS ni PostgreSQL. |
| 9. PWA | `manifest.webmanifest`, `icons/`, `sw.js`, `scripts/build.mjs` | Se verificaron las dimensiones PNG y la precarga completa. Se ejecutó el service worker en un entorno de prueba sin red. Falta instalación física en iOS y Android. |
| 10. Despliegue | `.env.example`, `dist/`, `README.md`, `docs/` | Se sirvieron 47 recursos locales con HTTP 200. Se preparó la configuración para HTTPS. La publicación y conexión comercial siguen pendientes. |

## Evidencia local

Se ejecutaron `node scripts/build.mjs`, las pruebas con `node --test "tests/*.test.mjs"` y comprobaciones de sintaxis con `node --check`. Resultado de la suite local: 14 pruebas aprobadas. La suma de los 47 recursos de precarga fue de aproximadamente 1,92 MB sin compresión de transporte. Esa medida corresponde al tamaño de los recursos y no mide la velocidad en un teléfono.

Se intentó iniciar Chromium en modo headless. El proceso de GPU falló en el entorno restringido y no se obtuvo una sesión de navegador verificable. Quedan pendientes la interacción visual de todas las rutas, la adaptación en dispositivos, la revisión de consola en un navegador completo y la medición de rendimiento en el alojamiento final. El archivo `DESPLIEGUE.md` describe la prueba de aceptación.

La recepción de pedidos parte desactivada. Se necesitan acceso al proyecto de Supabase, un usuario administrativo y un WhatsApp oficial. Los horarios y las tarifas quedan a cargo del restaurante.