# Life Progress · sincronización, PWA y despliegue

Esta carpeta es la app completa lista para publicar en tu propio hosting y conectar a tu propio proyecto de Supabase.
Sin configurar nada, la app funciona igual pero guarda los datos solo en el navegador (sin sincronización).

```
index.html            la app (interfaz, motores de XP, niveles, rachas y estadísticas)
sync.js               cliente de sincronización con Supabase
config.js             URL y clave anónima de tu proyecto (vacío al principio)
supabase/schema.sql   tablas, seguridad (RLS) y funciones del servidor
vendor/supabase.js    supabase-js 2.45.4 incluido para que la app abra sin conexión
manifest.webmanifest, sw.js, icon-*.png   instalación como PWA y modo sin conexión
tests/engine.test.js  pruebas automáticas
```

## 1. Crear el proyecto de Supabase (gratis)

1. Entrá a supabase.com, creá un proyecto nuevo y esperá a que termine de aprovisionarse.
2. **Authentication → Sign In / Providers**: activá **Allow anonymous sign-ins**. Cada dispositivo usa un usuario anónimo; no hay correo ni contraseña.
3. **Authentication → Attack Protection**: activá CAPTCHA si querés limitar abuso de inicios anónimos (recomendado).
4. **SQL Editor**: pegá todo `supabase/schema.sql` y ejecutalo una vez.
5. **Project Settings → API**: copiá la *Project URL* y la clave *anon / publishable* dentro de `config.js`:
   ```js
   window.LP_CFG = { url: 'https://TU-PROYECTO.supabase.co', key: 'TU_CLAVE_ANON' };
   ```
   La clave anónima es pública por diseño; la protección real son las políticas RLS y las funciones del esquema.
   **Nunca** pongas la clave `service_role` en ningún archivo de esta carpeta.

## 2. Publicar la app (hosting estático con HTTPS)

Subí la carpeta tal cual a Netlify (arrastrar y soltar), Cloudflare Pages, GitHub Pages o Vercel. El service worker y la instalación como PWA exigen HTTPS (en `localhost` también funciona).
Para probar en tu computadora: `python3 -m http.server 8080` dentro de la carpeta y abrí `http://localhost:8080`.

## 3. Usarla en varios dispositivos

1. En el primer dispositivo: **Ajustes → Sincronización entre dispositivos → Crear perfil nuevo**. Aparece una **clave de recuperación** (`idPerfil:clave`). Guardala en un lugar seguro: no se vuelve a mostrar y no se puede reconstruir.
2. En ese mismo dispositivo: **Generar código de vinculación**. Vale 10 minutos y se usa una sola vez. También muestra un enlace con `#link=CODIGO` que podés convertir en QR con cualquier generador.
3. En el segundo dispositivo, abrí la app: **Ajustes → pegar el código → Vincular con código** (o abrí el enlace). **Los datos locales del segundo dispositivo se reemplazan** por los del perfil.
4. **Ver dispositivos** lista los vinculados; **Desvincular** corta el acceso de uno (sus datos locales quedan en ese aparato, pero deja de leer y escribir en el servidor).
5. Si perdés todos los dispositivos: instalá la app, pegá la clave de recuperación en el mismo campo y tocá **Recuperar perfil**.

Para instalarla como app: menú del navegador → *Instalar* / *Agregar a la pantalla de inicio*.

## Cómo funciona la sincronización

- El estado se divide en registros independientes (`goals:<id>`, `habits:<id>`, `log:<fecha>:<hábito>`, `metas:`, `notes:`, `rem:`, `sess:`, `cfg`, `order`). Dos dispositivos que editan cosas distintas no se pisan.
- Si dos dispositivos editan **el mismo registro**, gana la escritura más reciente (decide el servidor comparando marcas de tiempo, en `push_records`).
- Los borrados viajan como lápidas, así que un hábito eliminado en un dispositivo desaparece en los demás sin duplicarse.
- Sin conexión, los cambios quedan en cola en el dispositivo y se envían al volver internet. Se sincroniza cada 30 s, al volver a la pestaña y 2 s después de cada cambio.
- El cronómetro en curso, los avisos y la bandeja de recordatorios son locales de cada dispositivo.

## Límites conocidos (no se simulan)

- Las marcas de tiempo vienen del reloj de cada dispositivo: si un reloj está muy desfasado, puede ganar una edición más vieja.
- No hay tiempo real ni notificaciones push: los avisos y recordatorios solo se disparan con la app abierta. Con la app cerrada haría falta un servidor de push.
- Los datos están protegidos por RLS pero no cifrados de extremo a extremo: quien administre el proyecto de Supabase puede leerlos.
- Los códigos de vinculación tienen 40 bits, vencen a los 10 minutos y son de un solo uso; activá CAPTCHA y límites de tasa en Supabase para dificultar intentos masivos.
- Filtros de estadísticas por hábito y por categoría, y gráficos de evolución histórica de niveles y de rachas: todavía no implementados.

## Pruebas

Con Node 18 o superior: `node --test tests/engine.test.js`. Cargan el código real de `index.html` y `sync.js` y verifican fórmula de niveles, puntuaciones, integridad al editar o borrar, penalizaciones, rachas, versionado de reglas, frecuencias, metas, importación sin duplicados, renderizado de todas las vistas y sincronización entre dos dispositivos contra un servidor simulado con las mismas reglas que `schema.sql`.
Lo que no cubren: el esquema SQL contra una base de datos real. Probalo con dos navegadores distintos después de configurar tu proyecto.

## Actualizar

Reemplazá los archivos en el hosting y subí el número de versión `V` en `sw.js` (por ejemplo `lp-v2`) para que los dispositivos tomen la versión nueva.
