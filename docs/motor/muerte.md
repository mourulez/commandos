# La muerte: energía, impactos, cuerpos y charcos

Cómo muere un personaje en el original y qué hace el port: la acción `acMuerte`, el mensaje `MSGA_IMPACTO` con sus tipos, la energía, la animación de caer, el cuerpo y el charco de sangre. Sale de los MIS y las macros y de `Commandos.exe` (REA + Ghidra). **Obs.** = lo hace el código (se cita la dirección). **Inf.** = deducido. **Nuestro** = decisión del port. `bicho+0xNN` son campos del personaje; `+0xNN` sin más, de la acción de la que se habla.

Quién hace los impactos: el cuchillo ([verbos.md §1.15](verbos.md#115-el-cuchillo-obs)), la bomba ([§1.13](verbos.md#113-la-bomba-obs)), el cepo ([§1.14](verbos.md#114-el-cepo-obs)) y el disparo ([disparo.md](disparo.md)). Qué se hace con un cuerpo: [verbos.md §1.16](verbos.md#116-los-cuerpos-obs).

Código: [src/sim/world/impacts/impact.ts](../../src/sim/world/impacts/impact.ts) (`World.impact`), [src/sim/world/impacts/death.ts](../../src/sim/world/impacts/death.ts) (`stepDeath`, `die`, `becomeBody`, `Unit.death`, `World.bloodPools`), [src/formats/entities.ts](../../src/formats/entities.ts) (`entityDeath`, `BODY_ON_BACK`), [src/sim/squadBrain.ts](../../src/sim/squadBrain.ts) (las patrullas con muertos), [src/engine/game/groundMarkLayer.ts](../../src/engine/game/groundMarkLayer.ts) (el charco) y [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts) (los muertos en la interfaz).

## 1. Lo observado en el original

### 1.1 `MSGA_IMPACTO` (obs.)

`FUN_00587990(emisor, receptor, tipo, potencia)` manda a `receptor` el mensaje `MSGA_IMPACTO` (cadena `0x6dcaa0`) con un registro `{tipo, x, y, z, potencia, emisor}`: el tipo en `+0`, **la posición del receptor** (`+4..+0xc`), la potencia en `+0x10` y el emisor en `+0x14`. Los tipos vistos: **0** el disparo (la pistola, potencia 40; los soldados, 30: [disparo.md §1.5](disparo.md#15-el-tiro-de-pistola-obs)), **1** la explosión, **3** el atropello ([atropellos.md](atropellos.md)), **7** el cuchillo, **0xe** el cepo; 8, 9, 0xa y 0xd los usan otras armas.

### 1.2 `ClassAcMuerte` (obs.)

Vtable `0x6ede14`. La llevan todos los que pueden morir: los comandos y los soldados (en `MAPA0000` y `MAPA0001`, en el MIS de cada comando y en las macros de los soldados, `BAP1`, `BAP2`, `BANPE1`, `BANPE2`, `BAP2MET`…), con `.CARISMA 999`: **se queda con el motor por encima de cualquier otra acción** ([verbos.md §1.7](verbos.md#17-prioridades-de-las-acciones-obs)). `BAP1_MURO` de `MAPA0001` la trae con 600. La lancha, los vehículos y los barriles no la tienen: no mueren.

Campos: estado `+0x28`, tutorial `+0x2c`, contador `+0x30`, invencible `+0x34`, `+0x38` (en vehículo al morir), `+0x3c`, muerte retardada `+0x40` y su cuenta `+0x44`, animación pedida en `+0x60..+0x94` (nombre en `+0x64`, prioridad `+0x60`, velocidad `+0x94`), duración `+0x88`.

**Estados** (los nombres son los de su `MSG_GETDEBUGINFO`): **6 `SANO`**, **5 `TOCADO`**, **3 `EMPIEZOMURIENDO`**, **2 `MURIENDO`**, **0 `MUERTO`**, **1 `PODRIDO`**.

**`MSGA_IMPACTO`** (método 4, `FUN_005135c0`), por el tipo del registro:

- **1, 0xa, 0xd, 0xe → muerte instantánea** (`FUN_00512790`): si no es invencible ni tutorial y está `SANO` o `TOCADO`: energía (`bicho+0x1f0`) = 0, **estado 3**, guarda el punto del impacto (`bicho+0x184`) y `bicho+0x12c` = 1. **No suena nada y no dice nada.** Sin mirar la potencia.
- **8 → muerte retardada** (`FUN_005126d0`): `+0x40` = 1, `+0x44` = 100, para el motor; en `SANO` cuenta 100 ticks y pasa al 3.
- **9**: `+0x40` = 1 y muerte instantánea.
- **Cualquier otro (el 7 del cuchillo) → daño** (`FUN_00513210`), si no es invencible y está `SANO` o `TOCADO`:
  - si la **potencia ≥ la energía**: energía = 0, **estado 3**, punto del impacto, `bicho+0x12c` = 1; si es un aliado (método 8 = 2), **dice `DI`** (`FUN_0040a466(5)`); y **si el tipo es 7, suena `CUCH`** (`CUCHI.WAV`, «alemán: acuchillado») en su sitio a 0,75 (`FUN_0040d535`);
  - si no: energía −= potencia; pide `HERIDO1` (cadena `0x6ede84`, prioridad 6, velocidad 1) si no va en un vehículo; un aliado dice `SD` (`FUN_0040a466(4)`); el resto suena `HERI` (`HERIDO.WAV`); estado 5 (`TOCADO`) y, en el tick, vuelve a `SANO` al acabar la animación.
  - no mira si la potencia es > 0: una de 0 también hiere (la herida, la voz y el estado 5).

**Tick** (método 3, `FUN_005129d0`):

- **3 → morir:** `bicho+0x228 |= 0x1000` (**muriendo o muerto**: el cuchillo lo respeta), sale de una lista del mundo (`FUN_006197f0`), para el motor y apaga sus órganos (métodos `+0x34`…`+0x40` del bicho con 0), y pide `MUERTE<n>` (prioridad 6, o 10 con `bicho+0x228 & 0x20000`). `n` = 1, salvo que su ANM tenga `MUERTE2`: entonces `n = ((último carácter del nombre del bicho + [0x7812b8]+0x60) & 1) + 1` (**inf.**: `+0x60` es un contador global, quizá los ticks). Estado 2.
- **2 → cayendo:** cuenta hasta lo que dura la animación (`+0x88`); entonces estado 0.
- **0 → muerto:** el primer tick avisa a la misión (`FUN_00465300`: tipo 1 si es un comando, 3 si no; [ruidos-eventos.md](ruidos-eventos.md)); si `+0x3c` = 0, estado 1.
- **1 → el cuerpo:** sale de más listas del mundo (`FUN_00619940`, `FUN_006197b0`), manda `MSG_DESORGANIZAR` y `MSG_DESACTUAR` (**inf.**: apaga sus otras acciones y su patrulla), deja el motor apagado, y:
  - si no está en el agua (sector bajo él de tipo 1 o 3) ni en un vehículo, **crea un charco de sangre**: un elemento nuevo con el gráfico `SANGRE`, secuencia `CHARCOSANGRE` (de una vez, 3 fotogramas en 10 ticks), en su sitio (`FUN_005568e0`), en su sector;
  - **las máscaras de cuerpo**: `bicho+0x234` = `0xc` (`0x4c` un aliado), `bicho+0x238` = 0 (no se coge) y **`bicho+0x23c` = `0x20`** (se usa con `AuGarfio`, [objetos.md §1.4](objetos.md#14-las-máscaras-de-cada-acción-obs)).

  Se queda en el último fotograma de `MUERTE<n>`.

### 1.3 La energía (obs.)

El constructor del bicho (`FUN_0055ca10`) pone **energía 100 y máxima 100**; a los comandos se la cambia la tabla de `0x76bd70` ([comandos.md](comandos.md#energía-observado)). `ENERGIA` y `ENERGIAMAX` son claves del bicho (las escribe `FUN_0055e…`; la lectura, **inf.**), pero **ningún bicho de `MAPA0000` ni de `MAPA0001` las trae** (sí `MAPA0005`). Así que los soldados tienen 100 y **el cuchillo (120) los mata de una cuchillada**.

### 1.4 La explosión y el cepo (obs.)

- **La explosión** (`FUN_004e5480` → `FUN_00575670(bomba, 1, RADIO, POTENCIA)` → `FUN_005754e0(x, y, z, tipo, radio, potencia, bomba)`): con radio > 0, busca los elementos alrededor del punto de la bomba (`FUN_0043f300`: su volumen contra un cilindro de radio `.RADIO` y alto `.RADIO` con el pie en el punto, sumando los dos radios; [explosiones.md §1.2](explosiones.md#12-la-explosión-obs)) y a cada uno, **menos la propia bomba**, que pase `FUN_005750a0`, le manda `MSGA_IMPACTO` de **tipo 1** y la potencia. `FUN_005750a0`: sí si lo alto del elemento está a menos de 1 en horizontal; si no, la línea de una explosión desde el punto subido 40 hasta lo alto del elemento (`FUN_00612840`: el SEC a lo largo del segmento, que para el suelo que sube por encima de la línea y el borde del mapa; [explosiones.md §1.3](explosiones.md#13-la-línea-de-una-explosión-fun_00612840-obs)). Después `FUN_005752c0(sector, radio, 10000.0)` (el empujón, [explosiones.md §1.2](explosiones.md#12-la-explosión-obs)) y `FUN_00598140`, que se la pasa a las casas y los árboles ([explosiones.md §1.4](explosiones.md#14-los-detectores-de-explosiones-fun_00598140-obs)).
- **Tipo 1 = muerte instantánea**, sin mirar la potencia. En `BOMBARET` no hay `.RADIO` ni `.POTENCIA`: valen lo de la fábrica, **200 y 250**. **Mata a soldados y a comandos**: todos llevan `acMuerte`.
- La explosión también llega a los barriles (`AcBarrilExpl` atiende `MSGA_IMPACTO`) y a las otras bombas, que explotan en el tick siguiente, en cadena. El barril hace su propia explosión: `EXPLOSIONMENOR`, radio 100 y potencia 20000, que mata a quien alcance ([explosiones.md](explosiones.md)).
- **El cepo** (`FUN_004f35d0`): al pisarlo alguien que no es aliado le manda `MSGA_IMPACTO` de **tipo 0xe** → **muerte instantánea**. El soldado no sigue andando: cae.

### 1.5 Animaciones y sonidos (obs., de los ANM y de la tabla de `0x770c00`)

| Qué | Dónde | Secuencia |
| --- | --- | --- |
| Morir | `ALEMAN2`, `CABO`, `ALEGABAR`, `COMANDO`, `LANCHIST`… | `MUERTE1` y `MUERTE2`, de una vez, 5–7 fotogramas en 14 ticks |
| Herido | todos | `HERIDO1`, 1 fotograma en 5 ticks |
| El charco | `SANGRE.ANM` | `CHARCOSANGRE`, de una vez, 3 fotogramas en 10 ticks |

| Código | WAV | Descripción |
| --- | --- | --- |
| `CUCH` | `CUCHI.WAV` | alemán: acuchillado |
| `HERI` | `HERIDO.WAV` | alemán: herido |
| `ARGH` | `MUERTE.WAV` | aliado: muerte aliado (quién lo pide: **no visto**) |
| `MUER`, `VMUE` | `MUERTO.WAV` | alemán: «¡un muerto!» (es de la detección) |

## 2. Lo que hace el port

- **Quién puede morir.** `entityDeath` ([src/formats/entities.ts](../../src/formats/entities.ts)) da `{ charisma }` si la entidad tiene `acMuerte` (su `.CARISMA`, 999 si falta), también a los miembros de una patrulla, que la sacan de su macro; si no, `null`. El motor la pasa como `UnitInit.death`. `Unit.energy` es la de `COMMANDOS` para los comandos y `{ current: 100, max: 100 }` para el resto que tiene `acMuerte`; sin ella, `null`: la lancha no muere.
- **`World.impact(u, { type, power, from })`** es `FUN_005135c0`: tipos 1, 9, 0xa, 0xd y 0xe, muerte instantánea, sin voz ni sonido; el 8 (muerte retardada) aún no lo manda nadie y se trata como el resto: daño. Con el daño, potencia ≥ energía mata (un comando dice `DI`; el cuchillo suena `CUCH` en el sitio del muerto); si no, baja la energía, `HERIDO1` y `SD` (un comando) o `HERI` (en su sitio). Un muerto, uno que ya muere o uno llevado a cuestas no atiende impactos.
- **`Unit.death`** (`null` mientras vive) es el estado de `acMuerte`: `phase` (`dying` 3, `falling` 2, `dead` 0, `body` 1), el contador de la caída, la secuencia `MUERTE<n>` y el punto del impacto. `stepDeath` va en cada tick antes que lo que mueve a cada uno, así que **muere el tick siguiente al impacto**, como en el original.
- **Morir** (`die`): se acaba su orden, su comportamiento (fumar, patrullar…) deja de ejecutarse, su verbo en marcha y su `auUsar` se cancelan y `acMuerte` se queda con el motor (`.CARISMA`); se apagan la visión (el cono desaparece), las pisadas, sus sonidos unidos, el camuflaje y el buceo. `MUERTE<n>` con la regla del original; **nuestro**: el contador global es el tick del mundo, determinista. **Nuestro:** lo que llevaba un comando se suelta como al cancelar su acción, sin decir nada: el barril y el cuerpo, en el primer sitio donde quepan; si no caben, donde está, visibles. Lo que estaba soltando, oculto, se enseña.
- **El cuerpo** (`becomeBody`): se queda en el último fotograma de `MUERTE<n>`, **no es sólido** (los demás lo atraviesan; **inf.**: sale de la lista de choques), su máscara de uso gana el `0x20` (`USE_BODY`) y, si no está en el agua (sectores de tipo 1 y 3) ni en un vehículo, deja un charco (`World.bloodPools`: `{ id, x, y, z, sequence, tick }`). El charco es otro elemento: no se mueve con el cuerpo.
- **Patrullas** ([src/sim/squadBrain.ts](../../src/sim/squadBrain.ts)): el muerto sale de la formación al empezar a caer y los que quedan cierran filas; si es el cabo, al final de ese tick lo releva el soldado con más energía ([patrullas-reaccion.md §3.3](patrullas-reaccion.md#33-muere-el-cabo)).
- **La explosión** (`explode`, [explosiones.md §2](explosiones.md#2-lo-que-hace-el-port)): `impact` con el tipo y la potencia de la explosión a cada personaje con `acMuerte` **alrededor** (`blastAround`: a menos de su radio más el del personaje en horizontal, con el pie no más alto que su `z` más el radio y la cabeza por encima de su `z`), **comandos incluidos**, si lo alcanza la línea de `FUN_00612840` (`blastReachesBody`). La bomba es de tipo 1, con su `.RADIO` y su `.POTENCIA` (`missionWorld` los lee de su `acBomba`; por defecto 200 y 250); el barril, de tipo 2, radio 100 y potencia 20000. Las otras bombas y los barriles del radio explotan en el tick siguiente.
- **El cepo** (`touchOthers`): el soldado que lo pisa recibe `impact` de tipo 0xe y cae. Un muerto, uno que muere o uno llevado no lo disparan.
- **El disparo** (`resolveShot`, [disparo.md §2](disparo.md#2-lo-que-hace-el-port)): el tiro de pistola que alcanza a alguien le manda `impact` de tipo 0 y potencia 40, desde quien dispara. Un soldado (energía 100) queda en 60 y 20, con `HERIDO1` y `HERI`, y cae al tercero; un comando herido dice `SD`, y `DI` si muere. A un cuerpo, a uno que muere o a la lancha (sin `acMuerte`) el impacto no les hace nada. Los soldados disparan con potencia 30 ([disparo.md §2.3](disparo.md#23-los-soldados-srcsimsoldiergunts)): cuatro tiros matan a un comando de 100 de energía.
- **El atropello** (`runOver` en contacts.ts, [atropellos.md §7.1](atropellos.md#71-cómo-está)): `impact` de tipo 3 y la `.FUERZA` del vehículo (150 el camión), en cada tick de contacto a 7,5 o más. Mata a un soldado del primer golpe; el marine queda con 10 y el boina verde con 50.
- **En el motor:** `LiveUnitView` pinta `MUERTE<n>` como cualquier otra petición de animación del personaje (la de `acMuerte` manda sobre todas). El charco va en una capa del suelo, bajo los personajes, como los boquetes (`GroundMarkLayer`, que reproduce `CHARCOSANGRE` una vez con el tick del mundo y se queda en el último fotograma). Tocar un muerto no enseña su cono (`eyeAt`); con un verbo armado, el toque encuentra también a los muertos (`targetAt`; tumbado, por el rectángulo de su sprite de muerto, más bajo), pero no a uno llevado a cuestas. El panel de depuración enseña la energía y el estado de `acMuerte` del soldado vigilado.
- **Comandos muertos** ([comandos.md](comandos.md#muerte)): salen de la selección y no se pueden seleccionar ni reciben órdenes; su retrato es el de muerto; su pila, vacía. No hay fin de misión.
- **Conversor:** `tools/elements.ts` añade `SANGRE` a los elementos de toda misión con alguna entidad con `acMuerte`.

## 3. Abierto

- `FUN_005752c0` (el empujón): quién lo nota; ver [explosiones.md §3](explosiones.md#3-abierto).
- Qué apagan exactamente `MSG_DESACTUAR` (el sargento no atiende `MSG_DESORGANIZAR`: sus mensajes, `FUN_005511a0`, no lo miran) y los métodos `+0x34`…`+0x40` del bicho.
- Qué contesta `acMuerte` a `MSG_ACTUASOBRE` (`FUN_0053eba0`): por eso el toque sin verbo sobre un cuerpo es un punto.
- Qué es `[0x7812b8]+0x60`, quién pide `ARGH` y qué hace `MSGO_ARGG`.
- Si `ENERGIA` y `ENERGIAMAX` se leen del MIS (no hace falta en `MAPA0000` ni en `MAPA0001`).
- La muerte retardada (tipo 8), la invencibilidad y el tutorial (`+0x34`, `+0x2c`), `+0x3c` (muerto que no pasa a cuerpo) y la prioridad 10 de `MUERTE<n>` con `bicho+0x228 & 0x20000`.
- La reacción de los demás: ver morir a alguien, ver un cuerpo (`MUER`, `VMUE`), oír el `CUCH`. Es la detección.
