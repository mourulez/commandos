# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar SOL-04.1, FLU-02.1 y la investigación de SOL-07.1 hasta integrarlas. En el primer hueco, investigar VEH-08. Después de la FLU-02.1, la 02.2, que comparten ficheros. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-07.1 | investigador, Opus | `tarea/SOL-07.1` | `04739d5` | 0 | Encargada la investigación el 2026-12-23: la detención, en `docs/motor/detencion.md`. El documento lo revisa el PM. Después, programarla (Opus), y detrás SOL-04.2 |
| FLU-02.1 | implementador, Sonnet | `tarea/FLU-02.1` | `4be3962` | 0 | Terminada y rebasada (copia `agent-a316f046749e4ed63`). En revisión desde el 2026-12-23; el usuario ha dado el visto bueno a las capturas (2026-12-23): la FLU-02.2 sigue ese estilo. Al integrar: `CLAUDE.md` (menús: aviso, derrota y la victoria provisional; la misión se gana y se pierde en pantalla). Después, FLU-02.2 (logros), que sustituye `VictoryScreen.vue`, convierte `FELIZ1` a `3` y necesita el visto bueno del usuario |
| SOL-04.1 | implementador, Opus | `tarea/SOL-04.1` | `24c7818` | 0 | Programada (`8c4edba`, copia `agent-adaa575d7e9cc20bd`), sin revisar. Vuelta el 2026-12-23 para rebasar (`SAVE_VERSION`, uno más que la última integrada), conectar los gritos con el oído (`addVoice`) y seguir al original donde se apartó por una condición del PM (la marcha al empezar). Después, revisar. De aquí salieron SOL-04.7 y VEH-08 (P0: una patrulla se atasca contra el camión) |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| SOL-02 | `04739d5` | Los soldados sueltos reaccionan a lo que oyen. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 4. Su copia (`agent-a6e8e1268c1011363`) está por quitar |
| FLU-01 | `fa42d2c` | Objetivos, finales y puntuación. Una revisión fallida: `vivos` se descontaba un tick antes que en el original |
| SOL-01 | `d370ea4` | Ruidos y oído. Devuelta una vez por el PM, sin contar como fallo, para seguir al original en el señuelo y el tic-tac. Revisión: INTEGRAR a la primera |
| UI-08 | `b8f0c39` | Fondo del menú en WebP, de 5155 a 984 kB. Visto bueno del usuario |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
