# Academia de tenis: IG Tennis, Horas IG y Gastos de casa

Tres apps web instalables (PWA) en HTML + JavaScript puro, publicadas con GitHub Pages:

| App | Carpeta | Para qué sirve |
|---|---|---|
| **IG Tennis** | raíz (`index.html`) | Cobros de alumnos de tenis y pádel |
| **Horas IG** | `horas/` | Horas de entrenadores, series semanales y pagos |
| **Gastos de casa** | `finanzas/` | Gastos fijos e imprevistos de la casa |

A partir de esta versión los datos **ya no viven solo en el móvil**: se guardan en una base de datos
de **Supabase** (plan gratuito) y se ven igual desde cualquier dispositivo, tras iniciar sesión.

---

## 1. Qué ha cambiado (resumen)

- **Datos en Supabase (PostgreSQL)**, tablas separadas por app (`cobros_*`, `horas_*`, `casa_*`) en un único proyecto.
- **Login con correo y contraseña.** Sin registro público: las cuentas las creas tú a mano.
- **Seguridad por usuario (RLS):** cada usuario solo puede ver y modificar sus propios datos. Sin sesión no se ve nada.
- **Un cambio no se muestra como guardado hasta que el servidor lo confirma.** Si falla o no hay conexión,
  se avisa y **no se cambia nada** (no hay modo sin conexión complejo).
- **Horas IG: histórico de precios por hora.** Cada turno se paga con el precio vigente en su fecha.
  Cambiar el precio desde una fecha no altera los meses anteriores.
- **Service workers separados:** actualizar una app ya no borra la caché de las otras dos.
- **Tests automáticos** (lógica, migración, seguridad sobre un Postgres real en memoria, service workers).
- Diseño y funciones se mantienen igual. Lo nuevo en pantalla: login, "Cargando…/Guardando…",
  aviso sin conexión, "Cerrar sesión" y "Importar datos antiguos de este móvil" en el menú de cada app.

---

## 2. Qué necesitas

- Un correo electrónico (para la cuenta de Supabase).
- Tu cuenta de GitHub, con este repositorio (ya la tienes).
- Un ordenador. Para probar en local basta con tener **Python** (viene en Mac/Linux; en Windows instálalo desde python.org). Es opcional.

> **No hace falta saber programar.** Sigue los pasos en orden. Cada paso dice dónde pulsar.

---

## 3. Crear el proyecto en Supabase

### 3.1 Crear la cuenta
1. Entra en **https://supabase.com** y pulsa **Start your project** / **Sign up**.
2. Regístrate con tu correo (o con GitHub). Confirma el correo si te lo piden.

### 3.2 Crear el proyecto
1. Pulsa **New project** (si te pide una "organización", crea una con tu nombre; elige el plan **Free**).
2. Rellena:
   - **Name:** `academia` (el que quieras).
   - **Database password:** pulsa *Generate a password* y **guárdala en tu gestor de contraseñas**. No la vas a pegar en ninguna app.
   - **Region:** elige una de Europa, p. ej. **Central EU (Frankfurt)** (o *West EU (Ireland)*).
3. Pulsa **Create new project** y espera 1–2 minutos.

### 3.3 Crear las tablas (una sola vez)
1. En el menú de la izquierda abre **SQL Editor** → **New query**.
2. Abre en GitHub el archivo **`supabase/schema_completo.sql`** de este repositorio, pulsa **Raw**, selecciona todo (Ctrl+A / Cmd+A), copia (Ctrl+C) y **pégalo** en el editor de Supabase.
3. Pulsa **Run**. Debe salir *Success. No rows returned*.
   - Si lo ejecutas dos veces dará error ("already exists"): es normal, ya estaba creado. No borra datos.
   - Los mismos cambios, por partes y versionados, están en `supabase/migrations/` (para futuras actualizaciones, ver sección 10).
4. Comprueba la seguridad: nueva query, pega `supabase/comprobar_seguridad.sql` y **Run**.
   Todas las tablas deben salir con `rls_activado = true` y `politicas = 4`, y la segunda consulta debe salir **vacía**.

### 3.4 Desactivar el registro público (importante)
1. Menú **Authentication** → **Sign In / Providers** (en algunas versiones: *Providers* o *Settings*).
2. Desactiva **Allow new users to sign up** (registro de nuevos usuarios) y guarda.
3. Así nadie puede crearse una cuenta: solo las que añadas tú.

### 3.5 Crear tu usuario
1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Escribe tu correo y una contraseña **larga y única** (guárdala en tu gestor).
3. Marca **Auto Confirm User** y pulsa **Create user**.
4. Si más adelante quieres una segunda cuenta (p. ej. otra persona), repite el paso: **cada cuenta ve solo sus propios datos**.

