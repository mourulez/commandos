# Ruidos y eventos de la misión

Dos canales de la simulación por los que lo que pasa en el mundo llega a quien le importa:

- **los ruidos**: lo que oyen los soldados. No es lo que suena para el jugador, que va por `World.sounds`;
- **los eventos de la misión**: lo que le importa al guion y a los objetivos (un comando muerto, un edificio destruido, un código de cuatro letras del MIS).

Aquí están los canales y quien ya emite en ellos. Quién oye y a qué distancia está en §1.1 y §2.1; la reacción de los soldados sueltos, en [soldados.md](soldados.md#los-ruidos); la de las patrullas, el artillero y la lancha, de `SOL-04`, `SOL-09` y `SOL-10`; los objetivos, en [mision.md](mision.md); los sensores, la sirena y a quién le llega cada código, en [alarma.md](alarma.md).

**obs.** = leído en `Commandos.exe`; **inf.** = deducido; **nuestro** = decidido aquí.

## 1. El original

### 1.1 Los ruidos (obs.)

El global `[0x7812b4]` tiene dos listas: la de los que se hacen una vez (`+0`, 128 como mucho) y la de los que duran (`+4`, 32 como mucho). Lo que no cabe se pierde sin aviso.

**El registro** (`0x2c` bytes) lo llenan `FUN_005da150(tipo, código, punto, sector, quién)` y `FUN_005da1f0`, igual con dos puntos:

| Campo | Qué es |
| --- | --- |
| `+0` | tipo: 1 ambiente, 2 atención, 3 peligro. Con 0 no se emite |
| `+4` | código de cuatro letras. Con 0 no se emite |
| `+8` | quién lo hace |
| `+0xc`…`+0x14`, `+0x18` | punto A y su sector. Solo en el `PING` es distinto del B: el del tirador |
| `+0x1c`…`+0x24`, `+0x28` | punto B y su sector: **donde se oye**. Es el que usan la prueba del oído (`FUN_005d9a00`, `FUN_005d9ae0`: un círculo en planta), el cerebro (`0x4de003`) y la patrulla (`0x54eb00`) |

**La tabla de radios** (`0x7712e0`, 28 entradas; la cuenta, en `[0x7713c0]`). `FUN_005d8ff0` solo guarda un ruido si su código está en ella, con el radio al cuadrado:

| Radio | Códigos |
| --- | --- |
| 0 | `MXPL` |
| 80 | `ALTO`, `DETE`, `ATAK` |
| 125 | `PING` |
| 150 | `VMUE`, `QIEN` |
| 300 | `ALRM`, `ESPI`, `SOLD`, `LADR`, `CLXN`, `DCOY`, `TKTK`, `CLBA`, `FTRN` |
| 400 | `DIS1`, `FUSL`, `MET0` |
| 500 | `MET1`, `METL`, `METT` |
| 600 | `PIPA` |
| 800 | `SIRN`, `TELF` |
| 1200 | `XGRA`, `TNKS`, `XPLO` |

**Cuánto dura.** La fase de acciones del tick (`FUN_005977f0`) hace, por este orden: el tick de `ClassIntendencia`, el de todas las acciones y `FUN_005d9cb0`, que

1. pasa cada ruido, primero los de una vez y luego los que duran, a los sensores de sonido de las zonas (`ClassGestorPorZonas_Sonidos`, `[0x7812b8]+0x1480`);
2. envejece los de una vez (`FUN_005d8cd0`): les suma 1 y quita los que pasan de 1, del último al primero, con el último de la lista en el hueco.

Así que **un ruido vive en su tick y en el siguiente**. Quien escucha una vez por tick lo oye seguro: una vez si su turno iba antes que el ruido, dos si iba después. Los órganos hacen su tick dentro del de su bicho (`FUN_0055c0a0`), después de sus acciones, y los bichos en la misma fase de acciones.

**Los que duran** empiezan y acaban con `FUN_005d9840(1 / 0)` (`FUN_005d92c0`, `FUN_005d9370`); empezar uno que ya está no hace nada. La lista guarda **punteros** al registro, así que el que lo lleva puede moverlo: `FUN_005da490` copia en él la posición y el sector de quien lo hace, y lo llaman cada tick el señuelo encendido y la ráfaga.

| Quién | Registro |
| --- | --- |
| Señuelo (`FUN_005289d0`, al encender y apagar; también lo para `MSGA_ENTRADAENCONTENEDOR`, y `MSGA_SALIDADECONTENEDOR` apaga el que quedó encendido) | tipo 2, `DCOY` |
| Ráfaga de un comando (`ClassAUDisparar`, `0x426fa3`) | tipo 3, `MET0` |
| Torreta (`0x5343b0`) | tipo 3; `LANCHA` → `METL`, `TANQUE` → `METT`, `NORMAL` → `MET0`, `PESADA` → `MET1` |
| Nido (constructor `0x514a80`, `+0x128`; empieza y para en `0x514e80`, con su sonido) | tipo 3, `MET1` |

El **tic-tac no es un ruido**. La bomba tiene en `+0x12c` un objeto con `#TKTK` (`0x4e4a80`), pero lo crea `FUN_005d8b20`, que hace solo un sonido (lo mueve `FUN_005d7300` y lo enciende `FUN_005d8570`); no hay otra referencia a `#TKTK`. El señuelo, además de su ruido que dura, baja cada tick el contador de `.INTERVALOSND` (`FUN_00528700`, `+0x2c` y `+0x30`): no se ha visto que nadie lo lea.

**El oído** (`ClassOido01`, `FUN_005b5530` → `FUN_005d9d20` → `FUN_005b5360`) recorre los de una vez y después los que duran, se salta los propios y, según el tipo, manda `MSGA_SONIDO_AMBIENTE`, `_ATENCION` o `_PELIGRO`. Oye el ruido cuya distancia **en planta** es **estrictamente** menor que su radio (`FUN_005d9a00`, `FUN_005d9ae0`): justo a esa distancia, no. Su lector (`0x5b50f0`) no lee claves, y el `.UMBRAL` del MIS no lo usa nadie en el juego ([alarma.md §1.7](alarma.md#17-el-umbral-del-oído-obs)).

**Quién tiene oído** (`.OIDO [ Oido01 [ ] ]` en los datos): las macros `BAP1`, `BAP2`, `BAP2MET`, `BAPDIANA`, `BANPE1`, `BANPE2`, `BUNKER`, `CANYON`, `NIDOMET` (el artillero, no el nido), `PERRO`, `TORRE` y `BARREAUT` (`.UMBRAL 10`); en la misión 2, `BAP1_MURO` (`.UMBRAL 20`) y la casa `CASA_CARCEL` (`.UMBRAL 1`). Los soldados de las patrullas no vienen del MIS: el código les pone motor, `Oido01 .UMBRAL 20` y vista (`FUN_00468da0` → `FUN_004672f0` → `FUN_00466e20`). Ni los comandos ni la lancha tienen.

**Quién los hace** (`FUN_005da680(tipo, código, bicho, volumen)` hace a la vez el ruido y el sonido):

| Quién | Ruido |
| --- | --- |
| Un disparo (`FUN_005d18b0`) | el del arma, tipo 3, en el origen y con el sector del tirador; si falla y el registro lo pide (`+0x30`), `PING`, tipo 3, en el final. El `PING` va antes |
| Barril (`0x4e42f0`), bomba (`0x4e5480`), granada (`0x508200`) | `XPLO`, tipo 3 |
| Gasolina (`0x507fe0`) | `XPLO`, tipo 1 |
| Los gritos del cerebro (`0x4d9ca0`, `0x4d9e00`, `0x4d9e40`, `0x4d9e70`) y los del artillero del nido (`0x510f4d`, `0x5112a0`, `0x5112da`) | `ALTO`, `QIEN` y `VMUE`, tipo 2; `ALRM`, tipo 3. Cargar el fusil (`CAFU`) no está en la tabla |
| El cabo de una patrulla (`FUN_0054c720`): blanco nuevo y blanco que pasa a atacarse | `ALTO` y `ATAK`, tipo 2 |
| Ráfaga de la metralleta de un soldado (`0x4fd270`) | `MET0`, tipo 3 |
| Ladrido (`0x518b90`, `0x519090`) | `LADR`, tipo 2 |
| Bocina (`0x51ca00`) | tipo 1 |

`MSGA_DONDE_ESTA_TU_OBJETIVO` es la otra mitad: quien oye un arma o un grito le pregunta a quien lo ha hecho dónde está su objetivo ([soldados.md](soldados.md#los-ruidos)).

El `PING` lo hacen la pistola de los comandos, el rifle con mirilla (`FUN_005d3070`, `FUN_005d3280`), cuyo disparo, `MIRI`, no oye nadie porque no está en la tabla de radios, y la bala del nido con un comando en él (`FUN_005d3c70`); el fusil y la pistola de los soldados y las dos metralletas, no. Las casas (`FUN_00500df0`) y los vehículos (`FUN_00500ca0`) que revientan suenan pero **no hacen ruido**.

### 1.2 Los eventos (obs.)

`ClassIntendencia` (`mundo+0x1454`) los recibe en `FUN_00465300(tipo, info, x)`. **No hay cola**: es un `switch` que los atiende en el momento. Un evento que se emite mientras se reparte otro llega entero antes de que acabe el primero.

| Tipo | Qué es | Qué hace |
| --- | --- | --- |
| 0 | un código del MIS | lo reparte (`FUN_004650b0`), sin sirena |
| 1 | ha muerto un comando | lo marca en su lista (`+4`) |
| 5, 6 | un sensor de zona: de explosiones (`0x60fb72`) o de sonidos (`0x60fb22`) | `FUN_00465470`: la sirena (`SIRN`) una vez y su indicador; después reparte el código |
| 2 | nadie lo manda: no lo hace ninguna de las 33 llamadas directas a `FUN_00465300` | lo mismo que 5 y 6 |
| 3 | ha muerto cualquier otro, algo que destruye una explosión empieza a arder, o cae una casa del MIS | `FUN_00466650`: lo cuenta por clase (edificio, vehículo o soldado alemán) y lo marca en sus listas ([mision.md](mision.md)) |
| 4 | se ha acabado el fuego y quedan las ruinas | `FUN_00465570`: lo marca en sus listas |
| 7 | alguien cruza un cable (`FUN_005f00c0`) | reparte el código, sin alarma |
| 8 | el alicate va a cortar (`ClassAUAlicate`, `0x4208fb`); al cortar manda el código `SNAP` (`0x420432`) | la base no hace nada |
| 9 | energía perdida (`FUN_005135c0`) | la suma en `+0xbb8` |

Los sensores sueltos no tocan la sirena: `acSensorSonido` (`0x52a0b5`, al oír un `MSGA_SONIDO_PELIGRO` o `_PANICO`) y `acBuscaAyuda` (`0x4e93b2`) mandan el tipo 0.

**El reparto de un código** (`FUN_004650b0`): el guion de la misión (`vtbl+0x44`, vacío en la base); cada patrulla, en orden (`MSGA_ORDEN_PATROL_EXIT` si está en sus `EXITHOME_EVENTS` y `MSGA_TRIGGER_REACT` si está en sus `REACT_EVENTS`); y los elementos con `.REACTIVIDADES`.

**Cuándo se emiten:**

- **La muerte:** en el primer tick de `acMuerte` (tipo 1 o 3), antes de que haya cuerpo.
- **Lo que cae** (`FUN_004ff6b0`): al empezar a arder, primero el `.EVENTO` de su explosión (tipo 0, aunque el radio sea 0; `FUN_00501ad0`), luego la explosión y luego el tipo 3 (`FUN_00501680`). Al apagarse el fuego, el tipo 4 (`FUN_005018f0`). Los vehículos, igual, sin `.EVENTO` en ninguna misión.
- **La casa del MIS que cae** (`acCasaLogica`, `FUN_004f0ce0`, [explosiones.md §1.15](explosiones.md#115-los-casos-sueltos-obs)): el tipo 3 con su propia casa (`0x4f0dab`), después de mandar el impacto a los de dentro. Sale antes que lo de la casa del mapa: el aviso `MSGA_EXPLOTA_AHORAEXPLOTO` se encola al ceder y se entrega al final de ese tick (`FUN_006164c0`, desde `0x59bc82`), y la del mapa empieza a arder en el siguiente. Los de dentro son los últimos: su aviso espera a que acaben de caer.

Un código son exactamente cuatro letras (`FUN_00577520`): cualquier otra cosa, como el `$Evento` sin rellenar de una macro, es 0, sin evento.

## 2. En el port

### 2.1 Los ruidos ([noise.ts](../../src/sim/noise.ts))

`World.noises` (los de una vez) y `World.lastingNoises` (los que duran): `{ kind, code, by, at, sector }`, con el `age` en los de una vez.

- **Emitir:** `addNoise(w.noises, …)`; los que duran, `startNoise(w.lastingNoises, …)` y `stopNoise(w.lastingNoises, by, code)`. `NoiseCode` son los 28 códigos de la tabla: otro no compila.
- **Escuchar:** `heardNoises(w)`, en el orden del original. Quien escucha salta los suyos (`by`) y mira el radio.
- **Vaciar:** `ageNoises`, al final de `World.step`, cuando todos han actuado.

**Emiten ya:**

| Ruido | Quién lo pone |
| --- | --- |
| el del arma y el `PING` | `resolveShot` (del rifle con mirilla, solo el `PING`) |
| `XPLO` | el barril y la bomba (`blowUp`) |
| `ALTO`, `ATAK`, `QIEN`, `VMUE`, `ALRM` | los gritos de los soldados, de las patrullas (`ALTO`, `ATAK` y `ALRM`, del cabo; `VMUE`, de quien ve el cuerpo) y del artillero (`addVoice`, en `world/soldiers/patrols.ts` y `nests.ts`) |
| `MET0` de una vez | la ráfaga de un soldado (`soldiers.ts`) |
| `MET0`, `MET1`, `METL` que duran | la ráfaga de un comando (`guns.ts`), el nido (`nests.ts`) y la lancha (`patrolBoat.ts`): mientras dura su sonido, donde esté quien lo hace (`holdNoise`) |
| `DCOY` que dura | el señuelo encendido (`holdDecoys`, `world/verbs/decoy.ts`): desde que se enciende hasta que se apaga o se recoge. Al soltarlo sale apagado |

Los que duran se ponen en `stepEars` (`world/soldiers/ears.ts`), al final del tick, cuando todos se han movido. El tic-tac de la bomba es solo un sonido, como en el original (§1.1): `TKTK` está en la tabla de radios y nadie lo emite. **Faltan** `LADR` y `CLXN` (no hay perros ni bocinas) y los demás códigos de lo que aún no existe.

**El oído** ([hearing.ts](../../src/sim/hearing.ts)): `NOISE_RADIUS`, `canHear` (no es suyo y la distancia en planta es menor que el radio) y `hear`, que da copias de lo oído en el orden de `heardNoises`. `Unit.heard` es `null` en quien no tiene oído (`UnitInit.ears`: el `.OIDO` del MIS y los soldados de patrulla, `missionWorld.ts`) y, en los demás, lo oído en el último tick: `{ kind, code, by, at, sector }`. `stepEars` lo rehace después de `see` y antes de `ageNoises`; quien reacciona lo lee en el tick siguiente:

```ts
for (const noise of unit.heard ?? []) {
  if (noise.kind !== NOISE.ambient) react(unit, noise)
}
```

Un ruido de una vez está dos ticks seguidos en `heard`; uno que dura, todos: quien reacciona lleva su propia espera. Lo hacen los soldados sueltos (`hearNoise` y `attendNoise` en [brain.ts](../../src/sim/brain.ts), [soldados.md](soldados.md#los-ruidos)); el artillero del nido y las patrullas oyen, pero aún no reaccionan.

Con `?debug=1`, la capa «Ruidos y quién los oye» (`noiseMarks.ts` y `noiseOverlay.ts`) pinta el círculo de cada ruido (achatado como el suelo), su código y quién lo hace, y una línea a cada oyente, durante 40 ticks.

### 2.2 Los eventos ([missionEvents.ts](../../src/sim/missionEvents.ts), [world/events.ts](../../src/sim/world/events.ts))

`MissionEvent` tiene cuatro formas: `code` (tipos 0, 5, 6 y 7; `alarm` solo es cierto si viene de un sensor de zona, 5 o 6, que es lo que toca la sirena), `dead` (1 y 3), `destroyed` (4) y `energy` (9: `lost` es el daño entero del impacto a un aliado).

- **Emitir:** `emitEvent(w, evento)` dentro de la simulación y `world.emitEvent(evento)` desde fuera de sus módulos.
- **La misión** es la primera que los recibe: marca sus listas y cuenta (`tellMission`, [mision.md §9](mision.md#9-en-el-port)). Lo que decide sale en el tick siguiente.
- **La sirena** va antes, si el código viene de una zona; **el reparto** a las patrullas y a los elementos (`dealCode`), después de los consumidores ([alarma.md §2](alarma.md#2-en-el-port)).
- **Consumir:** `WorldOptions.eventConsumers`, funciones `(evento, mundo) => void` que se llaman en el momento y en su orden, como en el original. Son configuración, no estado: se vuelven a dar al rehacer el mundo. Lo que cuenten va en el estado del mundo.
- `World.events` tiene los del último tick, para mirarlos desde fuera; se vacía al empezar el siguiente.

**Emiten ya:** los sensores de zona y los sueltos (`world/sensors.ts`); la muerte de un personaje; el impacto a un aliado (`impact`); las casas del MIS que caen (`houseFalls`: `ALBERGUE01` con `CASA01A`), y las casas, los árboles, los elementos y los vehículos que caen (`.EVENTO`, `dead` y `destroyed`). El `.EVENTO` lo lee `missionRuins.ts` con `misCode`: `EXP0`, `EXP1` y `EXP2` de los puentes de `MAPA0010` y `MAPA0011`. En `MAPA0000` y `MAPA0001` ninguno lo tiene.

**Faltan:** el `.EVENTO` de los puntos de ruta (`FUN_005177e0`, va en `patrol.ts`); los cables (7); `.EVENTOCTILES` (solo en `MAPA0006`, `MEC-20`) y el alicate (8, `VER-08`).

### 2.3 Qué hay que guardar

Lo hace `World.dump` ([guardado.md](guardado.md)).

| Campo | ¿Se guarda? |
| --- | --- |
| `noises` | sí: los del último tick aún se oyen en el siguiente |
| `lastingNoises` | sí |
| `Unit.heard` | sí: lo lee el tick siguiente (formato 2 del guardado) |
| `events` | no: ya se han repartido y se vacían al empezar el tick |
| `eventConsumers` | no: es configuración |

### 2.4 Nuestro

- El oído es una sola pasada al final del tick: cada oyente recibe cada ruido de una vez en los dos ticks; el original, una o dos según el turno.
- Un muerto y un cuerpo que alguien lleva no oyen, como no ven. El que va en un vehículo o está en una casa sí.
- El punto A del ruido no se guarda: no se ha visto quién lo lea.
- Un ruido que dura se reconoce por quién lo hace y su código; el original, por su registro.
- El evento de código lleva quién lo manda (`from`); el original solo lo da en los cables.
- El `dead` de la casa del MIS sale en el momento en que cede la del mapa, no al final del tick.
- Los tipos 1 y 3 son el mismo `dead`: quien lo recibe sabe de qué bando es `who`.

## 3. Abierto

- Si alguien lee el punto A del ruido: no se han mirado todos los lectores.
- El tercer argumento de `FUN_00465300` y el bit `0x400` en la muerte de un comando.
- Qué clase derivada atiende el tipo 8, y qué le contesta al alicate.
