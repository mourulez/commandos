# Lo que falta para terminar el juego

Lista oficial de trabajo pendiente del port. Sale de comparar el código del repositorio con `Commandos.exe` y con los MIS de las 20 misiones de campaña del original, el 22-12-2026 (commit `9bc14cf`). Sustituye a [plan-verbos.md](plan-verbos.md), que se quedó antiguo.

El reparto, los agentes y qué hacer al quedarse sin tokens están en el manual del PM ([.claude/skills/pm/SKILL.md](.claude/skills/pm/SKILL.md), se abre con `/pm`), y por dónde va el trabajo, en [docs/pm/estado.md](docs/pm/estado.md).

La lee un agente que reparte y revisa el trabajo (el **PM**) y los agentes que lo hacen. Cada tarea se puede entregar sola, con esta cabecera y lo que enlaza.

**Fuera de alcance**, por decisión del usuario: las misiones de entrenamiento (mapas 0021 a 0026, con su modo tutorial), los vídeos y las imágenes fijas de antes de la misión, con su música y su narración (una de ellas se aprovecha en el carrusel, FLU-04). Tampoco el cuaderno del original: lo sustituye la pantalla «Mapa y objetivos» (UI-02). Ni el botón del ojo: el cono ya se ve tocando al soldado, y su otra función, dejar un ojo en el suelo (`TESTIGO` en los MIS), no se hace. El briefing animado sobre el mapa sí entra (FLU-08). El objetivo es la campaña entera.

## Índice