### 3.6 Copiar la URL y la clave pública
1. **Project Settings** (rueda dentada) → **API Keys** (o **API**).
2. Copia **Project URL** (`https://xxxxxxxx.supabase.co`).
3. Copia la clave **Publishable key** (empieza por `sb_publishable_`).
   - Si tu panel solo muestra la antigua *anon public key*, también vale.
4. ⚠️ **Nunca** uses ni pegues la clave **secret** / **service_role**. Esa clave da acceso total y **no debe estar jamás en GitHub ni en las apps**.

### 3.7 Pegarlas en las apps
1. En GitHub abre **`shared/config.js`** y pulsa el lápiz (editar).
2. Sustituye:
   ```js
   export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
   export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...';
   ```
3. Guarda el cambio. Ese archivo lo usan las tres apps. Es seguro que sea público: la protección real son el login y las reglas RLS.

---

## 4. Probar en tu ordenador (opcional)

Las apps usan módulos de JavaScript, así que **no funcionan abriendo el archivo con doble clic**; hay que servirlas:

```bash
cd carpeta-del-repositorio
python3 -m http.server 8000      # en Windows: py -m http.server 8000
```
Abre `http://localhost:8000/` (IG Tennis), `http://localhost:8000/horas/` y `http://localhost:8000/finanzas/`.

---

## 5. Publicar en GitHub Pages

Estos cambios están en una **rama nueva** (`supabase-migration`); `main` no se ha tocado y **nada se publica solo**.

1. Termina el paso 3.7 **en la rama** `supabase-migration` (edita `shared/config.js` seleccionando esa rama arriba a la izquierda).
2. En GitHub: **Pull requests → New pull request** (base `main`, comparar `supabase-migration`). Revisa los cambios.
3. Cuando estés conforme: **Merge pull request**. GitHub Pages publicará en 1–2 minutos.
4. Si quieres probar antes sin tocar `main`, puedes hacer pruebas en local (sección 4).

Después de publicar, abre cada app con `?v=1` al final de la dirección una vez para evitar la caché antigua,
por ejemplo `https://TU-USUARIO.github.io/Tennis-Academy/?v=1`. Si ya tenías la app instalada en el móvil,
ábrela y recarga (o ciérrala del todo y vuelve a abrirla) para que descargue la nueva versión.

---

## 6. Pasar tus datos actuales (los del móvil) a Supabase

Tus datos antiguos están en el almacenamiento del navegador **de ese móvil**. Para pasarlos:

1. En **ese mismo móvil** y **el mismo navegador/app instalada** donde los usabas, abre la app nueva.
2. Inicia sesión con tu correo y contraseña.
3. Como tu cuenta está vacía, la app dirá **"Datos encontrados en este móvil"**. Pulsa **Importar**.
4. Repite con cada una de las tres apps (cada una importa lo suyo).
5. Comprueba que las cifras coinciden con lo que veías antes (meses cobrados, horas, gastos).

Detalles importantes:
- **No se borra nada del móvil.** Los datos antiguos siguen ahí como respaldo. Si más adelante quieres re-importar, usa
  el menú → **Importar datos antiguos de este móvil** (⚠️ sustituye lo que haya en la nube).
- Alternativa si perdiste los datos del móvil: usa tu **copia .json** antigua en el menú → **Restaurar una copia**; el formato antiguo se acepta.
- **Horas IG y precios por hora:** antes cada entrenador tenía un único precio. Al importar, ese precio se usa como **precio inicial**
  (desde la fecha más antigua de sus turnos). **No se conocen los precios anteriores**, así que si el precio cambió en el pasado,
  entra en ☰ → entrenador y registra el precio correcto **desde su fecha**. La app te avisa de esto al importar.
- **Gastos de casa:** el **PIN** sigue siendo local de cada dispositivo (no se sube a la nube).
- Si algún dato antiguo era inválido (p. ej. un turno con la hora de fin anterior a la de inicio), se omite y la app te avisa.

---

## 7. Copias de seguridad

Cada app tiene en su menú: **Guardar copia en un archivo** (`.json`) y **Restaurar una copia**.

- **Haz una copia al mes** (la app te lo recuerda) y guárdala en iCloud/Drive.
- **Restaurar** sustituye todos los datos de esa app por los del archivo, en una sola operación (o se guarda todo, o nada).
- Las copias de las versiones antiguas también se pueden restaurar.
- El plan gratuito de Supabase **no incluye copias automáticas descargables**. Por eso conviene tu copia mensual.
  También puedes exportar tablas a CSV desde **Table Editor** (botón *Export*).
