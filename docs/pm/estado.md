# Estado del trabajo

Lo lleva el PM (`/pm`). Es lo primero que lee al empezar y lo que permite seguir después de un corte. Qué falta por hacer está en [to-do.md](../../to-do.md). Aquí solo va lo que está en marcha.

- **Rama de integración:** `docs/agents-a-claude`
- **Fase:** B, en marcha (la A terminó el 2026-12-23)
- **Siguiente paso:** integrar BASE-05, que es lo último de la fase A. Después, contar al usuario qué hay y **seguir con la fase B sin esperar su visto bueno** (lo dio el 2026-12-22). Al terminar la B, parar. Lo que en la B sea decisión suya se sigue preguntando.

## Encargos abiertos

| Tarea | Agente y modelo | Rama | Desde | Revisiones fallidas | Situación y siguiente paso |
| --- | --- | --- | --- | --- | --- |
| UI-08 | ninguno | `tarea/UI-08` | `2e3d869` | 0 | Terminada (`491c165`, copia `agent-a2584579736eb2a4f`) y revisada por el PM. Espera el visto bueno del usuario; si lo da, integrar |

«Desde» es el commit del que sale la rama.

## Bloqueado o esperando al usuario

- **UI-08:** el fondo del menú en WebP con calidad 100 (984 kB; el PNG, 5155 kB). Se le ha enseñado la comparación el 2026-12-22. La alternativa es calidad 95 (702 kB): otra vez el mismo comando con `-quality 95`.

## Hecho

Lo último, arriba. Se guardan las diez últimas; el resto está en git y en las marcas `[x]` de `to-do.md`.

| Tarea | Commit | Nota |
| --- | --- | --- |
| BASE-05 | `7ee4116` | Guardar y restaurar el estado de la simulación. Revisión: INTEGRAR a la primera. **Fin de la fase A** |
| BASE-02 | `da0510a` | Canales de ruidos y de eventos. Una revisión fallida (el emisor de la sirena, el aviso de la casa del MIS y un test). De aquí salió MEC-32 |
| BASE-01 | `75c3de7` | `world.ts` partido en 52 módulos. Revisión: INTEGRAR a la primera, con 110 trazas idénticas |
| BASE-04 | `f164217` | Lista de acciones, test común y conversión segura. Una revisión fallida (acciones parciales marcadas como completas); la corrección la revisó el PM. De aquí salió MEC-31 |
| BASE-03 | `37da08e` | Atlas de hasta 4096 px de alto. Revisión: INTEGRAR a la primera. Los tests de `missionWorld.spec.ts` van justos con el límite de 5 s si hay varios agentes a la vez |
