# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** A, en marcha
- **Siguiente paso:** BASE-04 vuelve a su implementador para lo que le falta del «Hecho cuando»; después, revisarla e integrarla. BASE-01 sigue en marcha. El usuario ha pedido solo BASE-01, 03 y 04: no lanzar otras sin que lo diga.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| BASE-01 | implementador, Opus | `tarea/BASE-01` | `d0e3fc1` | 0 | Lanzado el 2026-12-22. Si se corta: continuar la rama; la comparación de trazas antes/después está pedida en el encargo |
| BASE-04 | implementador, Sonnet | `tarea/BASE-04` | `100673b` | 0 | Programada (`e4a0fda`, copia `agent-a116a074b71d5b149`), sin revisar. Falta: que carguen los mapas sin CHOQ (0005, 0008, 0013, 0015), no borrar la carpeta si falla el atlas, y pasar el test por 0004, 0013 y 0020 |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

Nada.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