- ⚠️ En el plan gratuito, Supabase **pausa los proyectos tras ~1 semana sin actividad** (consulta su política actual).
  Basta con abrir cualquiera de las apps de vez en cuando. Si se pausa, entra en el panel y pulsa **Restore project**; los datos no se pierden.

---

## 8. Cómo está protegido (explicación corta)

- La app solo lleva la **clave pública**. Con ella, sin iniciar sesión, **no se puede leer ni escribir nada**.
- Cada tabla tiene **RLS** (seguridad a nivel de fila): un usuario solo puede leer, crear, modificar y borrar filas con su propio `user_id`.
- Las relaciones entre tablas incluyen `user_id`, así que **no se puede colgar un registro propio de datos de otra cuenta**.
- Los cambios se envían a una función de la base de datos (`apply_changes`) que los aplica **en una sola transacción**:
  o se guarda todo o no se guarda nada. La función respeta RLS y solo acepta las tablas de la lista.
- Los **service workers** no guardan nunca respuestas de login ni de datos (Supabase está en otro dominio y no pasa por ellos).

---

## 8b. Face ID / Touch ID

En el menú de cada app (**Cuenta**) hay **Activar bloqueo con Face ID** (solo aparece si el dispositivo lo permite).

- Al activarlo en un dispositivo, las tres apps piden Face ID al abrirlas y al volver tras más de 1 minuto en segundo plano.
- Es un bloqueo **local de ese dispositivo** (WebAuthn): la contraseña de Supabase sigue siendo el acceso real. Si falla Face ID, pulsa *Entrar con contraseña* (cierra sesión y pide la contraseña).
- Se activa una vez por dispositivo y vale para las tres apps (mismo dominio). Puedes desactivarlo desde el mismo botón.
- Gastos de casa conserva además su PIN opcional.

---

## 9. Precios por hora con histórico (Horas IG)

- En ☰ → entrenador: cambia el precio e indica **"vale desde el día"**. Los meses anteriores no cambian.
- Cada turno se paga con el precio vigente **en la fecha del turno**, también en series semanales y excepciones.
- Ejemplo: 40 h en enero a 15 €/h y febrero a 20 €/h → enero sigue en **600 €** y febrero sale **800 €** (está en los tests).
- Para corregir un precio mal puesto, vuelve a introducirlo con la **misma fecha**.

---

## 10. Para desarrolladores / mantenimiento

```
index.html, sw.js, manifest…     IG Tennis (cobros)
horas/…                          Horas IG
finanzas/…                       Gastos de casa
shared/config.js                 URL y clave pública de Supabase
shared/supabase-client.js        cliente de Supabase
shared/auth-ui.js                login, "Guardando…", aviso sin conexión, diálogos
shared/store.js                  carga/guardado confirmado (diff + transacción)
shared/vendor/supabase.js        librería oficial supabase-js 2.45.4 (copia local)
data/*.js                        lógica pura y conversión datos⇄tablas de cada app
supabase/migrations/*.sql        migraciones versionadas (tablas, índices, RLS, apply_changes)
supabase/schema_completo.sql     las mismas migraciones en un archivo
supabase/comprobar_seguridad.sql comprobación en el panel de Supabase
tests/                           tests automáticos
```

**Tests** (necesitan Node 22+):
```bash
npm install
npm test            # 54 tests: lógica, migración, RLS sobre Postgres real (PGlite), service workers
```
Prueba en navegador con una base simulada (opcional, necesita Playwright): `node tests/e2e/run.cjs`.

**Actualizar la base en el futuro:** añade un archivo nuevo `supabase/migrations/AAAAMMDDHHMMSS_descripcion.sql`
(no edites los anteriores), pruébalo y ejecútalo en SQL Editor. Las migraciones no borran datos.

**Si cambias una app:** sube el número de versión en su `sw.js` (`VERSION`) para forzar la actualización; solo afecta a esa app.

---

## 11. Problemas frecuentes

| Síntoma | Qué hacer |
|---|---|
| "Falta conectar la app con tu base de datos" | Completa `shared/config.js` (paso 3.7). |
| "Correo o contraseña incorrectos" | Revisa el usuario en Authentication → Users; restablece la contraseña desde ahí. |
| "No se pudieron cargar los datos" | Comprueba internet; pulsa **Reintentar**. Si el proyecto estuvo parado, restáuralo en el panel. |
| "No se pudo guardar… No se ha cambiado nada" | Hubo un fallo de red o del servidor. Repite la acción. |
| Sigo viendo la versión antigua | Abre con `?v=2` al final, o cierra del todo la app y vuélvela a abrir. Mira el número de versión al final del menú. |
| Veo la pantalla en blanco al abrir el HTML con doble clic | Hay que servirlo (sección 4) o usar la dirección de GitHub Pages. |
