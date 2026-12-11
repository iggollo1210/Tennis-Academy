# APK de Android de «Gastos de casa»

Esta carpeta crea una app de Android que **abre la web publicada** de Gastos de casa
(`https://iggollo1210.github.io/Tennis-Academy/finanzas/`) a pantalla completa.
Es una *Trusted Web Activity* (TWA): usa Chrome del móvil por dentro. Si el móvil no
tiene Chrome, la app se abre igualmente dentro de un visor web (WebView).

Los datos no van dentro del APK: siguen en tu Supabase. El APK no lleva ninguna clave.

## 1. Antes de instalar el APK

La app solo funciona cuando la web ya está publicada en GitHub Pages
(la rama con la versión «nube» fusionada en `main` y `shared/config.js` rellenado).

## 2. Quitar la barra de dirección (assetlinks.json)

Para que Chrome muestre la app sin la barra con la dirección web, el dominio tiene que
«reconocer» el APK. Eso se hace con el archivo `para-github-pages/.well-known/assetlinks.json`.

Debe quedar publicado exactamente en:
`https://iggollo1210.github.io/.well-known/assetlinks.json`
(en la **raíz** del dominio, no dentro de `/Tennis-Academy/`).

Pasos:
1. En GitHub crea (si no existe) un repositorio llamado exactamente `iggollo1210.github.io`.
2. Sube a ese repositorio la carpeta `.well-known` con `assetlinks.json` dentro
   y también el archivo vacío `.nojekyll` (sin él, GitHub Pages ignora las carpetas que empiezan por punto).
3. En ese repositorio: Settings → Pages → Branch `main` → Save.
4. Espera 2 minutos y abre la dirección de arriba en el navegador: debe verse el texto JSON.

Si no lo haces, la app funciona igual, pero con una barra fina arriba que muestra la dirección.

## 3. Instalar el APK en el Android

1. Pasa `GastosDeCasa-depuracion.apk` al móvil (por ejemplo, desde Google Drive o por cable).
2. Ábrelo. Android pedirá permitir «Instalar apps desconocidas» para esa app (Drive, Archivos…). Acéptalo solo para esto.
3. Pulsa Instalar. Aparecerá el icono «Gastos de casa».

## 4. Clave de firma

- El APK está firmado con una **clave de depuración** (`firma/depuracion.keystore`, contraseña estándar `android`).
  Sirve para instalarlo tú; **no** sirve para Google Play.
- Guarda ese archivo (`depuracion.keystore`) en un sitio seguro fuera de GitHub
  (está en `.gitignore`). Si lo pierdes, la siguiente versión del APK tendrá otra huella:
  tendrías que desinstalar la app y actualizar `assetlinks.json`.
- Huella SHA-256 de la clave actual:
  `2D:72:A5:38:3B:06:07:94:A3:1D:D7:BB:FA:B3:C2:CB:16:A9:42:13:DB:6B:A9:EF:EE:6D:06:2B:A5:D9:FF:F7`

### Firma de verdad (solo si algún día quieres Google Play)

En un ordenador con Java, en una terminal (la contraseña la escribes tú, nunca en el código):

```bash
keytool -genkeypair -v -keystore gastos-release.jks -alias gastos -keyalg RSA -keysize 2048 -validity 10000
```

- Guarda `gastos-release.jks` y su contraseña en un gestor de contraseñas y en una copia
  de seguridad (USB, nube privada). **Nunca** en GitHub. Si se pierde, no se puede actualizar la app.
- Para compilar firmado, define las variables `GASTOS_KEYSTORE` (ruta al .jks),
  `GASTOS_KEYSTORE_PASS` y `GASTOS_KEY_ALIAS=gastos`, y ejecuta `./gradlew assembleRelease`.
- Saca la nueva huella con `./huella.sh gastos-release.jks TU_CONTRASEÑA gastos` y
  añádela a `assetlinks.json` (se pueden poner varias huellas en la lista).

## 5. Volver a compilar (técnico)

Necesita Java 17+ y el SDK de Android (`local.properties` con `sdk.dir=...`).

```bash
./gradlew assembleDebug
```

El APK sale en `app/build/outputs/apk/debug/app-debug.apk`.

Para otra persona u otra web: cambia `twaHost`, `twaPath` y `appId` en `gradle.properties`,
usa su propia clave y su propio `assetlinks.json`.
