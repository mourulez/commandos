# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `integracion/fase-b-2`, desde `main` (`aa70712`, la versión jugable consolidada el 2026-12-24)
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** terminar VEH-01.2 y SOL-07.1 y, con las dos integradas, **consolidar** (pedido por el usuario el 2026-12-24); después, en serie, SOL-04.2, SOL-08.1, 08.2, 08.3 y SOL-07.2 (todas tocan las patrullas), y en paralelo VER-01.1 a 01.3, VER-16 y VEH-01.3. En los huecos que no choquen, UI-01. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-07.1 | revisor, Opus | `tarea/SOL-07.1` | `475df82` | 0 | Terminada en `1e65c93` por `ae0f8ff9897ea01c3` (copia `agent-ae0f8ff9897ea01c3`); en revisión desde el 2026-12-24. No repitió la suite entera tras cambiar tres tests |
| VEH-01.2 | implementador, Opus | `tarea/VEH-01.2` | `254a983` | 1 | Devuelta por el revisor (`ae0b7f2bf92225698`) en `20e88f4`: un camión parado contra un elemento del CHOQ conserva el paso y mata a quien lo toca (`walking/physics.ts:118`); en el original, no. La corrige `ac580c1ef0aef0a55` (copia `agent-ac580c1ef0aef0a55`) |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| UI-02 | `a9c4187` | «Mapa y objetivos», aprobada por el usuario sin caja ni barra. Una revisión fallida (tabletas, `vh`, «adelante»); la segunda, corta, la hizo el PM para cerrar la versión |
| VER-01 (documento) | `ab14600` | `mirilla.md`, revisado por el PM. Partida en tres; sale una tarea nueva, VER-16 (el camión tapa) |
| VEH-08.2 | `7538658` | Las patrullas salen de los atascos. Revisión: solo documentos por corregir (del PM). `SAVE_VERSION` 9 |
| VER-03 | `035a45c` | Botiquín. Una revisión fallida: curaba a los alemanes. Con los muertos, como el original |
| FLU-04 | `3b83574` | «Jugar misión», aprobada por el usuario. Una revisión fallida: Enter abría otra misión que la iluminada |
| UI-04 | `4cc7299` | 33 sonidos convertidos, sin conectar. Revisión: INTEGRAR a la primera |
| VEH-08.1 | `3da37e4` | Vehículos sólidos que empujan, con VEH-01.1. Una revisión fallida: no apartaba, y no se podía subir a la balsa desde algunos sitios. `SAVE_VERSION` 8 |
| SOL-08 (documento) | `d67b2c3` | `guarnicion.md`, revisado por el PM. Partida en tres: en casa y salir, crear patrullas en marcha, refuerzos |
| SOL-03 | `ca87518` | Alarma general. Revisión: INTEGRAR a la primera; confirmó que la 1 no la tiene. `SAVE_VERSION` 7 |
| SOL-04.3 | `94df9c3` | Cuerpos, bajas y relevo del cabo. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 6 |
