# Despliegue

## 1. Preparar Supabase

Usa un proyecto Supabase del restaurante. En el editor SQL del proyecto ejecuta, en orden, `supabase/migrations/001_restaurant.sql`, `supabase/migrations/002_menu.sql`, `supabase/migrations/003_updated_menu.sql` y `supabase/migrations/004_cash_register.sql`. Las primeras dos migraciones están diseñadas para una instalación nueva y se aplican una sola vez. La tercera actualiza el menú de diciembre de 2026 a 30 productos y siete categorías visibles, conservando el historial de pedidos. La cuarta crea la caja diaria, las ventas, sus líneas, los movimientos y las operaciones protegidas del punto de venta. Cada archivo tiene su propia transacción. Si usas la CLI de Supabase, enlaza el proyecto correspondiente y aplica las migraciones con `supabase db push`.

La primera migración crea las tablas públicas, el historial, los índices, las políticas RLS, el procedimiento de pedido y el bucket público de fotografías `restaurant-media`. Los archivos subidos se almacenan bajo nombres aleatorios, con un máximo de 3 MB. La segunda importa los 28 productos, cinco categorías y la configuración inicial con recepción desactivada. Las tablas y funciones de `public` deben estar disponibles mediante la Data API del proyecto.

En Authentication crea un usuario del personal con correo confirmado y contraseña propia. Desactiva el alta pública si solo se usarán cuentas de personal. Copia el UUID de ese usuario y asígnale el rol desde el editor SQL de confianza.

```sql
insert into public.profiles(id, role)
values ('UUID-DEL-USUARIO'::uuid, 'admin');
```

Para revocar el acceso elimina esa fila en `profiles`. La base de datos comprueba el perfil también en las escrituras. Las cuentas de clientes no son necesarias.

## 2. Configurar el frontend

Copia `.env.example` a `.env` en la raíz. Completa `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` con los datos públicos del proyecto. Se admite también la clave legada con rol `anon`. La compilación rechaza claves secretas y JWT con otro rol.

```powershell
node --env-file-if-exists=.env scripts/build.mjs
node --test "tests/*.test.mjs"
```

El código lee esos valores al construir `dist/src/config.js`. Vuelve a compilar tras cambiarlos. Los tokens de sesión del administrador permanecen en memoria y al recargar deberá volver a identificarse.

## 3. Publicar por HTTPS

Configura el alojamiento estático para publicar únicamente el contenido de `dist/`. Sirve la aplicación y el service worker bajo el mismo origen y directorio. Las rutas usan fragmentos, por ejemplo `/#admin/pedidos`. Los enlaces internos también admiten un subdirectorio. Sirve `sw.js` e `index.html` con revalidación, JavaScript como `text/javascript` y el manifiesto como `application/manifest+json`. Conserva HTTPS para instalación y almacenamiento seguro. El servidor local incluido está limitado a la interfaz de loopback.

## 4. Activar pedidos

Entra a Administración con la cuenta autorizada. Configura el WhatsApp real con código de país, los horarios, los métodos de entrega y, para domicilio, las zonas con su tarifa. Activa **Recibir pedidos**. Valida el flujo primero en un proyecto de pruebas.

El checkout crea un pedido pendiente en la base. Tras recibir el identificador se ofrece el enlace oficial `wa.me` con el resumen. El cliente debe pulsar **Enviar** en WhatsApp. Esta versión usa Click to Chat, sin envío automático mediante Cloud API ni seguimiento de entrega de mensajes.

## 5. Verificar la publicación

1. En una base desechable ejecuta `supabase/tests/checkout.sql` después de las migraciones. El archivo termina con rollback.
2. En el sitio HTTPS de pruebas registra una recogida y una entrega. Contrasta el recibo, las líneas y la tarifa con el panel. Cambia un precio entre revisión y confirmación para verificar el aviso.
3. Prueba una cuenta autorizada y otra sin perfil. Con la autorizada sustituye una foto, edita disponibilidad y cambia un pedido de estado. Filtra la fecha según el horario dominicano.
4. En Android abre el sitio en un navegador compatible y selecciona **Instalar aplicación** o **Añadir a pantalla principal**. En Safari de iPhone usa **Compartir → Añadir a pantalla de inicio**. Abre el icono y verifica la ventana independiente.
5. Carga primero el menú conectado, espera la activación del service worker y abre de nuevo sin conexión. Comprueba el aviso, las fotos visitadas y el bloqueo del envío. En herramientas de desarrollo revisa consola, manifiesto, caché y red. Mide rendimiento sobre el dominio final y una conexión móvil.
