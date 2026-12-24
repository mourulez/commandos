# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar SOL-07.1, UI-02 y VEH-01.2 hasta integrarlas; después, en serie, SOL-04.2, SOL-08.1, 08.2, 08.3 y SOL-07.2 (todas tocan las patrullas), y en paralelo VER-01.1 a 01.3, VER-16 y VEH-01.3. En los huecos que no choquen, UI-01. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-07.1 | implementador, Opus | `tarea/SOL-07.1` | `dcf4301` | 0 | **Aparcada a medias** el 2026-12-24 por el límite de uso y para cerrar la versión: un solo commit `wip`, sin comprobar, copia `agent-ae0f8ff9897ea01c3`. Al volver: otro implementador que continúe la rama, con el encargo de `to-do.md`; confirmar la vista de la lancha sobre la balsa antes de tocar `aboard`. La siguiente `SAVE_VERSION` es la 10 |
| UI-02 | implementador, Sonnet | `tarea/UI-02` | el de este apunte | 1 | Terminada (`7e87adc`, copia `agent-a415cb302e7b23c08`), con los retoques del PM (`minimap.webp`; `convert:mission` pide ahora FFmpeg). Aprobada por el usuario el 2026-12-24, sin caja negra ni barra de desplazamiento. Revisión 1: CORREGIR (el título se sale en tabletas, `100vh`, «adelante» del navegador). En manos de `a415cb302e7b23c08`; después, segunda revisión, y entra en la versión que se consolida. Al integrar: `CLAUDE.md` («Menús», opciones de la pausa y sus dos columnas en pantallas bajas; regla 8, `ui:map-positions` y `engine:map-positions`; «Estructura», `MapScreen.vue`) |
| VEH-01.2 | implementador, Opus | `tarea/VEH-01.2` | `5273e9c` | 0 | **Aparcada casi terminada** el 2026-12-24 (`7d7fd42`, 4 commits, copia `agent-ac580c1ef0aef0a55`): faltaban su pasada de tests y el informe. Al volver: rebasar, las cuatro comprobaciones y a revisar |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| VER-01 (documento) | `ab14600` | `mirilla.md`, revisado por el PM. Partida en tres; sale una tarea nueva, VER-16 (el camión tapa) |
| VEH-08.2 | `7538658` | Las patrullas salen de los atascos. Revisión: solo documentos por corregir (del PM). `SAVE_VERSION` 9 |
| VER-03 | `035a45c` | Botiquín. Una revisión fallida: curaba a los alemanes. Con los muertos, como el original |
| FLU-04 | `3b83574` | «Jugar misión», aprobada por el usuario. Una revisión fallida: Enter abría otra misión que la iluminada |
| UI-04 | `4cc7299` | 33 sonidos convertidos, sin conectar. Revisión: INTEGRAR a la primera |
| VEH-08.1 | `3da37e4` | Vehículos sólidos que empujan, con VEH-01.1. Una revisión fallida: no apartaba, y no se podía subir a la balsa desde algunos sitios. `SAVE_VERSION` 8 |
| SOL-08 (documento) | `d67b2c3` | `guarnicion.md`, revisado por el PM. Partida en tres: en casa y salir, crear patrullas en marcha, refuerzos |
| SOL-03 | `ca87518` | Alarma general. Revisión: INTEGRAR a la primera; confirmó que la 1 no la tiene. `SAVE_VERSION` 7 |
| SOL-04.3 | `94df9c3` | Cuerpos, bajas y relevo del cabo. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 6 |
| FLU-02.2 | `88fb14f` | Pantalla de logros, con los méritos guardados. Vuelta del PM por el aspecto; revisión: INTEGRAR a la primera. Aprobada por el usuario |
