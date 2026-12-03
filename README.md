# ALA MARIOS SFM

Menú y sistema de pedidos para San Francisco de Macorís. La portada conserva el logo y las fotografías del proyecto original. El cliente puede consultar 28 productos, filtrar por categoría, buscar, consultar detalles, preparar su carrito y revisar el pedido. La aplicación abre en negro y recuerda la selección **Oscuro** o **Claro**.

## Probar en esta computadora

Requiere Node.js 22.13 o superior. Desde la carpeta del proyecto ejecuta lo siguiente.

```powershell
node --env-file-if-exists=.env scripts/build.mjs
node scripts/serve.mjs
```

Abre **http://127.0.0.1:4173/**. El servidor solo expone el directorio de distribución. El archivo HTML abierto directamente desde el explorador de archivos carece del contexto HTTP necesario. Si el servidor ya está en ejecución, basta con recompilar y recargar la pestaña.

Sin configuración externa funcionan el catálogo, la búsqueda, el carrito persistente, el resumen, los temas y la consulta sin conexión tras una primera carga. La creación de pedidos usa una transacción de Supabase. El botón de confirmación se habilita cuando la configuración comercial y la conexión lo permiten.

## Configuración y operación

- [Despliegue, credenciales públicas, migraciones e instalación PWA](docs/DESPLIEGUE.md)
- [Manual del restaurante](docs/ADMINISTRACION.md)
- [Auditoría, cambios por fase y alcance de las pruebas](docs/FASES.md)
- [Procedencia de las referencias fotográficas](docs/FOTOGRAFIAS.md)

## Estructura

| Ubicación | Responsabilidad |
| --- | --- |
| `index.html`, `src/app.js` | Portada, rutas, búsqueda, carrito, checkout y recibo |
| `src/admin.js` | Administración protegida, catálogo, zonas, estados e historial |
| `src/domain.js`, `src/api.js` | Cálculos, validaciones de interfaz y cliente de Auth, REST, RPC y Storage |
| `src/menu.json`, `images/`, `icons/` | Catálogo inicial, fotos y recursos de instalación |
| `src/style.css`, `src/themes.css`, `src/theme.js` | Diseño adaptable y preferencia de apariencia |
| `supabase/migrations/`, `supabase/tests/` | Esquema, datos de partida y pruebas SQL |
| `scripts/`, `tests/` | Compilación, servidor local y pruebas con Node |
| `dist/` | Archivos públicos producidos por la compilación |

La aplicación usa módulos JavaScript y CSS nativos. La elección permite construir y probar en este equipo, cuyo acceso al registro npm está restringido. La interfaz consume las APIs de Supabase directamente. La clave publicable es la única credencial de proyecto que recibe el navegador.

## Validación

```powershell
node --env-file-if-exists=.env scripts/build.mjs
node --test "tests/*.test.mjs"
```

La prueba SQL está preparada para una base Supabase desechable con las dos migraciones aplicadas. Consulta el informe de fases para conocer cuáles verificaciones se ejecutaron.

## Evolución

Las líneas guardan el nombre y precio en el momento de la compra. Los cambios de catálogo conservan el historial. Para añadir descuentos o pagos, amplía la transacción de pedidos con el cálculo y la verificación del servidor. El identificador estable del pedido permite enlazar cobros o notificaciones posteriormente. Para varias sucursales, incorpora su identificador en el catálogo, la configuración, las zonas y los permisos antes de habilitarlas.

El ZIP original queda en la carpeta como referencia histórica. Las instrucciones de esta versión están en este README.