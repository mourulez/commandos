# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar SOL-01 y FLU-01 (programación) hasta integrarlas. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-01 | implementador, Sonnet | `tarea/SOL-01` | `18dbd12` | 0 | Terminada, con los dos ruidos como en el original, y rebasada (copia `agent-a7ee82063e813c0b0`). En revisión desde el 2026-12-23. Al integrar: corregir en `to-do.md` el `DCOY` y el `TKTK` (VER-09, la bomba y SOL-01) y la frase del oído en `CLAUDE.md`; avisar a FLU-01 para su punto 6. Sube `SAVE_VERSION` a 2: FLU-01 pasa a 3 |
| FLU-01 | implementador, Opus | `tarea/FLU-01` | `f2067e6` | 0 | Puntos 1 a 5 y el conversor, hechos (`a246a65`, copia `agent-ae15df347bdef57a3`); esa parte, en revisión desde el 2026-12-23. **Falta el punto 6** (finales por el bus: `mapViewer.ts` pasa `goals` y `gameSession.ts` emite `takeNotices()`), cuando SOL-01 esté integrada: rebasar, `SAVE_VERSION` a 3 y avisarle. Después, el mismo revisor mira solo eso. Al integrar: FLU-05 (los ganchos de veto y de tick ya existen) y `CLAUDE.md` |
| SOL-04.1 | implementador, Opus | `tarea/SOL-04.1` | el commit que apunta este encargo | 0 | Investigación de SOL-04 integrada (`docs/motor/patrullas-reaccion.md`; faltan las entregas 4 a 6). Programación lanzada el 2026-12-23. Suyos: `squad.ts`, un módulo nuevo del sargento, `src/formats/entities.ts` y los `entities.json`. SOL-02, cuando empiece, tiene `brain.ts` |
| UI-08 | ninguno | `tarea/UI-08` | `24c7818` | 0 | El usuario aprobó la calidad 100 el 2026-12-23. Rebasada (`447a9be`); pasando las comprobaciones para integrar |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