1. [Cómo se trabaja con esta lista](#1-cómo-se-trabaja-con-esta-lista)
2. [Estado general y orden](#2-estado-general-y-orden)
3. [BASE: preparar el terreno](#3-base-preparar-el-terreno)
4. [VER: verbos](#4-ver-verbos)
5. [SOL: soldados](#5-sol-soldados)
6. [NIV: niveles 1 y 2](#6-niv-niveles-1-y-2)
7. [VEH: vehículos, física y pintado](#7-veh-vehículos-física-y-pintado)
8. [FLU: flujo de misión](#8-flu-flujo-de-misión)
9. [UI: interfaz y sonido](#9-ui-interfaz-y-sonido)
10. [MEC: mecánicas nuevas de los demás mapas](#10-mec-mecánicas-nuevas-de-los-demás-mapas)
11. [MAP: mapas por importar](#11-map-mapas-por-importar)
12. [DOC: documentación](#12-doc-documentación)
13. [Preguntas abiertas del ejecutable](#13-preguntas-abiertas-del-ejecutable)

---

## 1. Cómo se trabaja con esta lista

### Formato de una tarea

`[ ] ID · Título` y una línea con:

- **Prioridad.** P0: bloquea a otras. P1: hace falta para que las misiones 1 y 2 estén completas. P2: hace falta para el resto de la campaña. P3: detalle o fidelidad fina.
- **Tamaño.** S: una regla o un fichero. M: una mecánica pequeña con tests. L: una mecánica con estados, animaciones y sonido. XL: hay que partirla antes de asignarla.
- **Depende de.** Las tareas que tienen que estar integradas antes de empezar.
- **Modelo.** El recomendado para programarla. «Tras investigar» quiere decir que antes un agente investigador lee el ejecutable y escribe lo que hace en `docs/`.

Después van **Falta** (qué hay que hacer), **Original** (dónde mirarlo en el ejecutable o en los datos) y **Hecho cuando** (lo que comprueba el PM).

Al terminar una tarea, el PM marca `[x]` y añade el commit. Si aparece trabajo nuevo, se añade con el siguiente número libre de su grupo. Los números no se reutilizan.

### Certeza de lo que se dice del original

- **Obs.**: leído en el código del ejecutable o en los datos.
- **Inf.**: deducido. Hay que confirmarlo antes de programarlo o dejarlo escrito como supuesto.
- **Por leer**: se sabe qué clase o función es, pero nadie ha leído lo que hace. La tarea empieza por leerla.

Las direcciones son virtuales, con la base en `0x400000`. En las clases, `vt` es la tabla virtual, y `lector`, `msg` y `tick` son las funciones que leen el MIS, reciben los mensajes y avanzan cada tick. Los nombres `MSGA_…` y las claves son cadenas del ejecutable.

### Reglas para quien implementa

1. Lee [CLAUDE.md](CLAUDE.md) entero. Manda sobre esta lista.
2. **Primero el original.** Confirma el comportamiento en `Commandos.exe` con el método de [docs/formatos/ejecutable.md](docs/formatos/ejecutable.md), y escribe en `docs/motor/` lo observado, lo inferido y lo que es decisión nuestra.
3. **La simulación es pura.** Las reglas van en `src/sim`, sin Pixi, Vue ni reloj. El motor pinta y suena desde `src/engine/game`. La interfaz solo habla por `src/bridge/bus.ts`.
4. **Mecánica nueva, módulo nuevo.** Pon las reglas puras en su fichero (`src/sim/<mecánica>.ts`, con su `__tests__/<mecánica>.spec.ts`) y su unión con el mundo en `src/sim/world/<asunto>/`. En `world.ts`, solo el campo o la línea de `step` que haga falta; si es un verbo, su línea en `MECHANICS`.
5. Antes de usar la API de una librería, consulta Context7.
6. Los assets se generan con `pnpm convert:mission <id>`, `pnpm convert:ui` y `pnpm convert:audio`. No se editan a mano. Para el audio, sigue la [guía](tools/README.md#pnpm-convertaudio).
7. Trabaja en una rama local por tarea, con commits pequeños. A GitHub solo sube `main`, y solo cuando el usuario lo pide.

### Terminado significa

- `pnpm type-check`, `pnpm lint`, `pnpm test:unit --run` y `pnpm build` en verde. Punto de partida de los tests: con `COMMANDOS_ORIGINAL` definida, 1047 pasan y 4 se omiten; sin ella, sin medir.
- Tests de las reglas y al menos uno con datos reales de una misión convertida.
- Las misiones 1 y 2 siguen funcionando igual, salvo lo que cambie la tarea.
- Comprobado en el navegador (`pnpm dev`, `?nivel=<n>&debug=1`).
- El documento de `docs/motor/` al día, incluida su lista de «Abierto», y CLAUDE.md si cambia lo que describe.

### Datos que hacen falta

- Los originales están en `C:\dev\commandos\source-data\original`. La variable `COMMANDOS_ORIGINAL` lleva esa ruta, y la usan los conversores y los tests. No los enlaces ni los copies en un worktree: al borrarlo se podrían borrar los originales. Nunca van a git.
- El ejecutable es `C:\Program Files (x86)\Games\Commandos\Commandos.exe`.

### Ficheros donde chocan los agentes

| Fichero | Por qué | Regla |
| --- | --- | --- |
| [src/sim/world.ts](src/sim/world.ts) (`step`), [internals.ts](src/sim/world/internals.ts), [unit.ts](src/sim/world/unit.ts), [createUnit.ts](src/sim/world/createUnit.ts), [orders.ts](src/sim/world/orders.ts) | estado, pasos del tick y órdenes de todos | Pocas líneas por tarea; las reglas, en su módulo de `src/sim/world/` |
| [src/sim/world/verbs/running.ts](src/sim/world/verbs/running.ts) | la tabla `MECHANICS` de los verbos | Una línea por verbo |
| [src/engine/game/gameSession.ts](src/engine/game/gameSession.ts) | toques, selección y órdenes | Una tarea a la vez |
| [src/engine/game/missionWorld.ts](src/engine/game/missionWorld.ts) | crea el mundo desde el MIS | Cambios pequeños, integrar pronto |
| [src/sim/objects.ts](src/sim/objects.ts), [src/sim/verbs.ts](src/sim/verbs.ts), [src/sim/verbAction.ts](src/sim/verbAction.ts) | catálogos compartidos | Añadir entradas, no reordenar |
| [src/sim/brain.ts](src/sim/brain.ts) | cerebro de los soldados | Un solo agente para SOL-02, 05, 06 y 08, en serie |
| [src/audio/effects.ts](src/audio/effects.ts), [src/bridge/bus.ts](src/bridge/bus.ts) | tablas compartidas | Añadir entradas |
| `CLAUDE.md` y este fichero | los tocaría todo el mundo | Los edita el PM al integrar |

---

## 2. Estado general y orden

| Asunto | Hecho | Falta |
| --- | --- | --- |
| Verbos | postura, pistola, metralleta, cuchillo, mano, señuelo, balsa, bomba, cepo, camuflaje, buzo, escalar | mirilla, arpón, botiquín, granada, cartucho y detonador, jeringuilla, insignia, uniforme, alicate |
| Soldados sueltos | vista, persecución, disparo, cuerpos, pisadas, centinelas | oído, alarma general, compañeros, arresto, espía |
| Patrullas | ruta y formación en calma | toda su reacción |
| Objetivos y final de misión | nada | todo |
| Mapas de la campaña | 2 de 20 | 18 |

### Orden recomendado

| Fase | Tareas | Resultado |
| --- | --- | --- |
| A. Base | BASE-01 a 05 | se puede trabajar en paralelo |
| B. Cerrar los niveles 1 y 2 | VER-01, 02, 03 · SOL · NIV · VEH-01 · FLU-01, 02, 03, 04, 06, 08 · UI-01, 02, 04, 07, 08 | dos misiones que se ganan y se pierden, con sus menús y sus partidas guardadas |
| C. Verbos restantes | VER-04 a 08 · MEC-01 (recogibles) | todos los comandos completos |
| D. Primeros mapas nuevos | FLU-05, MEC-11, MEC-12 · MAP-0007; después, MEC-21, MEC-31 · MAP-0013 | dos mapas con pocas mecánicas nuevas prueban el proceso de importar |
| E. Resto de mecánicas y mapas | cada MEC y, detrás, sus MAP | la campaña entera |
| F. Remate | dificultad, detalles P3 | el juego terminado |

Los verbos de la fase C no están en los niveles 1 y 2. Para probarlos, convierte en desarrollo el mapa que dice cada tarea: para verlo basta con BASE-04, y su tarea MAP sigue abierta.

Dentro de una fase, reparte por fichero. Un reparto que no choca, con BASE-01 hecha: un agente en verbos, uno en soldados, uno en vehículos y barrera, uno en flujo de misión e interfaz, y uno en conversión de mapas.

---

## 3. BASE: preparar el terreno

### [x] BASE-01 · Partir `world.ts`

Hecha en `75c3de7`. P0 · L · Modelo: Opus

[src/sim/world.ts](src/sim/world.ts) tiene el estado, la API pública y el orden del tick. Las reglas están en [src/sim/world/](src/sim/world/), repartidas por asunto: el mapa está en [simulacion.md](docs/motor/simulacion.md#dónde-está-cada-cosa). El comportamiento es idéntico, comparado tick a tick en las misiones 1 y 2.

**Queda, P3:** `src/sim/world/doors.ts` solo existe porque `worldSmg.spec.ts` usa miembros privados de `World`. Se borra cuando se cambie ese test. Y una regla de ESLint que prohíba importar `@/sim/world/*` desde fuera de `src/sim`.

### [x] BASE-02 · Bus de ruidos y de eventos de misión

Hecha en `da0510a`. P0 · M · Modelo: Opus

Los dos canales, con lo observado en el original, lo nuestro y lo que falta por emitir, están en [ruidos-eventos.md](docs/motor/ruidos-eventos.md).
- **Ruidos** ([src/sim/noise.ts](src/sim/noise.ts)): cada uno se oye en su tick y en el siguiente. Ya suenan los tiros, el barril y la bomba. Se leen con `heardNoises(w)`.
- **Eventos** ([src/sim/missionEvents.ts](src/sim/missionEvents.ts)): se reparten en el momento, sin cola. Ya avisan las muertes, lo que se destruye y el `.EVENTO` de `acExplotaCasa`. Se reciben con `eventConsumers`, que `createMissionWorld` aún no pasa. **Un consumidor recibe el aviso en mitad de la explosión: que solo apunte, y que evalúe una vez por tick.**

### [x] BASE-03 · Atlas de mapa de más de 2048 px de alto

Hecha en `37da08e`. Falta ver esos tres mapas pintados en el juego: va con sus tareas MAP.

P0 para MAP-0004, MAP-0013 y MAP-0020 · S · Depende de: nada · Modelo: Sonnet

**Era:** `packAtlas` ([tools/atlas.ts](tools/atlas.ts)) limitaba el atlas del mapa a 2048 y no cabían `0004` (2100 px), `0013` (2056) ni `0020` (2256). Ahora el límite es 4096, el mismo que para los elementos (`ATLAS_MAX_HEIGHT`).

**Hecho cuando:** las tres misiones se convierten y las 0000 y 0001 salen idénticas.

### [x] BASE-04 · Convertir y registrar misiones en serie

Hecha en `f164217`. P0 · M · Modelo: Sonnet

- [src/formats/actions.ts](src/formats/actions.ts) dice qué acciones del MIS modela el juego, cuáles solo en parte y cuáles no, con su tarea. **Quien modele una acción actualiza su entrada.** `pnpm convert:mission` avisa de las que no se modelan y de las desconocidas.
- `allMissions.spec.ts` recorre todas las misiones de `assets/missions/`: crea su mundo, avanza 3000 ticks y falla con una acción desconocida. Los 20 mapas lo pasan.
- Los pasos para añadir un mapa están en [tools/README.md](tools/README.md).
- El peso en git: las dos misiones actuales suman 15 MB, así que las 20 rondarían los 150 MB (estimación por regla de tres). El usuario ha decidido no activar Git LFS por ahora; se revisa con los primeros mapas nuevos.
- El tiempo del test: con los 20 mapas, unos 2 o 3 minutos en serie. Hay que repartirlo en varios ficheros cuando entren en git.

### [x] BASE-05 · Estado del mundo serializable

Hecha en `7ee4116`. P1 · L · Modelo: Opus

`world.dump()` da el estado en JSON y `world.restore(save)` lo pone en un mundo recién creado de la misma misión. Qué se guarda, qué se recalcula y qué hacer con el estado nuevo está en [guardado.md](docs/motor/guardado.md). **Toda mecánica que añada un campo tiene que clasificarlo en `src/sim/world/save/`**: si no, no compila.

---

## 4. VER: verbos

### Estado de cada verbo

| Verbo | Quién | Estado | Tareas |
| --- | --- | --- | --- |
| `AGACHARSE`, `LEVANTARSE` | todos | hecho; faltan detalles | VER-15 |
| `PISTOLA` | todos | hecho; no se oye | VER-12, SOL-01 |
| `METRALLETA` | conductor | hecho; falta conseguirla en el mapa | VER-12, MEC-01 |
| `CUCHILLO` | boina verde, marine | hecho; faltan detalles | VER-11 |
| `MANO` | todos | a medias: faltan cuerpos, cajas, balsa y casas | VER-10 |
| `SEGNUELO`, `ACTSENUELOON`, `ACTSENUELOOFF` | boina verde | a medias: nadie lo oye | VER-09 |
| `BALSA` | marine | hecho; faltan detalles | VER-14 |
| `BOMBATIEMPO` | zapador | hecho; faltan detalles | VER-13 |
| `CEPO` | zapador | hecho | ninguna |
| `CAMUFLARSE` | boina verde | hecho | ninguna |
| `TRAJEBUZO` | marine | hecho; faltan detalles | VER-15 |
| Escalar muros y escaleras | boina verde, todos | hecho; faltan detalles | VER-15 |
| `PIOLET` | boina verde | sin efecto | VER-08 |
| `MIRILLA` | francotirador | sin efecto | VER-01 |
| `ARPON` | marine | sin efecto | VER-02 |
| `BOTIQUIN` | conductor, espía, francotirador | sin efecto | VER-03 |
| `GRANADA` | zapador | sin efecto | VER-04 |
| `CARTUCHO`, `ACTIVADOR` | zapador | sin efecto | VER-05 |
| `JERINGUILLALETAL` | espía | sin efecto | VER-06 |
| `UNIFORME` | espía | sin efecto | VER-07 |
| `INSIGNIA` | espía | sin efecto | VER-07 |
| `ALICATE` | zapador | sin efecto | VER-08 |
| `BARCA`, `CAMION`, `NIDO`, `CASA` | todos (**nuestros**) | hechos | VEH, SOL-04 |
| `LLAVE`, `LANZALLAMAS`, `BALLESTA`, `FUSIL` | nadie | ningún MIS los da | no se implementan |

`MODELLED_VERBS`, en [src/sim/verbAction.ts](src/sim/verbAction.ts), dice cuáles tienen efecto. Los demás se arman y terminan en el mismo tick.

### [ ] VER-01 · Mirilla del francotirador

P1 · L · Depende de: BASE-01 · Misiones 0001 0002 0004 0005 0007 0008 0009 0010 0013 0015 0016 0017 0019 0020 · Modelo: Opus, tras investigar

**Falta:**
- apuntar: al armar el verbo, el toque lleva la mira y no camina; se apunta así (**nuestro**, decidido por el usuario): con el verbo armado, mantener el dedo sobre el mapa abre un círculo ampliado encima del dedo; arrastrar apunta, soltar dispara y llevar el dedo al botón del verbo cancela;
- disparar: gasta una bala, mata de un tiro a quien esté bajo la mira y respeta la línea de tiro;
- munición de `.MUNMIRILLA` y recarga con las cajas (MEC-01);
- disparar desde la balsa, que lo permite.

**Original:** arma 2, alcance 1000, 10 ticks entre tiros, potencia 100, 1 bala por tiro (obs.). Verbo 12 y cursores `0x18` y `0x19`. Sonido `MIRI`, que no está en la tabla de ruidos: los soldados no lo oyen (obs.). Los emisores están en `0x5cf570`, `5d3070`, `5d3280`, `5d3470`, `5d3670`, `5d3850` y `5d3a70` (por leer). Mientras apunta, `bicho+0x58` del tirador pasa a la mitad (inf.: su altura de tiro). Clave `BPERMITIDOENVEHICULOS`.

**Hecho cuando:** en la 2, el francotirador mata a un soldado a más de 400 con un tiro, le quedan 4 balas de 5 y ningún otro soldado reacciona al sonido.

### [ ] VER-02 · Arpón del marine

P1 · M · Depende de: BASE-01 · Misiones 0000 0001 0002 0003 0005 0010 0011 0012 0016 0017 0018 0019 0020 · Modelo: Sonnet, tras investigar

**Falta:** el arma entera: desenfundar, disparar, proyectil o traza, animación, fogonazo si lo tiene y sonido.

**Original (obs.):** arma 6, alcance 200, 60 ticks entre tiros, munición infinita, tiros de los tipos 7 y 8. Por leer: qué distingue el 7 del 8 y si dispara buceando.

**Hecho cuando:** el marine mata con el arpón en la 1, no puede repetir antes de 60 ticks y su silencio o su ruido coinciden con el original.

### [ ] VER-03 · Botiquín

P1 · M · Depende de: BASE-01 · Las 20 misiones · Modelo: Sonnet

**Falta:** ir hasta el herido, curarlo y gastar un uso; curarse a uno mismo; negarse con quien está entero o muerto. `applyDose` ya existe en [src/sim/verbs.ts](src/sim/verbs.ts), sin usar.

**Original (obs.):** `ClassAUBotiquin`, vt `0x6dc72c`, lector `4218d0`, msg `421980`, tick `421d90`. Estados INACTIVA, EN CAMINO y ACTIVA. Animación `JERINGA`. `FUN_004215f0` suma 34 de energía. `.USOS` vale 6 si falta.

**Hecho cuando:** el conductor cura a un compañero herido con su animación, la barra de energía sube 34 sin pasar del máximo y el contador baja de 6 a 5.

### [ ] VER-04 · Granada

P2 · L · Depende de: BASE-01 · Misiones 0002 0004 0011 0015 0020; en 0018, tras recogerla · Modelo: Opus, tras investigar

**Falta:** el disparo retardado (estado 4 de la acción de disparar), el proyectil con su parábola y sus rebotes, la explosión con las reglas que ya existen, el cursor de alcance y la munición `.GRANADAS`.

**Original:** arma 5, alcance 300, campo de 200 (obs.). `ClassAcGranada`, vt `0x6ed720`, tick `508200`; `MotorGranada`, vt `0x6de5fc` (por leer). Sonidos `XPLO` y `XGRA`.

**Hecho cuando:** la granada cae donde se toca, pasa por encima de un muro bajo, explota y encadena barriles, bombas y casas como la bomba.

### [ ] VER-05 · Cartucho y detonador

P2 · L · Depende de: BASE-01 · Misiones 0005 0007 0009 0011 0015 0017 0019 0020 · Modelo: Sonnet, tras investigar

**Falta:** dejar la carga delante, sin cuenta atrás; el detonador, que las hace explotar a distancia; recogerlas; los contadores de los dos verbos.

**Original:** `ClassAUManejaBomba`, vt `0x6dd6b4`, lector `42f750`, msg `42f190`, tick `42ebe0`; claves `OBJETOS`, `TOKEN` y `ACTIVABLE`; mensajes `MSG_MANIPULA_BOMBA` y `MSG_ACTIVA_BOMBA` (obs.). `FUN_0042fa50` es el detonador (por leer: si las explota todas a la vez o una a una).

**Hecho cuando:** en la 0007, el zapador coloca dos cargas, se aleja y las detona como el original.

### [ ] VER-06 · Jeringuilla letal

P2 · M · Depende de: BASE-01 · Misiones 0003 0006 0009 0010 0012 0013 0015 0016 0018 0020 · Modelo: Sonnet, tras investigar

**Falta:** ir hasta el soldado e inyectarle, sin ruido, con dosis; cancelar si se aleja.

**Original (obs.):** `ClassAUJeringuilla`, vt `0x6dd35c`, lector `42bc20`, msg `42bf40`, tick `42c350`. Estados INACTIVA, VA A JERINGAR y JERINGANDO. Claves `.DOSIS` (10000 en la 0003, es decir, sin límite práctico) y `.TIPOJERINGA` (en la 0013). Se parece al cuchillo: reutiliza su persecución.

**Hecho cuando:** el espía mata en silencio y un soldado que lo ve lo descubre (con VER-07).

### [ ] VER-07 · Espía: uniforme e insignia

P2 · XL · Depende de: BASE-01, SOL-02 · Misiones: las de VER-06 · Modelo: Opus, tras investigar

Partir en tres entregas:

1. **Uniforme en el mapa.** Recoger `acUniforme` (vt `0x6efb38`, lector `536ac0`, msg `536b90`).
2. **Disfraz.** Ponérselo y quitárselo, con su paleta y sus animaciones, y que los soldados no lo tomen por enemigo hasta que haga algo que lo delate. `ClassAUDisfraz` (vt `0x6dccac`, lector `425790`, msg `425870`, tick `4259b0`) y `ClassAcSerEspia` (vt `0x6eee48`, lector `52b040`, msg `52b6c0`, tick `52b590`). Claves `PALETADISFRAZADO`, `INSIGNIA`, `EMPIEZADISFRAZADO`, `DISFRAZ` y `ESPIADES`. Mensajes `MSGA_HAS_USADO_ALGO…` y `MSGA_HAS_SIDO_DESCUBIERTO` (`52b400`, con el sonido `ESPI`). Disfrazado no deja rastro (`ACTIVA_PISADAS` y `DESACTIVA_PISADAS`). En 0009, 0012, 0013, 0015 y 0020 empieza disfrazado.
3. **Insignia.** Entretener a un soldado: `ClassAUInsignia` (vt `0x6dd23c`, lector `42aff0`, msg `42b280`, tick `42b720`), `.USOS`, voz `SOLD` de radio 300, `MSGA_ECHAR_CHARLA` y el evento 1 del cerebro del soldado. Mientras charla, el soldado mira al espía.

**Por leer:** qué acciones delatan al espía y quién reconoce el disfraz.

**Hecho cuando:** en la 0006, el espía coge el uniforme, pasa por delante de un soldado sin alarma, lo distrae y el boina verde pasa por detrás; si apuñala o dispara a la vista, lo descubren.

### [ ] VER-08 · Alicate y piolet

P2 · M · Depende de: BASE-01 · Alicate: 0003 · Modelo: Sonnet, tras investigar. Piolet: 0002 y 0004

**Falta:**
- **Alicate:** tocar la alambrada marcada, ir, cortarla y abrir ese paso en el SEC y en el dibujo. `ClassAUAlicate`, vt `0x6dc5bc`, lector `41ffb0`, msg `420670`, tick `420400`; `.TIPOPOLYSEL 1`; `MSGA_CORTA_ALAMBRE` y `MSGA_HACE_CORTABLE`. Manda el evento de tipo 8 antes de cortar (`4208fb`) y el código `SNAP` al cortar (`420432`). La zona sale del `.POL` de la misión, que aún no se convierte.
- **Piolet:** escalar ya funciona tocando el muro. Se quita su botón de la pila de verbos (decidido por el usuario): el piolet no se enseña.

**Hecho cuando:** en la 0003, el zapador corta la alambrada y todos pasan por el hueco. Nadie pasa antes.

### [ ] VER-09 · Señuelo que distrae

P1 · M · Depende de: SOL-01, SOL-02 · Modelo: Sonnet

**Falta:** el ruido `DCOY` (radio 300) cada `.INTERVALOSND` mientras está encendido, que los soldados vayan hacia él, y su reacción al verlo (`MSGA_SENUELO_VISTO`). Las patrullas tienen un estado propio para destruirlo (SOL-04).

**Hecho cuando:** en la 1, un soldado que está a menos de 300 deja su sitio o se gira al encenderlo, y uno a más de 300 no.

### [ ] VER-10 · Lo que le falta a la mano

P1 · M · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:**
- subir a la balsa y entrar en una casa con la mano, igual que con el toque;
- registrar cajas y cuerpos (el contenido, en MEC-01);
- qué hace un toque en el mapa mientras va (método 4, `0x4248a0`) y cómo acaba si no llega (`FUN_0041e4e0`);
- la respuesta de un cuerpo al toque sin verbo (`FUN_0053eba0`);
- coger un barril apoyado en otro objeto (campo `+0x174`) y su cursor;
- el mismo verbo con varios seleccionados.

### [ ] VER-11 · Detalles del cuchillo

P3 · S · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** andar con el cuchillo en la mano (estado 2) y a quién deja apuñalar el original, que no filtra el blanco. `CUCH` no está en la tabla de ruidos: los soldados no oyen la puñalada (obs.).

### [ ] VER-12 · Detalles de las armas de mano

P3 · M · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** disparar desde un vehículo (`bicho+0x138`), la pose agachado con el arma, el fogonazo del fusil, la mecha y la munición `PETARDOS`, y la pistola con varios seleccionados. Preguntas sueltas en [disparo.md](docs/motor/disparo.md#3-abierto).

### [ ] VER-13 · Detalles de la bomba de tiempo

P3 · S · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** el reloj sobre la bomba (`.RELOJ`, `FUN_00592930`) y el ruido `TKTK` (radio 300), que los soldados oyen.

### [ ] VER-14 · Detalles de la balsa

P3 · M · Depende de: BASE-01 · Modelo: Opus, tras investigar

**Falta:** la mochila del vehículo, el rebote sin piloto, la física con la que se coloca (hoy supuesta) y el bit `0x1000000` del marine que la lleva.

### [ ] VER-15 · Detalles de movimiento, buceo y escalada

P3 · M · Depende de: BASE-01 · Modelo: Opus, tras investigar

**Falta:** medir la velocidad de arrastrarse (hoy, inferida), la parte del cuerpo bajo el agua a media transparencia (`sector+0x24 >> 1`), la colisión del buzo (`FUN_00461440`, bits `0x20000` y `0x800000`), el choque de cuerpos en muros y escaleras, y la escalada anulada a media pared. La postura con varios seleccionados está por comprobar.

---

## 5. SOL: soldados

### Qué hacen hoy y qué no

**Soldados sueltos** (`BAP1`, `BAP2`, `BANPE1`, `BANPE2`)

| Comportamiento | Estado | Dónde |
| --- | --- | --- |
| Ver a un comando, con cono, paredes, agachados, camuflados y buceando | hecho | [vision.ts](src/sim/vision.ts), [sight.ts](src/sim/sight.ts) |
| Gritar «¡alto!», apuntar y disparar | hecho | [brain.ts](src/sim/brain.ts), [soldierGun.ts](src/sim/soldierGun.ts) |
| Perderlo, ir a donde estaba, buscar y volver | hecho | [brain.ts](src/sim/brain.ts) |
| Encontrar un cuerpo e investigarlo | hecho | [brain.ts](src/sim/brain.ts) |
| **Ver una pisada y seguir el rastro** | **hecho** | [trail.ts](src/sim/trail.ts) |
| Volver a su puesto (centinelas), fumar | hecho | [watch.ts](src/sim/watch.ts), [soldiers.ts](src/sim/soldiers.ts) |
| Gritar «¡alarma!» | **solo la voz**: no avisa a nadie | SOL-03 |
| Oír disparos, explosiones, voces o el señuelo | no | SOL-01, SOL-02 |
| Ayudar a un compañero que dispara | no | SOL-05 |
| Vigilar al compañero (`COMPANERO`) | no | SOL-05 |
| Entrar en una casa donde hay un comando | no | SOL-06 |
| Detener a un comando | no | SOL-07 |
| Charlar con el espía, dejarse engañar por el disfraz | no | VER-07 |

**Patrullas**

| Comportamiento | Estado | Tarea |
| --- | --- | --- |
| Recorrer su ruta en formación | hecho | [patrol.ts](src/sim/patrol.ts), [squad.ts](src/sim/squad.ts) |
| Ver | a medias: ven, pero no reaccionan | SOL-04 |
| Atacar, perseguir, volver a formar | no | SOL-04 |
| Seguir pisadas (`SIGUEHUELLAS`) | no | SOL-04 |
| Oír | no | SOL-04 |
| Elegir otro cabo si muere | no | SOL-04 |
| Salir de casa con la alarma y volver | no: empiezan fuera | SOL-03, SOL-08 |
| Reponerse desde el barracón | no | SOL-08 |

**Puestos y vehículos**

| Quién | Hecho | Falta |
| --- | --- | --- |
| Nido de ametralladora | ver, girar, disparar, bajarse, dar la voz de alarma | SOL-09 |
| Lancha patrullera | ruta, vista, torreta | SOL-10 |
| Barrerista | nada: es un centinela normal | NIV-01 |
| Búnker, tanque, cañón, perro, ingeniero | nada | MEC |

**Sobre la «alarma naranja».** El original tiene una alarma general: la disparan los sensores de ruido y de explosión, suena la sirena `SIRN` una vez por misión, salen las patrullas de sus casas y la interfaz enseña un indicador de cuatro imágenes, `ALARMA00` a `ALARMA03` (obs.). Se supone que ese indicador es la «alarma naranja» (inf.: no se han mirado las imágenes en la partida). Es SOL-03. No tiene que ver con el cono naranja del port, que es nuestro y solo dice que ese soldado ve a un comando.

### [ ] SOL-01 · Emisión de ruidos y oído

P0 · M · Depende de: BASE-02 · Modelo: Sonnet

**Falta:** emitir los ruidos que quedan y repartirlos a quien los oye. Los tiros, el barril y la bomba ya emiten los suyos (BASE-02); faltan los gritos de los soldados (`ALTO`, `QIEN`, `VMUE`, `ALRM`), las ráfagas (`MET0`), el nido, la lancha, el señuelo (`DCOY`) y el tictac (`TKTK`). El mismo ruido puede llegarle dos veces a un soldado, como en el original.

**Original (obs.):**
- Radios de la tabla `0x7712e0`:

| Radio | Códigos |
| --- | --- |
| 1200 | `XPLO` `XGRA` `TNKS` |
| 800 | `SIRN` `TELF` |
| 600 | `PIPA` |
| 500 | `MET1` `METL` `METT` |
| 400 | `FUSL` `MET0` `DIS1` |
| 300 | `ALRM` `DCOY` `TKTK` `SOLD` `ESPI` `LADR` `CLXN` `CLBA` `FTRN` |
| 150 | `VMUE` `QIEN` |
| 125 | `PING` |
| 80 | `ALTO` `DETE` `ATAK` |
| 0 | `MXPL` |

- La prueba es un círculo en 2D, sin paredes (`FUN_005d9d20`, `5d9a00`, `5d9ae0`).
- Los tipos son 1 ambiente, 2 atención y 3 peligro. `ClassOido01` (vt `0x6f5bec`, lector `5b50f0`, retorno `5b5360`) los convierte en `MSGA_SONIDO_AMBIENTE`, `MSGA_SONIDO_ATENCION` y `MSGA_SONIDO_PELIGRO`. Nadie oye sus propios ruidos.
- `MIRI` y `CUCH` no están en la tabla: son silenciosos.
- `.UMBRAL` se lee, pero no se ha visto que la prueba lo use (por leer).

**Ficheros:** nuevo `src/sim/hearing.ts`.

**Hecho cuando:** un test por cada radio, con un oyente justo dentro y otro justo fuera, y las capas de depuración enseñan los ruidos del tick.

### [ ] SOL-02 · Reacción de los soldados a lo que oyen

P0 · L · Depende de: SOL-01 · Modelo: Opus

**Falta:** el evento 4 del cerebro.

**Original (obs.):**
- **Peligro** (`FUN_004dd910`, `0x4ddf5e`–`0x4de170`): si no está en su espera (`+0x5c`), guarda el punto y su sector. Si el código es una voz o un arma alemana, guarda también quién lo hizo (`FUN_004d9c10`). En calma, su alerta sube a `NERVIOSISMO · 20`.
- **Atención:** igual, con su propia espera (`+0x60`) y solo si el punto es nuevo.
- **Evaluador** (`FUN_004dafe0`): espera de 15 ticks. Si conoce al que lo hizo, le pregunta dónde está su objetivo (`MSGA_DONDE_ESTA_TU_OBJETIVO`) y va a ese punto. Después, el método 21:
  - `BAP1` y `BANPE1` (`FUN_004db180`): se giran hacia el ruido, estado 8. Con `+0x84` puesto, solo si está a menos de 90° de su ángulo base.
  - `BAP2` y `BANPE2` (`FUN_004e0f60`): van a investigar (`FUN_004e0cd0`). Con `PERSIGUESONIDO` a 0 solo mirarían 100 ticks, pero el constructor lo pone a 1 y ningún dato del juego lo cambia.

**Hecho cuando:** en la 1, un disparo de pistola a 500 hace que un `BAP2` en calma vaya al punto; a 700 no pasa nada, y con el cuchillo tampoco.

### [ ] SOL-03 · Alarma general

P0 · L · Depende de: SOL-01 · Modelo: Opus

**Falta:** los sensores, el reparto de su evento, la sirena, el indicador y la salida de las patrullas.

**Original (obs.):**
- **Sensores por zona:** `.SENSORES_SND_ZONA` (`ClassGestorPorZonas_Sonidos`, vt `0x6f3210`) y `.SENSORES_EXP_ZONA` (vt `0x6f31e0`), con `.ZONA`, `.MENSAJE` y `.RANGO`. Las zonas son áreas del SEC (`FUN_0060f8c0`). El rango es una máscara: ambiente 1, atención 2, peligro 4, todos 7 si falta (`60f630`).
- **Sensores sueltos:** `acSensorSonido` (`.EVENT`, tick `529fa0`) y `acBuscaAyuda` (`.EVENTO`). Mandan el tipo 0: reparten su evento **sin tocar la sirena ni el indicador**. El `REXT` de la 2 es de estos.
- **Reparto:** los sensores por zona mandan los tipos 5 (explosión) y 6 (ruido), y con ellos `FUN_00465300` llega a `FUN_00465470`, que toca `SIRN` una sola vez por misión (`+0x2f4c`), a volumen 0,75 y bajando 0,0015 por tick (unos 25 s), y enciende el indicador (`FUN_00594880`). Después, y también con el tipo 0, `FUN_004650b0(evento)`. En el port va en `emitEvent`, detrás de los consumidores:
  - a las patrullas con el evento en `EXITHOME_EVENTS`, `MSGA_ORDEN_PATROL_EXIT`;
  - a las que lo tienen en `REACT_EVENTS`, `MSGA_TRIGGER_REACT`;
  - a los elementos con `.REACTIVIDADES`, `MSGA_TRIGGER_REACT` (`acPatrulla`, en `517cd0`, cambia de ruta).
- **Datos:** en la 1, la zona `CAMP` da `REAC`. En la 2, `CAMPAMENTO` da `RINT` y el sensor de `CASA_CARCEL` da `REXT`.

**Hecho cuando:** un disparo dentro del campamento de la 1 toca la sirena una sola vez, enciende el indicador y hace reaccionar a su patrulla; uno fuera de la zona, no.

### [ ] SOL-04 · Reacción de las patrullas

P0 · XL · Depende de: BASE-02; las entregas 5 y 6, también de SOL-01 · Modelo: Opus

**Investigado** lo común y las entregas 1 a 3: [patrullas-reaccion.md](docs/motor/patrullas-reaccion.md). Solo piensa el cabo: los soldados le cuentan lo que ven y él reparte órdenes. No es el cerebro de los soldados sueltos, y `brain.ts` no sirve. Hoy solo andan.

- [ ] **SOL-04.1 · Ver y disparar** (L). La máquina del cabo y los modos del soldado, el conflicto de las patrullas que no detienen (`NONSTOP`, o sin cárcel, como las dos de la 1), perder al comando, volver a formar y retomar la ruta. Con las claves de combate en `entities.json`. *Hecho cuando:* en la 1, la patrulla norte ve a un comando, dispara, lo persigue, lo pierde, vuelve a formar y retoma la ruta.
- [ ] **SOL-04.2 · Rodear, apuntar y detener** (M). Depende de SOL-07.1. El conflicto de las patrullas que detienen, con la tolerancia y el rodeo: las cuatro de la 2. **Decidido por el usuario:** igual que en el original, sin sustituto. Hasta entonces se quedan como hoy. *Hecho cuando:* pasan los ejemplos de §2.9 de la patrulla este de la 0001, y el cabo detiene al comando quieto.
- [ ] **SOL-04.3 · Cuerpos y bajas** (M). El primer cuerpo que ven, mirar alrededor tras una baja (`LOOKBACK`, siempre activo), el cabo nuevo y el cabo que se queda solo y sale del mapa por un `.EXITPOINTS`. Con los `HOME` y `.EXITPOINTS` en los datos. *Hecho cuando:* pasan los ejemplos de §3.5; muerto el cabo, la patrulla sigue con otro.
- [ ] **SOL-04.4 · Pisadas** (`SIGUEHUELLAS`) (S, tras investigar).
- [ ] **SOL-04.5 · Sonidos y señuelo** (M, tras investigar): §5 del documento. La patrulla no reconoce «¿quién va?», por una errata del original (`QUIE`).
- [ ] **SOL-04.6 · Alarma:** acudir con `REACT_EVENTS` (S, con SOL-03, tras investigar).

### [ ] SOL-05 · Compañeros: ayudar y vigilarse

P1 · M · Depende de: SOL-02 · Modelo: Opus, tras investigar

**Falta:**
- **Evento 5** (`FUN_004dae50`): al ver a un alemán que ataca, preguntarle por su objetivo y reaccionar.
- **Estado 5, Mirando Compañero** (`FUN_004dc140`): cada 250 ticks, o cada 62 con alerta, se gira hacia su `COMPANERO` y escanea 50. Claves `TIEMPOMIRANDOCOMPA` y `TIEMPOENTREMIRADAS`. Por leer: qué hace si no lo ve.
- Las órdenes `NOVERHASTA`, `NOSIGUECHIVANDO` y `CHIVABANDO`, con las que un vehículo o un soldado señala al enemigo.

**Hecho cuando:** dos soldados con `COMPANERO` se miran con el ritmo del original (hay datos en `0009`), y el que ve disparar a otro se suma.

### [ ] SOL-06 · Casas con comandos dentro

P1 · M · Depende de: SOL-01 · Modelo: Opus, tras investigar

**Falta:** el evento 6 del cerebro (método 19) y los estados 13 y 14: andar hacia la casa donde vio entrar a un comando, entrar y resolverlo; y que la casa sea visible para la vista (inf.: `CASA_FORCE_OUT` y `ESCUPE_ALIADOS` echan a los de dentro). Detalle por leer.

**Hecho cuando:** un comando que entra en una casa a la vista de un soldado ya no está a salvo.

### [ ] SOL-07 · Arresto y cárcel

P0 · L · Depende de: SOL-04.1; la segunda entrega, también de SOL-08 · Modelo: Opus, tras investigar

La misión 2 la necesita para ser como el original (decidido por el usuario). En dos entregas:
- [ ] **SOL-07.1 · La detención:** el comando detenido, sus modos, seguir al cabo, y soltarse con una orden del jugador. La usa SOL-04.2.
- [ ] **SOL-07.2 · La cárcel:** llevarlo a ella, encerrarlo y que otro comando lo libere.

**Falta:** que los soldados detengan a un comando en vez de matarlo, lo lleven a la cárcel, y que otro lo libere. Hoy `AcDetenido` solo aparece como nombre en [arbiter.ts](src/sim/arbiter.ts), aunque lo llevan los comandos de todas las misiones.

**Original:** `ClassAcDetenido`, vt `0x6ecd74`, lector `4fbdd0`, tick `4fc050`, msg `4fcd20`. Modos Normal, Detenido, Hostil, Vigilado, Pasivo y No Hostil. Cambio de modo `4fc850`, orden de andar `4fcb40`, entrada en la cárcel `4fcc40`, no seguir `4fc090`. Estado en `bicho+0x180`. Voces `DETE` y `ATAK`. En el soldado, `FUN_004dad00` y `FUN_004dc210`. En el sargento, `54ac30`, `54ffa0`, `54a790` (soltar) y `54e4d0` (matar). La cárcel es `.JAIL` en la patrulla y `.CARCEL` en la casa (obs.). **Por leer:** cuándo arrestan y cuándo disparan.

**Hecho cuando:** en la 2, `PATR_BUNKER` arresta y lleva al comando a `CARCEL_INT`, y otro puede sacarlo.

### [ ] SOL-08 · Guarnición: patrullas en casa y refuerzos

P1 · L · Depende de: SOL-03, SOL-04 (entrega 1) · Modelo: Opus, tras investigar

**Falta:** `STARTATHOME` (empezar dentro), salir con `EXITHOME_EVENTS`, volver a casa, y reponer soldados o patrullas enteras desde el barracón hasta gastar `NUMREGENSOLDIERS`. La casa que cae se lleva lo que quede dentro. Hoy las patrullas que empiezan en casa están fuera desde el principio.

**Original (obs.):** `FUN_0046adf0` crea una patrulla nueva si murió entera, tiene `REGENERATEPATROL` y al barracón le quedan más de uno. `FUN_0046b170` añade un soldado. El sargento: `54a3f0` (empezar en casa), `54e3d0` (salir), `54a610` (volver), `54a650` (pedir más), `54fe00` (en casa). La casa: `acCasa`, msg `4efd50`, con `CASA_DOOR_OPEN`, `CASA_GET_IN`, `CASA_GET_OUT`, `CASA_FORCE_IN`, `CASA_FORCE_OUT` y `CASA_SUBSTRACT_NREGENSOLDIERS`.

**Hecho cuando:** en la 2, `PATR_CARCEL` y `PATR_BUNKER` empiezan dentro, salen con `REXT` y `RINT`, y un barracón destruido ya no da refuerzos.

### [ ] SOL-09 · Lo que le falta al nido

P2 · M · Depende de: SOL-01 · Modelo: Sonnet, tras investigar

**Falta:** oír (`Metrallero`, `510b50`), que otro alemán lo vuelva a ocupar, y las claves `AUTOMATICO`, `ARCO_RAFAGA` y `BUNKER` completas. El búnker es MEC-06.

### [ ] SOL-10 · Lo que le falta a la lancha

P2 · M · Depende de: SOL-01 · Modelo: Sonnet, tras investigar

**Falta:** oír los tiros, el estado 1 de `acclancha` (por leer), el cañón (`FUN_00533f80`), el sprite partido (`.TILES 2`) y `.PUERTA` en su ruta.

### [ ] SOL-11 · Otros avisos de la vista

P2 · M · Depende de: SOL-02 · Modelo: Opus, tras investigar

**Falta:** ver morir a un alemán o a un comando (`ALEMANMUERTO`, `ALIADOMUERTO`), que los occlusores (`FL_OCLUSOR`) tapen, y las vistas `Vista02` (vt `0x6f5d04`) y `Vista03` (vt `0x6f5d5c`). `Vista02` la usan la barrera, las puertas y los vehículos para saber si hay algo delante.

### [ ] SOL-12 · Lecturas pendientes del cerebro

P3 · M · Depende de: SOL-02 · Modelo: Opus, tras investigar

**Falta:** los estados 11 y 20, `ZONAPERMITIDA` (`4da390`), dar la vuelta a la ruta (`MSGA_PATRULLA_INVERT_ROUTE`), el método 16, `FUN_004db360`, `FUN_004db4c0`, y que el comando se entere de que lo han visto (`MSGA_HAS_SIDO_DESCUBIERTO`, `MSGA_ALTO`).

---

## 6. NIV: niveles 1 y 2

### [ ] NIV-01 · Barrera de la carretera (nivel 2)

P1 · L · Depende de: BASE-02; la bocina, de SOL-01; la rotura, de VEH-01 · Modelo: Opus, tras investigar

Hoy la barrera es un dibujo quieto y el camión la atraviesa.

**Falta, en cuatro entregas:**

1. **La barrera** (`acBarrera`, vt `0x6eb67c`, lector `4e1860`, msg `4e2d90`, tick `4e36c0`): sube (`FUN_004e2c40`, paso `4e2780`) y baja (`FUN_004e2ca0`, paso `4e2a50`), con su animación y cortando el paso en el sector de `.XYSECTOR` y con `.VOLCOLISIONSUBIDA`. No baja si su `Vista02` ve algo debajo. Con `.AUTOMATICA`, se cierra sola a los 30 ticks y se abre con la bocina `CLXN`. Un comando la abre y la cierra con la mano. Datos de la 2: `.XYZCONTROL [1319 1210 0]`, `.DISTANCIA [60 110]`, `.AUTOMATICA 0`, `.XYSECTOR [1307 1263]`. Otras misiones usan `.BARRERAGEMELA`.
2. **El barrerista** (`BANPE1_BARRERISTA`, `AcControladorBarrera`, vt `0x6ec320`, lector `4f1330`, msg `4f1e80`, tick `4f2420`): PARADO_EN_ORIGEN, ESPERANDO_VER_AL_PASANTE, ANDANDO_HACIA_BARRERA, ESPERANDO_PARA_CERRAR, BAJANDO_BARRERA, ANDANDO_HACIA_ORIGEN, BARRERISTA_MUERTO y MODO_MYPAUSA. Empieza al oír `CLXN` y ver el vehículo.
3. **El vehículo que espera:** se para ante el obstáculo (`MSGA_ESPERA_OBSTACULO`: `4d8360`, `517cd0`, `51d8a0`), toca la bocina (`51c840`, `BOCINA`, `TIEMPOBOCINA`) y sigue cuando se abre.
4. **La rotura:** `AcExplotaTilesBarrera` (vt `0x6ed614`, lector `505cd0`) la rompe un atropello (VEH-01), con sus tiles `BARR0007` y `BARR0009` y `EXPLOSIONPOINT [1290 1265 0]`.

**Hecho cuando:** el camión alemán llega, pita, el barrerista abre, pasa y cierra. Con el barrerista muerto, el camión no pasa. Un comando la abre con la mano. El camión conducido por el jugador la rompe.

Se reutiliza en `0002`, `0005`, `0010` y `0011`.

### [ ] NIV-02 · Patrullas y alarmas de los dos niveles

P1 · S · Depende de: SOL-03, SOL-04, SOL-08 · Modelo: Sonnet

**Falta:** comprobar con los datos reales:
- **Nivel 1:** la zona `CAMP` con `REAC`, `PATR_NORTE` (con metralleta y `REGENERATE 1`, con `HOME CARCEL_EXT`, que no existe en este mapa) y la patrulla condicionada `pat_cond0`.
- **Nivel 2:** `PATR_CARCEL` (4, en `CASA_CARCEL`, sale con `REXT`) y `PATR_BUNKER` (4, en `BUNKER`, cárcel `CARCEL_INT`, sale con `RINT`, se regenera entera).

### [ ] NIV-03 · Objetivos y huida de los dos niveles

P1 · S · Depende de: FLU-01, FLU-02 · Modelo: Sonnet

**Falta:** jugar los dos niveles de principio a fin en el navegador, ganando y perdiendo de cada manera.
- **Nivel 1:** se gana al volar `RADIOEXP` con los tres comandos vivos, estén donde estén. **No hay huida.** El final sale al apagarse el fuego.
- **Nivel 2:** volar `DEPOSITO` y llevar a los cinco en `CAMION` hasta el sector de `PUNTOHUIDA [1814 1781]`, en cualquier orden.

### [ ] NIV-04 · Puertas giratorias (nivel 2)

P2 · S · Depende de: SOL-08 · Modelo: Sonnet

**Falta:** animar `PBUNK01`, `PCARC01` y la del barracón al entrar y salir (`ANGULOABIERTA` y `ANGULOCERRADA` de `acCasa`: abre, abierta, cierra, cerrada).

### [ ] NIV-05 · Otros elementos de los dos niveles

P3 · S · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:**
- `BANQUETA` (nivel 1): objeto sin función conocida (por leer).
- `.POLYSELECCION MAPA0001.POL` (nivel 2): zonas de selección. Se comparte con VER-08.
- `.XY` de la fase: quizá la posición inicial de la cámara (inf.).

---

## 7. VEH: vehículos, física y pintado

### [ ] VEH-01 · Atropellos y choques

P1 · L · Depende de: BASE-01 · Modelo: Opus, tras investigar

**Falta:** hoy los cascos no tocan a nadie. Matar o apartar a quien pillan, según `.FUERZA` (150 en el camión de la 2) y `.ATROPELLA` (0 en la balsa); chocar entre vehículos; romper lo rompible (`COLISION_DINAMICA`: barreras, minas, `acExplotaEstatico`).

**Original:** método 34 del motor, `FUN_00455b80`. El impacto `ATROPELLO` rompe la barrera (obs.).

**Hecho cuando:** el camión mata a un soldado en la carretera, y no a quien va dentro.

### [ ] VEH-02 · Casco poligonal contra los obstáculos

P2 · M · Depende de: VEH-01 · Modelo: Opus, tras investigar

**Falta:** sustituir nuestra aproximación del camión por la del original (`0043db30`, `0043ac60`, `0043e9d0`), que también falta en la lancha.

### [ ] VEH-03 · Rodadas en la nieve

P2 · M · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** las huellas de neumático: `acPisar .VEHICLE`, el almacén B (`FUN_0057b790`, `578ac0`) y la paleta según `.SNOW`.

### [ ] VEH-04 · Vehículo destruido

P2 · S · Depende de: VEH-01 · Modelo: Sonnet, tras investigar

**Falta:** confirmar si el camión quemado sigue siendo sólido y si su explosión alcanza a los de dentro (hoy siguen vivos).

### [ ] VEH-05 · Empujón de las explosiones

P2 · M · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** `FUN_005752c0`: qué cuerpos empuja y cómo.

### [ ] VEH-06 · Muerte retardada e invencibilidad

P2 · S · Depende de: BASE-01 · Modelo: Sonnet, tras investigar

**Falta:** el impacto de tipo 8, `MSG_SET_INVENCIBLE`, `ENERGIA` y `ENERGIAMAX` del MIS y el grito `ARGH`.

### [ ] VEH-07 · Detalles de pintado

P3 · M · Depende de: BASE-01 · Modelo: Opus, tras investigar

**Falta:** transparencia dentro del agua, sectores superpuestos, el orden de inserción de las entidades, el bit aditivo y `.QUEMA`. Preguntas en [orden-dibujado.md](docs/motor/orden-dibujado.md#abierto).

Los motores nuevos (tanque, raíl, moto, submarino) están en MEC.

---

## 8. FLU: flujo de misión

### [ ] FLU-01 · Objetivos, victoria y derrota

P0 · L · Depende de: BASE-02 · Modelo: Opus

**Investigado:** todo está en [mision.md](docs/motor/mision.md): qué se lee del MIS, la evaluación paso a paso, los ocho códigos de final con su texto, la puntuación, la tabla de los 20 mapas y ejemplos con números.

**Falta:** leer los objetivos, el vehículo y el punto de huida, evaluarlos en cada tick antes que las acciones y avisar al resto del juego. Incluye la energía perdida (evento de tipo 9), el recuento para la puntuación y la retención del final de la 1.

**Hecho cuando:** pasan como tests los ejemplos de `mision.md` §8.1 y §8.2 con los datos de la 1 y de la 2, y el motor emite el final y los avisos por el bus.

### [ ] FLU-02 · Pantallas de final y siguiente misión

P1 · L · Depende de: FLU-01, FLU-03 · Modelo: Sonnet

Los textos, la música, las fórmulas y lo que enseña el original están en [mision.md](docs/motor/mision.md) §4 y §6. Con cualquiera de estas pantallas, la simulación está parada. Mandan las decisiones de menús de CLAUDE.md.

- [ ] **FLU-02.1 · Avisos y derrota** (M). **Decidido por el usuario:**
  - al morir el primer comando sale el aviso con el texto `IAMU` de `GLOBAL.STR` y dos opciones: continuar la misión o reiniciarla;
  - los avisos llevan el título «JUEGO TERMINADO», como en el original, aunque la partida siga;
  - los demás avisos se cierran y se sigue jugando. En la derrota, «Reiniciar nivel» y «Menú principal».
  - Los textos de final de la 1, los que enseña el original: `IOK2` y `ALOL`. No se usan sus `MIOK` y `FAIL`.
- [ ] **FLU-02.2 · Pantalla de logros** (M). Al ganar, como la del original pero adaptada. **Decidido por el usuario:** sobre el fondo estándar de los menús de inicio y de pausa, con los elementos y las condecoraciones del original, y **sin la clave** de la misión siguiente:
  - bajas enemigas: soldados, vehículos y edificios destruidos, cada uno con su icono (casco, tanque y edificio);
  - tiempo de misión, daño recibido y mérito de la misión, de 0 a 3 estrellas cada uno;
  - mérito acumulado hacia el ascenso (0 a 5 estrellas), y el rango con su nombre y su insignia; si se asciende, se dice (`4ASC`, `PROM0000.RLE`);
  - «Siguiente misión» (la del `NUMMISION` siguiente que esté importada, de `DATOS/MISIONES/MISIONES.DAT`), «Reiniciar nivel» y «Menú principal».
  - **Los gráficos:** `RECURSOS/BMPS/SYSTEM/MISC/PUNT000.BMP` (344 × 480) es la mitad izquierda, con los iconos y los rótulos ya pintados; `PUNT001` a `PUNT011` (296 × 480), la derecha, con el uniforme, la insignia y el nombre de los 11 rangos, de cabo furriel a mariscal de campo. Se recortan los iconos y las insignias con `pnpm convert:ui`, para que no se vea el borde sobre nuestro fondo; los rótulos y los nombres se escriben con la letra de los menús. Los nombres que valen son los pintados, en castellano; los de `GLOBAL.STR` (`4000` a `4010`) mezclan inglés.
  - El total de méritos se guarda en el navegador con el avance de la campaña (FLU-06 lo amplía).

**Hecho cuando:** en la 1 y en la 2, cada final y cada aviso sale con su texto y su música, y la pantalla de logros da las estrellas de los ejemplos de `mision.md` §8.3 y cabe a 800 × 360 y en escritorio. El usuario da el visto bueno a la pantalla.

### [x] FLU-03 · Textos y objetivos de cada misión

Hecho en `f6342a8`. Cada misión tiene su `texts.json` ([str.md](docs/formatos/str.md)); las frases de los objetivos y de la huida se escriben a mano en [tools/objectives-es.json](tools/objectives-es.json).

- La interfaz no puede importar `src/engine/map/missionAssets.ts`. UI-02, FLU-02 y FLU-04 leen `texts.json` desde un módulo de la interfaz; la primera que se haga lo crea, y quita `texts` de `missionAssets.ts` si el motor no lo usa.
- Las erratas de los originales («zóna», «Ïcaro», «Febero») se conservan. El título de la 0009 es distinto en `MB09.STR` y en `GLOBAL.STR`: vale el de `MBnn.STR`.

### [ ] FLU-04 · Jugar una misión suelta: carrusel de misiones

P1 · M · Depende de: BASE-04, FLU-03 · **Nuestro**, decidido por el usuario · Modelo: Sonnet

**Falta:** una opción «Jugar misión» en el menú de inicio, que abre un carrusel horizontal con la ilustración y el nombre de cada misión. Tocar una ilustración empieza esa misión, con su briefing.

- **La ilustración:** la del original, `BRIEFING/BRnn_RE.BMP`. Están las 20. Son de 640 × 480 y a la derecha llevan texto: hay que recortar la ilustración. El recorte que sirve para todas, sin borde ni rótulos, es de 377 × 282 px desde `(13, 30)`.
  - El número `nn` es el del guion de la misión (`.INTROSCRIPT`), no el del mapa ni el de la misión: la 3 y la 4 van cruzadas (FLU-08).
  - La recorta `pnpm convert:mission` y se guarda en `assets/`, como el resto.
- **El nombre:** el título de `MBnn.STR` (FLU-03), con el número de misión, la fecha y el lugar.
- **El orden:** el de la campaña (`NUMMISION`). Salen solo las misiones ya importadas.
- **Manejo:** arrastrar con el dedo, con parada en cada misión; flechas y Enter en el teclado; Esc vuelve al menú.
- **Aspecto:** el de los menús actuales ([CLAUDE.md](CLAUDE.md)), con la misma letra y sin cajas.
- **Carga:** las ilustraciones no retrasan el arranque: se piden al abrir el carrusel.

**Decidido por ahora:** todas las misiones importadas están abiertas desde el principio. **Supuesto:** jugar una suelta no cambia el avance de la campaña, y al terminarla se vuelve al carrusel.

**Hecho cuando:** las dos misiones salen con su ilustración recortada, sin restos de texto, y en un móvil apaisado y en escritorio se elige la 2 y empieza; volver y elegir la 1 también funciona. `?nivel=` sigue sirviendo.

### [ ] FLU-05 · Guion propio de cada misión

P2 · M · Depende de: FLU-01 · Modelo: Sonnet

**Falta:** el sistema para los comportamientos de `ClassIntendenciaNN`: un módulo por misión (`src/sim/missions/<id>.ts`) con ganchos de tick, de evento y de evaluación (el método 10 del original puede vetar el final). La lista de subclases, con sus direcciones, está en [mision.md §5](docs/motor/mision.md#5-las-subclases): al menos 12 cambian el final con código propio y 9 añaden objetivos que no están en el MIS. El guion de cada mapa se hace en su tarea MAP. La 0000 usa el suyo para la marca de la radio (`RADI0000.RLE`).

### [ ] FLU-06 · Guardar y cargar partidas en el navegador

P1 · L · Depende de: BASE-05, FLU-04 · Modelo: Opus

**Falta:** activar «Guardar partida» y «Cargar partida», ya puestos en los menús y desactivados. Todo se queda en el navegador del jugador: sin servidor ni cuenta.

- **Dónde:** propuesta, `IndexedDB` para las partidas, porque el estado del mundo puede no caber en `localStorage`. Las preferencias siguen en `localStorage`, como hoy. Pedir almacenamiento persistente donde se pueda, para que el navegador no lo borre.
- **Qué guarda:** el estado de BASE-05, la misión, la cámara, la selección, el tiempo de juego, la fecha y la versión del formato. Aparte, el avance de la campaña: hasta qué misión se ha llegado.
- **Del motor** ([gameSession.ts](src/engine/game/gameSession.ts)): guardar aparte el comando seleccionado, el verbo armado (`armed`) y el soldado del ojo (`watched`); al cargar, `restore` antes de `start()` y del primer frame, y `loop.tick = world.tick`. Comprobar que salen solos las teselas de las ruinas y los sonidos unidos a personajes y objetos. Se pierden las marcas de los toques y las voces a medio sonar.
- **La lista:** cuatro huecos. Los ocupados, con la ilustración y el nombre de la misión (los de FLU-04), la fecha y el tiempo. Se puede sobrescribir y borrar, con confirmación. Solo guarda el jugador: no hay guardado automático.
- **Cargar** funciona desde el inicio y desde la pausa, y espera a que esté todo cargado, como al empezar.
- **Si algo falla:** sin espacio, con el almacenamiento bloqueado o en una ventana privada, se dice y la partida sigue. Una partida de otra versión que no se pueda leer se enseña como incompatible, y no se borra sola. Hay que capturar dos errores: `SaveError`, de `restore`, y el `SyntaxError` de `JSON.parse` si el texto está cortado.
- No se guarda durante el briefing ni con la misión ya terminada.

**Dónde va el código:** un módulo de almacenamiento sin Vue ni Pixi. La interfaz pide guardar y cargar por el bus; el motor entrega y recibe el estado.

**Hecho cuando:** se guarda en la 2 con el camión en marcha y una bomba contando, se cierra el navegador, se vuelve a abrir, se carga y todo sigue en el mismo punto. Hay tests de sin espacio, versión antigua y datos dañados.

### [ ] FLU-07 · Dificultad

P3 · S · Depende de: SOL-02 · Modelo: Sonnet, tras investigar

**Falta:** `SKILL` (`56c960`, por leer) y qué cambia en los soldados.

### [ ] FLU-08 · Briefing animado

P1 · L · Depende de: BASE-04, UI-07 · Modelo: Opus, tras investigar

Antes de jugar, la cámara recorre el mapa siguiendo un guion, con la voz del oficial y sus subtítulos, las dos cosas en castellano.

**Falta:**
- un parser del guion en `src/formats` y su JSON por misión, generado por `pnpm convert:mission`;
- un reproductor que mueva la cámara y dispare las voces, puro y con tests, que el motor aplica a su cámara;
- los subtítulos en castellano (abajo), legibles en móvil;
- saltarlo con un toque o con el teclado, y volver a verlo desde la pausa (**nuestro**);
- la pausa: al ocultarse la página se paran la voz y la cámara, y siguen donde estaban;
- que la simulación, los toques y los verbos no actúen hasta que acabe.

**Qué parte del guion se usa.** Cada `BRIE00NN.SCR` tiene los bloques `HISTORIA`, `RENDER`, `PASO 1` a `PASO n` y `FINAL`. Se importan **solo los `PASO`**. `HISTORIA` y `RENDER` son el vídeo, las imágenes fijas (`BRnn_*.BMP`), su música (`MBRnn.WAV`) y su narración (`BnnH.WAV`, `BnnB.WAV`): fuera.

**Los subtítulos, traducidos.** Las voces están en castellano (lo confirma el usuario), pero los 112 textos de los guiones están en inglés. El original no trae escrito en castellano lo que dice el oficial en los pasos, así que hay que escribirlo:
- el subtítulo dice lo mismo que la voz. El texto inglés sirve de guía, pero manda la locución: si no coinciden, se transcribe la voz;
- los textos van en un fichero propio y versionado, por nombre de WAV (por ejemplo, `tools/briefing-es.json`), y el conversor los pone en el JSON de cada misión. El inglés no llega al juego;
- los nombres y el tono, como en los textos que el original sí trae en castellano (`MBnn.STR` y `MAPAnnnn.STR`): boina verde, conductor, repetidor…;
- si falta la traducción de una voz, la conversión falla;
- quien no pueda escuchar las voces traduce desde el inglés, marca los textos como pendientes de cotejar y pide al usuario que los revise.

Se pueden traducir por misiones, con cada mapa.

**El formato (obs., en los datos):** una orden por línea, `<número> ORDEN #parámetros`. Las que salen en los `PASO` de las 20 misiones:

| Orden | Qué hace |
| --- | --- |
| `STARTWAVE #voz.WAV %subtítulo` | empieza la voz con su texto, en inglés |
| `WAITWAVE` | espera a que acabe |
| `SETPOS #[x y]` o `#B ENTIDAD` | pone la cámara en un punto o en una entidad |
| `STARTGOTO #[x y]` o `#B ENTIDAD`, a veces con `$n` | la lleva hasta ahí |
| `WAITGOTO` | espera a que llegue |
| `SETZOOM #z` | pone el zoom |
| `STARTZOOM #z` con `L`, `M`, `N` o `R` | lo cambia poco a poco |
| `WAITZOOM` | espera a que acabe |
| `VIDEO #0` o `#1` | por leer; quizá oculta y enseña el mapa (inf.) |

**Original:**
- `ClassIntroScript` (vt `0x6f2ebc`), con una clase por orden (`ClassElemIntroScript…`). El lector es `FUN_0058eae0`, que separa cada línea con `%ld %s %s` (obs.).
- Zoom: constructor `58bcd0`, ejecución `58dcd0`, que llama a `FUN_0059cff0` de la cámara. La letra elige dos constantes: `R` 0,03 y 0,06; `N`, o ninguna, 0,015 y 0,03; `L` 0,0075 y 0,015; `M` 0,00325 y 0,0075 (obs.; inf. que son velocidad mínima y máxima).
- Movimiento: ejecución `58db20`, que llama a `FUN_0059e740` con los valores 50 y 3,5 por defecto (obs.).
- Por leer: qué son `$n` y el número del principio de la línea (quizá una espera, inf.), la curva de frenada de la cámara, y si el juego corre por detrás.

**Rarezas de los datos que el parser tiene que aguantar (obs.):**
- `WAITGOT0`, con un cero, en `BRIE0003`;
- líneas sueltas, `0000` en `BRIE0001` y `\\n…` en `BRIE0001` y `BRIE0005`, que parecen notas;
- nombres que no son entidades del MIS: `BANPE_ESTATUA` y `BAP1_HOTEL` (mapa 0002), `STUKA01` y `STUKA02` (0004), `STUKA01` (0019), `INTERRUPTOR4` (0010) y `COMMANDO` (0012). Alguno puede ser un volumen del mapa. Ver qué hace el original con los que no existen.

**El guion no lleva el número del mapa.** El de cada misión lo dice `.INTROSCRIPT` en su MIS. Suele coincidir con el número de misión (la 0018, que es la 7, usa `BRIE0007`), salvo en dos que van cruzadas: la misión 3 (0003) usa `BRIE0004`, y la 4 (0002), `BRIE0003`. En total son 112 voces y 624 s, entre 14 y 59 s por misión.

**Hecho cuando:** en la 1, la cámara empieza en `[407 622]` con zoom 0,8 y pasa por `RADIOEXP` y por cada comando a la vez que la voz los nombra, y al acabar o al saltarlo se puede jugar. Los subtítulos están en castellano y dicen lo que dice la voz. Un test lee los 20 guiones sin órdenes desconocidas.

---

## 9. UI: interfaz y sonido

### [ ] UI-01 · Indicador de alarma

P1 · S · Depende de: SOL-03 · Modelo: Sonnet

**Falta:** convertir `ALARMA00` a `ALARMA03` y enseñarlas mientras dura la alarma (`FUN_005db9a0`, `5dba30`). Confirmar que es la «alarma naranja».

### [ ] UI-02 · Pantalla «Mapa y objetivos» en la pausa

P1 · M · Depende de: FLU-01, FLU-03 · **Nuestro**, decidido por el usuario: el original lo enseña en un cuaderno durante la partida · Modelo: Sonnet

**Falta:** una opción «Mapa y objetivos» en el menú de pausa, que abre una pantalla con tres cosas:

- **El minimapa:** el mapa entero reducido, generado al convertir desde el propio mapa. El del original (`LIBRnnnn.RLE`, con `.MAP [ .SCALE .XY .BITMAP ]`) está dibujado a mano sobre la hoja del cuaderno y no se usa. Encima, los comandos, los objetivos y el punto de huida. Sin soldados: sería ayudar más que el original.
- **Los objetivos:** la lista de FLU-03, con los cumplidos marcados según FLU-01.
- **Las pistas** de la misión, las de `MBnn.STR` que el original pone en el cuaderno («Puede ser útil robar un bote hinchable»). Son varias frases: tienen que poder desplazarse con el dedo sin tapar el minimapa ni los objetivos.

Con el juego parado, como el resto de la pausa. Se vuelve a la pausa con el botón, con Esc o con el gesto de atrás.

**Cuidado con el sitio:** la pausa pasa de seis a siete opciones. A 44 px cada una ya son 308 px, sin contar el título, en una pantalla de 360 de alto. Hay que comprobar que caben sin bajar de 44, o repartirlas. Orden propuesto: Continuar, Mapa y objetivos, Guardar partida, Cargar partida, Opciones, Reiniciar nivel, Menú principal.

**Al integrar,** el PM cambia en CLAUDE.md la lista de opciones de los menús de inicio y de pausa.

**Hecho cuando:** en la 1, a 800 × 360, se ven el minimapa con los tres comandos en su sitio y el objetivo del repetidor, que aparece cumplido después de volarlo, y se leen todas las pistas.

### [ ] UI-03 · Rótulos

P2 · S · Depende de: FLU-03 · Modelo: Sonnet

**Falta:** convertir y enseñar el nombre de los elementos (`.TIP`, `TOLTIP_*`), adaptado al dedo.

### [ ] UI-04 · Sonidos que faltan

P1 · M · Depende de: nada; cada sonido se conecta en su tarea · Modelo: Sonnet

**Falta:** convertir estos efectos de la tabla `0x770c00`.

| Para | Códigos |
| --- | --- |
| Soldados | `ATAK` `DETE` `SOLD` `ESPI` `PASO` `LADR` `MUER` |
| Comandos | `ARGH` `PASW` `SBAL`; comprobar `SBAR` y `CBAR` contra `RABS` y `RABC` |
| Alarma | `SIRN` `TELF` |
| Armas | `MIRI` `DIS1` `XGRA` `TNKS` `METT` `MXPL` |
| Vehículos | `CLXN` `CLBA` `CLTR` `TREN` `FTRN` `AUGI` `AUG2` `AVIO` `SMIS` |
| Mecanismos | `ELEC` `ELSH` `APEL` `PRES` `ESCL` `HANG` `CHOR` |
| Ambiente | `GRIL` `BIRD` `MBIR` `WIND` |

### [ ] UI-05 · Sonido ambiente

P3 · S · Depende de: UI-04 · Modelo: Sonnet, tras investigar

**Falta:** grillos, pájaros y viento, con la regla del original (por leer).

### [ ] UI-06 · Prueba en un móvil real

P1 · S · Depende de: nada · La hace el usuario · Modelo: ninguno, la hace el usuario

**Falta:** cambiar de aplicación, bloquear el teléfono, rendimiento con el mapa más grande y tamaño de la pila con muchos verbos (el espía y el zapador son los que más llevan).

### [ ] UI-07 · Voces del briefing, restauradas

P1 · M · Depende de: nada · Modelo: Sonnet

**Las voces no se copian tal cual: hay que restaurarlas**, como todo el audio del juego.

**Falta:** añadir a `pnpm convert:audio` un grupo para las 112 voces de los `PASO` (`DATOS/BRIEFING/WAVE/BnnTmm.WAV`), sacando la lista de los guiones. El original es PCM mono de 8 bits a 11.025 Hz, un formato que el conversor ya admite. Se usa el perfil **Restaurada** de [tools/audio-processing.ts](tools/audio-processing.ts), con los ajustes de las voces, siempre desde el original y siguiendo la [guía](tools/README.md#pnpm-convertaudio). Hay que:
- comprobar de oído que la reducción de ruido va bien con esta voz, que son frases largas y no gritos cortos, con unas muestras en `pnpm audio:preview`. Si no va bien, proponer el ajuste al usuario;
- comprobar que duran lo mismo que el original, porque el guion espera a que acaben;
- cargar solo las de la misión que se juega. Las 20 misiones suman unos 14 MB en 16 bits, y se pueden añadir con cada mapa.

**Hecho cuando:** las voces de las misiones 1 y 2 están en `assets/audio/`, los tests de duración y canales pasan con `COMMANDOS_ORIGINAL` definida y el usuario ha dado el visto bueno a las muestras.

### [ ] UI-08 · Comprimir el fondo del menú

P1 · S · Depende de: nada · Modelo: Sonnet

**Falta:** el fondo del menú, `assets/menus/background-wide.png` (2560 × 1024), pesa 5,2 MB y es de lo primero que se descarga. Hay que:

- pasarlo a WebP, o a otro formato que abran todos los navegadores del juego, sin cambiar las medidas. Tope propuesto: 1 MB;
- probar varias calidades y comparar cada una con el PNG, ampliadas: el fondo es oscuro y con grano, y ahí se notan antes los bloques y las bandas;
- cambiar el fichero que carga [GameMenu.vue](src/components/GameMenu.vue) y el test que comprueba su nombre ([GameMenu.spec.ts](src/components/__tests__/GameMenu.spec.ts));
- sacar el PNG de `assets/` y guardarlo en `source-data/menus/` de la carpeta principal, no en la copia del agente: es el de partida si hay que volver a comprimirlo.

**Hecho cuando:** el menú de inicio y el de pausa se ven igual que antes a 800 × 360 y en escritorio, el fondo pesa menos del tope y el usuario ha dado el visto bueno a la comparación.

---

## 10. MEC: mecánicas nuevas de los demás mapas

Ninguna aparece en las misiones 1 y 2. Cada una se hace **antes** de importar su primer mapa. Lo que hacen las clases está por leer salvo que se diga: aquí están su dirección, sus claves y sus estados, sacados del ejecutable.

En todas, **hecho cuando**: hay reglas puras con tests, funciona en el primer mapa que la usa y `docs/motor/` la explica.

### [ ] MEC-01 · Cajas de armas, balas y bombas

P2 · M · Depende de: VER-10 · Mapas 0002 0011 0018 · Modelo: Sonnet, tras investigar

- `acRecarga` (vt `0x6eeb18`, lector `525e90`, msg `526340`): suma `.BALASRECARGA` al arma `.TOKENARMA`. La caja del francotirador de la 0002 da 3.
- `acRecogeArma` (vt `0x6eeb74`, lector `526680`, msg `526c30`): da el arma con `.BALASINICIALES` (metralleta de la 0002: 50). `.FLAGSRECOGER` dice quién puede cogerla.
- `acCogeBombas` (vt `0x6eca24`, lector `4f8690`, msg `4f89a0`): bombas, según `.TOKENBOMBAS`.

`refill` y `pickWeapon` ya existen en [src/sim/verbs.ts](src/sim/verbs.ts), sin usar.

### [ ] MEC-02 · Puertas de alambrada

P2 · M · Depende de: BASE-02 · Mapas 0003 0004 0005 0012 · Modelo: Sonnet, tras investigar

- `acPuertaCandado` (vt `0x6ee9a4`, lector `524390`, msg `524d80`, tick `525100`): Cerrada, Abriendo, Abierta y Cerrando; `RECORRIDO`, `LADOCERRADO`, `ACELERACION`, `CAMBIARSECTOR`, `XYSECTOR`, `ENVIAREVENTO` y `DESCUBREESPIA`. Sonido `ESCL`.
- `acAnchoVariable` (vt `0x6ea78c`, lector `4d4d50`, msg `4d4be0`): el ancho del dibujo cambia al abrir.

### [ ] MEC-03 · Interruptores y verja

P2 · M · Depende de: BASE-02 · Mapas 0003 0010 0012 0017 0020 · Modelo: Sonnet, tras investigar

- `acInterruptor` (vt `0x6eda3c`, lector `50b0a0`, msg `50ad40`, tick `50b6a0`): `ESTADOINICIAL`, `EVENTOACT` y `EVENTODES`. Sonido `SWCH`.
- `acInterruptor12` (vt `0x6edad8`, lector `50b740`, msg `50bb10`): palanca con `OBJETO`.
- `acPuertaAnmEvento` (vt `0x6ee91c`, lector `523720`, msg `523d90`, tick `524080`): verja que se abre con `EVENTOABRIR` y `EVENTOCERRAR`; `PUERTAMORTAL` mata al cerrar (inf.).

### [ ] MEC-04 · Líneas de disparo de eventos (*triplines*)

P2 · M · Depende de: BASE-02 · Mapas 0003 0008 0012 0017 · Modelo: Sonnet, tras investigar

Líneas en el suelo que mandan un evento cuando las cruza uno de sus `BICHOS` (`*` es cualquiera). Se leen en `56c960`, `59a1d0` y `5ad030`. Mensaje `MSGA_TRIPLINE`. Claves `XY`, `MENS`, `ID`, `BICHOS`, `ONEWAY`, `ONESHOT` y `MSGABICHO`.

### [ ] MEC-05 · Alambrada electrificada

P2 · M · Depende de: MEC-03, MEC-04 · Mapa 0003 · Modelo: Sonnet, tras investigar

`acSerElectrocutado` (vt `0x6eedd0`, lector `52abb0`, msg `52a4b0`, tick `52acb0`): muere quien cruza sus `IDTRIPLINES`, salvo con la corriente cortada (`EVENTO`). Sonidos `ELSH`, `ELEC` y `APEL`. Volúmenes `CHISPAS`.

### [ ] MEC-06 · Búnker y torre

P2 · L · Depende de: SOL-09 · Mapas 0003 0010 0011 0012 0017 · Modelo: Opus, tras investigar

`acBunker` (vt `0x6eba78`, lector `4e6700`, msg `4e76e0`, tick `4e74e0`, oído `4e7170`): puesto cerrado que dispara desde dentro y al que hay que vaciar o volar.

### [ ] MEC-07 · Socavones: puentes, vías y presa

P2 · M · Depende de: BASE-02 · Mapas 0002 0003 0011 0017 · Modelo: Sonnet, tras investigar

`acSocavon` (vt `0x6eeff4`, lector `52d0a0`, msg `52d680`, tick `52da80`): un trozo del mapa que la explosión hunde, con `TILEANTIGUO`, `TILENUEVO`, `VOLUMEN` y `EVENTO`. La 0011 tiene 53 y la 0002, 52, casi todos traviesas de la vía.

### [ ] MEC-08 · Motor sobre raíl

P2 · M · Depende de: BASE-01 · Mapas 0002 0006 0010 0011 0012 0016 0017 · Modelo: Opus, tras investigar

`MotorRail` (vt `0x6dec5c`): moverse por una lista de puntos `.RAIL`. Lo usan el tren, el tranvía, el teleférico, la vagoneta y el puente.

### [ ] MEC-09 · Tren y tranvía

P2 · XL · Depende de: MEC-07, MEC-08, VEH-01 · Mapas 0002 0010 0011 0016 · Modelo: Opus, tras investigar

- `acTren` (vt `0x6efb04`, lector `535af0`, msg `536780`, tick `536750`): recorrido y bocina `CLTR`.
- `acChocaTren` (vt `0x6ec718`, lector `4f5d50`, msg `4f5f80`, tick `4f61e0`) y `acEmbiste` (vt `0x6ed064`, lector `4fe6e0`, msg `4fe7e0`): choque y descarrilamiento.
- `acLapa` (vt `0x6edc14`, lector `50d2a0`, msg `50d140`, tick `50d3e0`): vagones enganchados.
- `AcEvitaTren` (vt `0x6ed0b4`, lector `4fef50`, msg `4ff2c0`, tick `4fef90`): los personajes se apartan.
- `acContrBarreraTren` (vt `0x6ec4e8`, lector `4f2ca0`, msg `4f2f90`, tick `4f2dc0`): barreras del paso a nivel, sobre NIV-01.
- `acPSChispas`: chispas al frenar. Sonidos `TREN` y `FTRN`.

### [ ] MEC-10 · Teleférico y vagoneta

P2 · M · Depende de: MEC-08 · Mapas 0006 0017 · Modelo: Sonnet, tras investigar

`acShuttle` (vt `0x6eefb8`, lector `52c080`, msg `52c7c0`, tick `52cdd0`): `RAIL` y `AUTOGO`; se sube, viaja y se baja. Mandos: `ClassAcControlShuttle` (vt `0x6ecc18`, lector `4faf20`).

### [ ] MEC-11 · Tanque: motor, torreta y cañón

P2 · L · Depende de: VEH-01 · Mapas 0002 0004 0005 0009 0011 0017 0019 0020 · Modelo: Opus, tras investigar

- `MotorTanque` (vt `0x6df3ec`): giro sobre sí mismo (inf.).
- `acTorreta` (vt `0x6ef89c`, lector `5343b0`) manejada por el jugador: apuntar y disparar con el toque. Claves `RAFAGA`, `ALCANCE`, `RECARGA`, `IMPACTO`, `ARCO`, `ALCANCEMINIMO` y `TIPODISPARO CANON` (`FUN_00533f80`). El tanque aliado de la 0002 dispara ráfagas de 10 a 1000; los de la 0004, cañón cada 30 ticks y nunca a menos de 300.
- La torreta del blindado `SDK`, que anda con `MotorAuto`, en 0007, 0011, 0016 y 0018.
- Resistencia, explosión y restos.

### [ ] MEC-12 · Tripulación alemana de tanque

P2 · L · Depende de: MEC-11, SOL-02 · Mapas 0004 0005 0007 0009 0011 0015 0016 0017 · Modelo: Opus, tras investigar

`acCTanque` (vt `0x6ecbd4`, lector `4fa2f0`, msg `4fab90`, tick `4faa20`): ver, perseguir, apuntar con la torreta y reaccionar a la alarma. `NOVERHASTA`. También `ClassAcTanque` (vt `0x6ef664`, lector `531960`, msg `5315d0`, tick `532360`).

### [ ] MEC-13 · Cañón fijo

P2 · L · Depende de: MEC-11 (el proyectil) · Mapas 0005 0008 0018 0020 · Modelo: Opus, tras investigar

- `acCanon` (vt `0x6ebd18`, lector `4ea6e0`, msg `4eb150`, tick `4ebac0`): `GIRO 180`, `TORRE 50` y `ALCANCE_MINIMO 200` en la 0018. Lo puede usar un comando.
- `acCanonero` (vt `0x6ebe70`, lector `4ebee0`, msg `4ed460`, tick `4ed1f0`): su artillero. Se parece al del nido.

### [ ] MEC-14 · Minas

P2 · S · Depende de: VEH-01 · Mapa 0006 (28) · Modelo: Sonnet, tras investigar

`acMina` (vt `0x6eddd4`, lector `5121b0`, msg `511aa0`, tick `5123f0`): `RADIOACCIONMINA`, `POTENCIAMINA` y `PESOACT`. El zapador puede desactivarlas (`MSG_MANIPULA_BOMBA`).

### [ ] MEC-15 · Autogiro

P2 · M · Depende de: FLU-01 · Mapa 0006 · Modelo: Sonnet, tras investigar

`acAutogiro06` (vt `0x6ea7d8`, lector `4d55d0`, msg `4d5700`, tick `4d5a90`): huida de la misión. Sonidos `AUGI` y `AUG2`.

### [ ] MEC-16 · Interfonos y petición de ayuda

P2 · M · Depende de: SOL-03 · Mapas 0002 0006 · Modelo: Opus, tras investigar

- `acInterfono` (vt `0x6ed91c`, lector `50aa00`, msg `50a620`, tick `50aba0`) y su vigilante, `acContInterfono` (vt `0x6ec890`, lector `4f6b90`, msg `4f6f30`, tick `4f7290`): el teléfono suena (`TELF`) y, si nadie contesta en `.ESPERA`, salta la alarma (inf.).
- `acBuscaAyuda` (vt `0x6ebbf0`, lector `4e9170`, msg `4e92c0`): el motorista de la 0002 va a avisar y manda `RAYU`.

### [ ] MEC-17 · Moto

P2 · S · Depende de: VEH-01 · Mapa 0002 · Modelo: Sonnet, tras investigar

`MotorCiclo` (vt `0x6defec`). Con MEC-16.

### [ ] MEC-18 · Barca de madera

P2 · S · Depende de: BASE-01 · Mapas 0017 0018 0019 · Modelo: Sonnet, tras investigar

`acBarcaMadera`: barca que no se pliega, sobre las reglas de la balsa. En `src/sim/objects.ts` ya está su máscara.

### [ ] MEC-19 · Paisaje de África

P2 · M · Depende de: BASE-04 · Mapas 0004 0008 0009 0015 · Modelo: Sonnet

`TIPOTERRENO 1`: colores del cono de visión, chispas de arena, y los uniformes y animaciones de desierto. El port ya usa los colores de África, pero como color de alerta del cono en todos los mapas (**nuestro**, [visionLayer.ts](src/engine/game/visionLayer.ts)): allí se confundirían. La alerta pasa a ser **roja en todos los mapas** (decidido por el usuario), y el naranja queda para el cono normal de África. Faltan también las pisadas: hoy solo se dejan en el sector de tipo 2.

### [ ] MEC-20 · Variantes de `acExplotaEstatico`

P2 · M · Depende de: BASE-02 · Mapas 0006 0015 0017 · Modelo: Sonnet, tras investigar

La radio y el depósito ya explotan. Faltan `TIEMPO`, `EVENTO`, `EVENTOCTILES`, `CAMBIATILES` por fases, `IMPACTOS`, `SONFIS`, `SECEXPLO`, `EXPLCASA` y las que no llevan `.VOLTOKENLLAMAS`. Clase `vt 0x6ed538`, lector `503f00`, msg `501b40`, tick `4ff6b0`.

### [ ] MEC-21 · Personajes que no combaten

P2 · M · Depende de: SOL-07 · Mapas 0004 0012 0013 · Modelo: Sonnet, tras investigar

El piloto (0004) y el preso (0012 y 0013) llevan `auQuieto`: están quietos hasta que un comando llega a ellos (inf.) y después se manejan. Faltan sus retratos, su energía y sus voces, y que su muerte pierda la misión.

### [ ] MEC-22 · Grupo de prisioneros

P2 · M · Depende de: MEC-21, MEC-02 · Mapa 0012 · Modelo: Opus, tras investigar

- `acLider` (vt `0x6edc48`, lector `50da00`, msg `50e010`): el preso guía a los demás, con `FORMACION`.
- `acSeguir` (vt `0x6eed60`, lector `5299f0`, msg `529700`, tick `529e10`): los que lo siguen y suben con él al vehículo.
- `acCarcelAbierta` (vt `0x6ebea8`, lector `4edf10`, msg `4ee550`, tick `4ee8a0`).

### [ ] MEC-23 · Gasolina y fuego en el suelo

P2 · L · Depende de: MEC-04, MEC-20 · Mapas 0012 0015 · Modelo: Opus, tras investigar

- `acGasolina12` (vt `0x6ed6ec`, lector `507160`, msg `506bc0`, tick `507fe0`): la mancha que arde.
- `acGrifo12` y `acValvula15`: la abren. No tienen clase propia con ese nombre; se registran en `FUN_006cf7b0` (por leer cuál es la suya).
- `acSerIncinerado` (vt `0x6eef20`, lector `52bdc0`, msg `52bec0`, tick `52bdd0`): 24 personajes de la 0012 pueden morir quemados.

### [ ] MEC-24 · Puente móvil

P2 · S · Depende de: MEC-03, MEC-08 · Mapa 0012 · Modelo: Sonnet, tras investigar

`acPuente12` (vt `0x6ee8bc`, lector `522d40`, msg `522a30`, tick `523340`): `ORIGEN`, `DESTINO`, `XYSECTOR`, `VELOCIDAD` y `ABIERTO`.

### [ ] MEC-25 · Avión

P2 · L · Depende de: MEC-21, FLU-01 · Mapa 0004 · Modelo: Opus, tras investigar

`acAvionA4`, clase `ClassAcAvion` (vt `0x6ea924`, lector `4d6f70`, msg `4d6a50`, tick `4d7bf0`): lo pilota el piloto y despega para huir.

### [ ] MEC-26 · Submarino, esclusas y hangar

P2 · XL · Depende de: MEC-02, NIV-01 · Mapa 0005 · Modelo: Opus, tras investigar

- `acSubmarino` (vt `0x6ef094`, lector `530040`, msg `52f7f0`, tick `5312e0`) y `MotorSub` (vt `0x6df314`).
- `acControlCompuerta` (vt `0x6ecb24`, lector `4f9800`, msg `4f92a0`, tick `4f8e70`): mando de las esclusas.
- `acOjoDistante` (vt `0x6edf70`, lector `5156e0`, msg `515790`): vista que avisa a un `CONTROL` (inf.).
- `acHangar05` (vt `0x6ed76c`, lector `5085f0`, msg `508ae0`, tick `508970`): puerta que se abre con un `EVENTO`. Sonido `HANG`.
- `acSpriteVar` (vt `0x6ef060`, lector `52f160`, msg `52efa0`): sprite de tamaño variable.

### [ ] MEC-27 · Ingenieros del puente

P2 · M · Depende de: MEC-03, SOL-02 · Mapa 0010 · Modelo: Opus, tras investigar

`acIngeniero10` (vt `0x6ed874`, lector `508e20`, msg `5093b0`, tick `50a080`). Estados: esperando peligro, corriendo a poner la bomba, poniéndola, huyendo y misión cumplida. Claves `XYZPUNTOPONERBOMBA`, `EVENTOPELIGRO` y `EVENTOYANOHACEFALTA`. Son el objetivo de la misión.

### [ ] MEC-28 · Perros

P2 · L · Depende de: SOL-02 · Mapa 0017 (4) · Modelo: Opus, tras investigar

`acPerro` (vt `0x6ee438`, lector `518ec0`, msg `51b340`, tick `51c7a0`) y `MotorPerro` (vt `0x6deb84`). Estados: junto al amo, volviendo, escaneando, entre el amo y la presa, vigilando, a por la presa, saltando para morder, reculando, buscando, patrullando y ladrando. Claves `AMO` y `LADRADOR`. El ladrido `LADR` se oye a 300.

### [ ] MEC-29 · Soldados que tiran al blanco

P3 · S · Depende de: SOL-02 · Mapa 0020 · Modelo: Sonnet, tras investigar

`acTiroAlBlanco` (vt `0x6ef834`, lector `532ba0`, msg `533900`, tick `533bc0`): rutina de `BAPDIANA1` y `BAPDIANA_MIRA_SUR`, como la de fumar, con `POSBLANCO` y `POSMIRARIMPACTOS`.

### [ ] MEC-30 · Dibujos especiales del mapa

P2 · M · Depende de: BASE-04 · Mapas 0003 0005 0006 0020 · Modelo: Opus, tras investigar

`.EXTRASPRITES 1` (0003 y 0005; por leer qué activa), volúmenes `CHISPAS` (0003 y 0016) y `POLYZOOM` (0006 y 0020; `FUN_00618390`, por leer).

### [ ] MEC-31 · Personajes que empiezan dentro de un edificio o de una barca

P2 · M · Depende de: BASE-01 · Mapas 0012 0013, y 0019 por comprobar · Modelo: Sonnet, tras investigar

**Falta:** `isCharacter` solo admite como padre un vehículo, así que quien empieza dentro de un edificio no se crea, y sin ningún aviso. En la 0013 faltan el boina verde (`CASA_INICIO`), el francotirador (`CASA_ARTIFIC`) y el preso (`CARCEL`), y en la 0012 el preso (`CARCELABIERTA`). En la 0019 los cinco comandos empiezan en `BARCA`: no se ha mirado si salen.

**Hecho cuando:** todos los comandos de los 20 mapas están en su mundo, y el test común de BASE-04 lo comprueba.

### [ ] MEC-32 · Eventos en los puntos de una ruta

P2 · S · Depende de: BASE-02 · Muchos mapas; ni la 1 ni la 2 · Modelo: Sonnet, tras investigar

**Falta:** el `.EVENTO` de los puntos de ruta de `acPatrulla` ([src/sim/patrol.ts](src/sim/patrol.ts)), que se manda al llegar a ellos.

**Hecho cuando:** un test con datos reales de uno de esos mapas ve salir el evento al llegar a su punto.

---

## 11. MAP: mapas por importar

**Resultado de la comprobación:** los 18 MIS que faltan se leen con los parsers actuales, sin ningún fichero ni macro perdidos. **Los 18 tienen mecánicas nuevas**: ninguno es solo importar. Primero se crean las de su lista y después se importa el mapa.

La campaña son los mapas 0000 a 0020. El `MAPA0014` no existe. El número de misión no coincide con el del mapa.

### Pasos de una tarea MAP

1. Comprueba que sus dependencias están integradas.
2. Lee el MIS y la subclase `ClassIntendenciaNN` de la misión. Si aparece una mecánica que no está en MEC, añádela a esta lista antes de seguir.
3. `pnpm convert:mission <id>`. No debe haber ningún `MISSING:`.
4. Escribe sus frases en [tools/objectives-es.json](tools/objectives-es.json) y vuelve a convertirla: un test las exige en `LEVELS`. Después, añádela a `LEVELS` en [src/engine/map/missionAssets.ts](src/engine/map/missionAssets.ts), y sus retratos, voces y sonidos si son nuevos.
5. Escribe su guion propio sobre FLU-05.
6. Añade su briefing (FLU-08), con sus voces restauradas (UI-07) y sus subtítulos en castellano, su título y sus objetivos (FLU-03) y su ilustración (FLU-04).
7. Prueba: orden de pintado, navegación, agua, patrullas, casas, y todos los verbos de sus comandos.

**Hecho cuando:** el briefing se ve y se oye entero, la misión se puede ganar y perder de principio a fin, y pasa el test común de BASE-04.

**Dependencias comunes** de todas, que no se repiten abajo: BASE-04, FLU-01, FLU-05, FLU-03, FLU-04, FLU-08, UI-07, SOL-01 a 04, SOL-08 y VER-03. Para importar un mapa y verlo basta con BASE-04. Las demás hacen falta para darlo por terminado.

### Resumen

En la última columna, `VER-02 06 07` quiere decir VER-02, VER-06 y VER-07.

| Tarea (con el número del mapa) | Misión | Depende de |
| --- | --- | --- |
| MAP-0003 | 3 · Destrucción de una central | VER-02 06 07 08 · MEC-02 a 07, 30 |
| MAP-0002 | 4 · Huida en lancha | VER-01 02 04 08 · NIV-01 · MEC-01 07 08 09 11 16 17 |
| MAP-0006 | 5 · Destrucción de un radar | VER-06 07 · MEC-08 10 14 15 16 20 30 |
| MAP-0007 | 6 · Exterminio masivo | VER-01 05 · MEC-11 12 |
| MAP-0018 | 7 · Puerto de Normandía | VER-02 04 06 07 · MEC-01 11 13 18 |
| MAP-0008 | 8 · Secuestro de un general | VER-01 · MEC-04 13 19 |
| MAP-0009 | 9 · Destrucción de varios objetivos | VER-01 05 06 07 · SOL-05 · MEC-11 12 19 |
| MAP-0004 | 10 · Sabotaje a un aeropuerto | BASE-03 · VER-01 04 08 · MEC-02 11 12 19 21 25 |
| MAP-0015 | 11 · Destrucción de un oleoducto | VER-01 04 05 06 07 · MEC-11 12 19 20 23 |
| MAP-0013 | 12 · Tejados | BASE-03 · VER-01 06 07 · MEC-21 31 |
| MAP-0005 | 13 · Voladura del Bismarck | VER-01 02 05 · NIV-01 · MEC-02 11 12 13 26 30 |
| MAP-0019 | 14 · Playas | VER-01 02 05 · MEC-11 18 31 |
| MAP-0016 | 15 · Asesinato de un general | VER-01 02 06 07 · MEC-08 09 11 12 30 |
| MAP-0010 | 16 · Toma de un puente | VER-01 02 06 07 · NIV-01 · MEC-03 06 08 09 27 |
| MAP-0012 | 17 · Rescate de prisioneros | VER-02 06 07 · MEC-02 03 04 06 08 21 22 23 24 31 |
| MAP-0011 | 18 · Destrucción de un puente | VER-02 04 05 · NIV-01 · MEC-01 06 07 08 09 11 12 |
| MAP-0017 | 19 · Destrucción de un laboratorio de explosivos | VER-01 02 05 · MEC-03 04 06 07 08 10 11 12 18 20 28 |
| MAP-0020 | 20 · Castillo | BASE-03 · VER-01 02 04 05 06 07 · MEC-03 11 13 29 30 |

### Ficha de cada mapa

Los números de entidades son los del MIS ya expandido.

#### [ ] MAP-0003 · Destrucción de una central

P2 · L · Comandos: boina verde, marine, zapador, espía · 85 entidades, 6 patrullas · Modelo: Opus, tras investigar

Alambrada con puerta e interruptor, corriente que electrocuta, presa con cinco puntos de explosión y búnker. Huida en `CAMIONHUIDA`. **Guion:** las explosiones de la presa (`FUEGOPRESA`, `PUNTOEXPLOPRESA`; eventos `PRE1`, `PRE2`, `PRE4`, `APEL` y `ACAL`) y `ClassAcExplotaPresa` (vt `0x6ed5b4`, lector `504630`).

#### [ ] MAP-0002 · Huida en lancha

P2 · XL · Comandos: boina verde, francotirador, marine, zapador, conductor · 173 entidades, 10 patrullas · Modelo: Opus, tras investigar

Tren con vagones, 52 traviesas, tres barreras, motorista que avisa, tanque y lancha aliados, cajas de balas, bombas y metralleta. Objetivo `CUARTEL`; huida en `LANCHA`. **Guion:** apartarse del tren y las lonas `LONA1` a `LONA4`.

#### [ ] MAP-0006 · Destrucción de un radar

P2 · L · Comandos: boina verde, espía · 91 entidades, 6 patrullas · Modelo: Sonnet, tras investigar

28 minas, teleférico, dos teléfonos con vigilante y radar que explota por fases. Huida en `AUTOGIRO`. Sin agua. **Guion:** la animación del radar.

#### [ ] MAP-0007 · Exterminio masivo

P2 · M · Comandos: boina verde, francotirador, zapador · 85 entidades, 7 patrullas · Modelo: Sonnet

Blindado `SDK` con torreta y tripulación. Tres escaleras de mano. Objetivo `EXPL_LEOP1`; huida en `VOLQUETE`. Es el mapa de campaña con menos mecánicas nuevas junto con el 0008 y el 0013: buen primero.

#### [ ] MAP-0018 · Puerto de Normandía

P2 · L · Comandos: espía, boina verde, marine, conductor, zapador · 98 entidades, 10 patrullas · Modelo: Sonnet

Dos cañones con artillero, barca de madera, caja de bombas y `SDK` vacío. El zapador consigue aquí las granadas y el conductor la metralleta: falta saber de dónde. Objetivos `EXPL_SUB1` y `EXPL_SUB2`; huida en `BALSA`.

#### [ ] MAP-0008 · Secuestro de un general

P2 · L · Comandos: boina verde, francotirador · 94 entidades, 5 patrullas · Modelo: Sonnet

Primer mapa de África. Cañón con artillero, *triplines* que avisan de que han llegado dos soldados (`LLGA`) y 9 objetivos. Huida en `CAMIALI`. Sin CHOQ.

#### [ ] MAP-0009 · Destrucción de varios objetivos

P2 · L · Comandos: boina verde, francotirador, zapador, conductor, espía · 62 entidades, 5 patrullas · Modelo: Sonnet

Tres tanques con tripulación y soldados con `COMPANERO`. Objetivos `POL`, `RADAR`, `CASA04`, `ALMACEN` y `CAN`; huida en `CAMION_HUIDA`. Sin agua.

#### [ ] MAP-0004 · Sabotaje a un aeropuerto

P2 · XL · Comandos: boina verde, francotirador, zapador, conductor, piloto · 85 entidades, 6 patrullas · Modelo: Opus, tras investigar

Avión `JUNKER`, cuatro tanques con tripulación y uno más, puerta de alambrada y piloto que hay que recoger. Objetivos `STUKA01`, `STUKA02` y `CASA01`. Su textura de agua, `MARODST.BMP`, no está en su WAD: falta ver de dónde la saca el original, porque sin ella el mar no se anima. **Guion:** los eventos `EXPL`, `FUGA`, `PILO` y `TANQ`.

#### [ ] MAP-0015 · Destrucción de un oleoducto

P2 · L · Comandos: boina verde, francotirador, zapador, conductor, espía · 108 entidades, 8 patrullas · Modelo: Sonnet, tras investigar

Válvula, mancha de gasolina, cuatro torres y un túnel que explotan. Objetivos `TORRE1` a `TORRE4`; huida en `TANQUETA`. Sin CHOQ. **Guion:** el túnel (`TUNE`).

#### [ ] MAP-0013 · Tejados

P2 · M · Comandos: boina verde, francotirador, espía, preso · 78 entidades, 4 patrullas · Modelo: Sonnet

El preso se maneja y hay que sacarlo en el `KUBE`, que ya usa el motor del camión. `.TIPOJERINGA`. Sin CHOQ. Al probarla se ven zonas negras en el edificio del alminar y arriba a la izquierda: falta saber si son del original.

#### [ ] MAP-0005 · Voladura del Bismarck

P2 · XL · Comandos: boina verde, francotirador, marine, zapador, conductor · 72 entidades, 2 patrullas · Modelo: Opus, tras investigar

Submarino, cuatro esclusas con dos mandos, hangar, cañón, tanque y otra lancha. Objetivos `AGUJEROPROA` y `DEPOSITOS`; huida en `BALSA`. Sin CHOQ. **Guion:** el barco civil (`BARCOCIVIL`, `CAPITAN`) y la lancha que reacciona (`LANCHAREAC2`).

#### [ ] MAP-0019 · Playas

P2 · M · Comandos: boina verde, marine, zapador, conductor, francotirador · 119 entidades, 10 patrullas · Modelo: Sonnet

Barca de madera, tanque aliado que se puede usar y seis nidos. Objetivos con `.VOLUMEN`, `CANON01` a `CANON04`; huida en `BARCA`.

#### [ ] MAP-0016 · Asesinato de un general

P2 · L · Comandos: francotirador, marine, espía, conductor · 77 entidades, 7 patrullas · Modelo: Opus, tras investigar

Tranvía, `SDK` con tripulación y dos coches. Objetivos `GENERAL` y `COMANDANCIA`; huida en `CAMION_HUIDA`. **Guion:** el más largo: los coches, el general y el tranvía van por una cadena de eventos (`HAC1`, `HGDE`, `HUGE`, `TTC1`, `VC1D`, `BCKH`, `ENGE`…).

#### [ ] MAP-0010 · Toma de un puente

P2 · XL · Comandos: francotirador, marine, espía · 103 entidades, 8 patrullas · Modelo: Opus, tras investigar

Cuatro ingenieros que intentan volar el puente, tren, dos barreras y dos búnkeres. Objetivos `INGENIERO1` a `INGENIERO4`; huida en `CAMION`. **Guion:** `EXP0`, `INT1`, `INT2` y `BOOM`.

#### [ ] MAP-0012 · Rescate de prisioneros

P2 · XL · Comandos: boina verde, espía, marine, preso · 96 entidades, 9 patrullas · Modelo: Opus, tras investigar

Cinco presos en fila, puente móvil con palanca, grifo y gasolina que quema, y cinco búnkeres. Huida en `CAMIONALIADO`. **Guion:** `JAIL` y `BURN`.

#### [ ] MAP-0011 · Destrucción de un puente

P2 · XL · Comandos: marine, zapador, conductor, boina verde · 178 entidades, 12 patrullas · Modelo: Sonnet, tras investigar

Reutiliza el mapa de la 0010. Tren, 53 socavones, dos `SDK` y un tanque. Objetivos `BOQUETE…_PUENTE`; huida en `CAMION`.

#### [ ] MAP-0017 · Destrucción de un laboratorio de explosivos

P2 · XL · Comandos: boina verde, francotirador, zapador, marine · 119 entidades, 8 patrullas · Modelo: Opus, tras investigar

Cuatro perros, vagoneta, tres misiles, tanque, dos búnkeres y barca. Objetivos `MISIL01` a `MISIL03`; huida en `BARCA`. **Guion:** `I1OF`, `PRT1`, `PRT2` y la sala de mandos.

#### [ ] MAP-0020 · Castillo

P2 · XL · Los seis comandos · 167 entidades, 11 patrullas · Modelo: Sonnet, tras investigar

Verja con interruptor, cañón, tanque aliado y soldados que tiran al blanco. Objetivos `V2_A`, `V2_B` y `COMANDANCIA`; huida en `TANQUE_ALIADO`. `TPNZ3.ANM` declara 3 secuencias y trae 4: falta mirar la que sobra. Es la última misión: al ganarla se enseña el final de la campaña, sin vídeo.

---

## 12. DOC: documentación

### [ ] DOC-01 · README al día

P2 · S · Modelo: Sonnet. [README.md](README.md) aún dice que no hay detección ni disparos.

### [ ] DOC-02 · Frases superadas en `docs/motor`

P3 · S · Modelo: Sonnet. Revisar `muerte.md`, `comandos.md` y `navegacion.md`, que describen como pendiente algo ya hecho.

### [ ] DOC-03 · Retirar `plan-verbos.md`

P3 · S · Modelo: Sonnet. Lo sustituye esta lista. Borrarlo requiere el visto bueno del usuario.

### [ ] DOC-04 · Documentos nuevos

P2 · Van con sus tareas: `oido.md` (SOL-01 y 02), `alarma.md` (SOL-03 y 08), `patrullas-reaccion.md` (SOL-04, hecho), `mision.md` (FLU-01) y `barrera.md` (NIV-01) · Modelo: Sonnet. La tabla de funciones conocidas, en [ejecutable-gameplay.md](docs/motor/ejecutable-gameplay.md).

---

## 13. Preguntas abiertas del ejecutable

Lo que hay que leer antes de programar. Quien lo resuelva lo escribe en `docs/motor/` y lo quita de aquí.

| Pregunta | Bloquea |
| --- | --- |
| ¿La «alarma naranja» es el indicador `ALARMA00` a `ALARMA03`? ¿Cuándo se apaga? | UI-01 |
| ¿Usa el oído `.UMBRAL`? | SOL-01 |
| ¿Qué significan `$n` y el primer número en los guiones del briefing? ¿El juego corre por detrás? | FLU-08 |
| ¿Qué se puede elegir después de ganar o de perder (`FUN_00572940`)? | FLU-02 |
| ¿Cómo busca el original la misión siguiente en `MISIONES.DAT`? | FLU-02 |
| ¿Qué hace `REGENERATEPATROL`? | SOL-08 |
| ¿Cuándo arrestan y cuándo disparan? | SOL-07 |
| ¿Qué delata al espía y quién reconoce el disfraz? | VER-07 |
| ¿Qué son los tiros de tipo 7 y 8 del arpón? | VER-02 |
| ¿El detonador explota todas las cargas a la vez? | VER-05 |
| ¿Qué hace un soldado cuando no ve a su `COMPANERO`? | SOL-05 |
| ¿Qué clases son `acGrifo12` y `acValvula15`? | MEC-23 |
| ¿De dónde salen la metralleta y las granadas de la 0018? | MAP-0018 |
| ¿A quién empuja una explosión (`FUN_005752c0`)? | VEH-05 |
| ¿Qué es la acción 35, a la que no se le pasan los toques? | VER-15 |
| ¿Qué hace `auBeHome`, que llevan los comandos de los 20 mapas? | nada conocido |
| ¿Qué hace `acAleman` (0001, 0002, 0016 y 0017; en la 0001, el conductor del camión)? | NIV-05 |
| ¿Qué es el flag [1] de `AcBuscador`? | SOL-12 |
| ¿Qué hace `.ORIGINADOR` en `acExplotaCasa` (`DEPOSITOS`, 0005)? | MAP-0005 |
| ¿De qué listas del mundo saca `AuCamuflarse` al comando? ¿Qué mantiene a la vista a los pasajeros de `acVehDescubierto`? | nada conocido |

Las listas de «Abierto» de cada documento de [docs/motor](docs/motor/) y [docs/formatos](docs/formatos/) tienen el resto, casi todo P3.

### Decisiones que son del usuario

- El visto bueno a las voces restauradas del briefing (UI-07) y a sus subtítulos traducidos (FLU-08).
- El visto bueno a la pantalla de logros (FLU-02.2).
- Git LFS para los assets (BASE-04). Por ahora no se activa; se revisa cuando entren los primeros mapas nuevos.
