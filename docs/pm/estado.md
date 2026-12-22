# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** A, en marcha
- **Siguiente paso:** esperar a BASE-01, BASE-03 y BASE-04; pasar cada una al revisor e integrarlas de una en una. El usuario ha pedido solo estas tres: no lanzar otras sin que lo diga.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| BASE-01 | implementador, Opus | `tarea/BASE-01` | `d0e3fc1` | 0 | Lanzado el 2026-12-22. Si se corta: continuar la rama; la comparación de trazas antes/después está pedida en el encargo |
| BASE-03 | implementador, Sonnet | `tarea/BASE-03` | el commit que apunta este encargo | 0 | Lanzado el 2026-12-22. De `tools/convert-mission.ts`, solo el límite del atlas. Las misiones nuevas no van a git |
| BASE-04 | implementador, Sonnet | `tarea/BASE-04` | el commit que apunta este encargo | 0 | Lanzado el 2026-12-22. De `tools/convert-mission.ts`, solo el aviso de acciones; no toca `src/sim` (lo tiene BASE-01) |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
