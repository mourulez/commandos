# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `integracion/fase-b-3`, desde `main` (`4089892`). Lo anterior se consolidó en `main` el 2026-12-24 (segunda versión, con el atropello y el comando detenido)
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** VER-01.1 y 01.2, lo último de esta sesión (pedido por el usuario el 2026-12-24): enseñarle la lente y publicar otra versión. Después, en serie, SOL-04.2, SOL-08.1, 08.2, 08.3 y SOL-07.2 (todas tocan las patrullas), y en paralelo VER-01.1 a 01.3, VER-16, VER-17, VEH-01.3 y VEH-01.5. En los huecos que no choquen, UI-01. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| VER-01.1 | revisor, Opus | `tarea/VER-01.1` | `5ad42a8` | 0 | Terminada en `04e5839` por `aed676ba412a24a04` (copia `agent-aed676ba412a24a04`); en revisión desde el 2026-12-24 |
| VER-01.2 | implementador, Opus | `tarea/VER-01.2` | `5ad42a8` | 0 | La lente y el gesto (diseño del usuario, `mirilla.md` §3.1; roja no dispara). La hace `a551290cff4d811f2` (copia `agent-a551290cff4d811f2`); rebasa sobre VER-01.1 |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| VEH-01.2 | `2541401` | El atropello. Una revisión fallida: el camión parado contra un tronco mataba. Suite entera sobre SOL-07.1: 1507 pasan, 4 omitidos |
| SOL-07.1 | `cc0a957` | El comando detenido y el hostil. Revisión: INTEGRAR a la primera, con la suite entera. `SAVE_VERSION` 10 |
| UI-02 | `a9c4187` | «Mapa y objetivos», aprobada por el usuario sin caja ni barra. Una revisión fallida (tabletas, `vh`, «adelante»); la segunda, corta, la hizo el PM para cerrar la versión |
| VER-01 (documento) | `ab14600` | `mirilla.md`, revisado por el PM. Partida en tres; sale una tarea nueva, VER-16 (el camión tapa) |
| VEH-08.2 | `7538658` | Las patrullas salen de los atascos. Revisión: solo documentos por corregir (del PM). `SAVE_VERSION` 9 |
| VER-03 | `035a45c` | Botiquín. Una revisión fallida: curaba a los alemanes. Con los muertos, como el original |
| FLU-04 | `3b83574` | «Jugar misión», aprobada por el usuario. Una revisión fallida: Enter abría otra misión que la iluminada |
| UI-04 | `4cc7299` | 33 sonidos convertidos, sin conectar. Revisión: INTEGRAR a la primera |
| VEH-08.1 | `3da37e4` | Vehículos sólidos que empujan, con VEH-01.1. Una revisión fallida: no apartaba, y no se podía subir a la balsa desde algunos sitios. `SAVE_VERSION` 8 |
| SOL-08 (documento) | `d67b2c3` | `guarnicion.md`, revisado por el PM. Partida en tres: en casa y salir, crear patrullas en marcha, refuerzos |
