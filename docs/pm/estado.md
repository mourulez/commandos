# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar FLU-01, SOL-02 y SOL-04.1 hasta integrarlas. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-02 | implementador, Opus | `tarea/SOL-02` | el commit que apunta este encargo | 0 | Lanzada el 2026-12-23. Suyos: `brain.ts` y la reacción en `soldiers.ts`. De la revisión de SOL-01: quitar dos líneas que sobran en `decoy.ts` y probar la muerte a media ráfaga |
| FLU-01 | implementador, Opus | `tarea/FLU-01` | `f2067e6` | 1 | Copia `agent-ae15df347bdef57a3`. Revisión de los puntos 1 a 5 y del conversor: CORREGIR un solo punto (`vivos` se descuenta un tick antes que en el original: la radio que mata a un comando en su mismo tick da victoria, no derrota). Devuelta el 2026-12-23 con esa corrección, el rebase sobre SOL-01 (`SAVE_VERSION` 3) y el **punto 6** (finales por el bus: `mapViewer.ts` pasa `goals` y `gameSession.ts` emite `takeNotices()`). Después, el mismo revisor mira solo eso. Al integrar: FLU-05 (los ganchos de veto y de tick ya existen) y `CLAUDE.md` |
| SOL-04.1 | implementador, Opus | `tarea/SOL-04.1` | el commit que apunta este encargo | 0 | Investigación de SOL-04 integrada (`docs/motor/patrullas-reaccion.md`; faltan las entregas 4 a 6). Programación lanzada el 2026-12-23. Suyos: `squad.ts`, un módulo nuevo del sargento, `src/formats/entities.ts` y los `entities.json`. SOL-02, cuando empiece, tiene `brain.ts` |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| SOL-01 | `d370ea4` | Ruidos y oído. Devuelta una vez por el PM, sin contar como fallo, para seguir al original en el señuelo y el tic-tac. Revisión: INTEGRAR a la primera |
| UI-08 | `b8f0c39` | Fondo del menú en WebP, de 5155 a 984 kB. Visto bueno del usuario |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
