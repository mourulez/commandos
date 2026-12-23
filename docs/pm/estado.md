# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** llevar FLU-02.2, SOL-04.3 y VEH-08.1 hasta integrarlas; después, VEH-08.2 y SOL-07.1, en serie. En el primer hueco que no choque, SOL-03. Orden previsto de la B: 1) SOL-01, FLU-01, FLU-03; 2) SOL-02, SOL-03, SOL-04, SOL-07 (la investigación, en cuanto haya hueco) y SOL-08, en serie las del cerebro; 3) VER-03, VER-01, VER-02, VER-10, VEH-01, NIV-01; 4) FLU-02, UI-02, FLU-04, UI-07, FLU-08, FLU-06; en los huecos, UI-04 y lo P2 y P3. El usuario aprobó la fase B el 2026-12-22: no hace falta más permiso, salvo para lo que es decisión suya. **Al terminar la B, parar.**

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| SOL-04.3 | implementador, Opus | `tarea/SOL-04.3` | `22a0783` | 0 | Terminada y rebasada (copia `agent-aed789e784865ce9e`, `SAVE_VERSION` 6). En revisión desde el 2026-12-23. Al integrar: `CLAUDE.md` (cuerpos, bajas y relevo del cabo) y SOL-08 (`calmDown` no pide refuerzos: un cabo solo de `PATR_BUNKER` se iría del mapa si SOL-07.2 llega antes). Después, en serie: VEH-08.2, SOL-07.1, SOL-04.2 y SOL-07.2 |
| FLU-02.2 | implementador, Sonnet (el de la 02.1, `a316f046749e4ed63`) | `tarea/FLU-02.2` | `4d37a3b` | 0 | Encargada el 2026-12-23, en la misma copia (`agent-a316f046749e4ed63`). Terminada (`f97c097`), con los retoques del PM. En revisión, y el usuario la ha aprobado el 2026-12-23: se integra en cuanto pase. Al integrar: `CLAUDE.md` (pantalla de logros, clave `commandos.campaign`). Antes de integrar, **enseñar capturas al usuario y esperar su visto bueno** |
| VEH-08.1 | implementador, Opus | `tarea/VEH-08.1` | `4769b97` | 0 | Encargada el 2026-12-23. Después de ella y de SOL-04.3, la VEH-08.2, que va antes que SOL-07.1 (las dos tocan `squad.ts` y `squadBrain.ts`) |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada. El 2026-12-23 el usuario decidió, como regla general, que ante la duda el juego es idéntico al original, salvo la experiencia de uso y lo que haya decidido expresamente (`CLAUDE.md`, «Fidelidad al original»). Por eso SOL-07.1 (la detención) entra en la fase B, antes de SOL-04.2.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| SOL-04.1 | `fea211a` | Las patrullas de la 1 atacan. Vuelta del PM para seguir al original en la salida; revisión: INTEGRAR a la primera. `SAVE_VERSION` 5 |
| FLU-02.1 | `4d37a3b` | Avisos y derrota, con la música de fracaso. Revisión: INTEGRAR a la primera. Visto bueno del usuario |
| SOL-02 | `04739d5` | Los soldados sueltos reaccionan a lo que oyen. Revisión: INTEGRAR a la primera. `SAVE_VERSION` 4. Su copia (`agent-a6e8e1268c1011363`) está por quitar |
| FLU-01 | `fa42d2c` | Objetivos, finales y puntuación. Una revisión fallida: `vivos` se descontaba un tick antes que en el original |
| SOL-01 | `d370ea4` | Ruidos y oído. Devuelta una vez por el PM, sin contar como fallo, para seguir al original en el señuelo y el tic-tac. Revisión: INTEGRAR a la primera |
| UI-08 | `b8f0c39` | Fondo del menú en WebP, de 5155 a 984 kB. Visto bueno del usuario |
| FLU-03 | `f6342a8` | Textos de cada misión y frases de los objetivos. Revisión: INTEGRAR a la primera. El usuario aprobó las frases el 2026-12-23 |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
