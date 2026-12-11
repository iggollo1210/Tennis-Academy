# Instalador de «Gastos de casa» para otra persona

Genera `Instalar-Gastos-de-casa.html`: una sola página que la otra persona abre en su ordenador.
Con una llave (token) de GitHub que crea ella misma, la página crea su repositorio, sube la app
**solo en el móvil** (sin Supabase ni usuarios), activa GitHub Pages y le da el enlace.

- La app que mete es la versión local de `finanzas/` (versión 8, la de `main` antes de la nube).
- La llave solo se usa en el navegador contra api.github.com; no se guarda.

Regenerar (técnico):

```bash
git archive origin/main finanzas | tar -x -C /tmp/app
node instalador-amigo/generar.cjs /tmp/app/finanzas instalador-amigo/plantilla.html Instalar-Gastos-de-casa.html
```
