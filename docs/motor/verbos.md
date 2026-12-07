# Los verbos de los comandos

Lo que cada comando puede hacer además de andar: postura, armas, mano, señuelo, botiquín… En el original son los iconos de su interfaz; aquí, una pila abajo a la derecha. Todo sale de los MIS de las 26 misiones, de los WAD de la interfaz y de `Commandos.exe` (REA + Ghidra). **Obs.** = lo hace el código (se cita la dirección). **Inf.** = deducido.

Código: [src/formats/interface.ts](../../src/formats/interface.ts) (lectura del MIS), [src/sim/verbs.ts](../../src/sim/verbs.ts) (catálogo, estado y contadores), [src/sim/arbiter.ts](../../src/sim/arbiter.ts) (prioridades), [src/sim/verbAction.ts](../../src/sim/verbAction.ts) y [src/sim/world.ts](../../src/sim/world.ts) (la orden `verb`), [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts) (verbo armado, toques), [VerbStack.vue](../../src/components/VerbStack.vue) y [VerbCard.vue](../../src/components/VerbCard.vue). Los gráficos los genera `pnpm convert:ui` ([tools/verbIcons.ts](../../tools/verbIcons.ts), recetas en [tools/verb-icons.json](../../tools/verb-icons.json)).

## 1. Lo observado en el original

### 1.1 Los verbos los define la misión

Cada MIS trae, en `.INTERFACE .SUBINTERFACES`, un `SUBINTERFACEALIADO` por comando con su lista de verbos (`IT_*`). Una entrada puede llevar `.DISPONIBLE NO`: el verbo existe pero empieza oculto. El orden de la lista cambia de una misión a otra. Las acciones que lo ejecutan, con sus parámetros, van en `.ACCIONES` del propio comando. MAPA0000:

| Comando | `.ITEMS` (orden del MIS) | Acciones relevantes |
| --- | --- | --- |
| `COMANDO` | `PISTOLA`, `CUCHILLO`, `MANO`, `SEGNUELO`, `ACTSENUELOOFF` (no disp.), `ACTSENUELOON` (no disp.), `CAMUFLARSE` | `auDisparar .ARMAS PISTOLA`, `auAcuchillar`, `auCoger`, `auCogeBarril`, `AuGarfio`, `auManejaSegnuelo .OBJETOS [SEGNUELOUNO .ACTIVABLE SI]`, `AuCamuflarse`, `auEscalar .ESCALAMUROS SI`; inventario: `SEGNUELOUNO` (`.INTERVALOSND 30`) |
| `LANCHERO` | `CUCHILLO`, `PISTOLA`, `BALSA` (no disp.), `MANO`, `TRAJEBUZO`, `ARPON` | `auDisparar .ARMAS [PISTOLA ARPON]`, `auAcuchillar`, `AuBucear`, `auManejaBalsa .OTOK BALSA .ITTOK IT_BALSA`, `auUsarVehiculo .VEHICULOS BALSA`, `auCoger` |
| `CONDUC` | `PISTOLA`, `MANO`, `BOTIQUIN`, `METRALLETA` | `auDisparar .ARMAS [PISTOLA METRALLETA] .MUNMETRA 100`, `AuBotiquin`, `auCoger`, `auUsarVehiculo .VEHICULOS [TIERRA ARMA_ESTATICA]` |

- Con varios seleccionados, el original usa otro interfaz: `SUBINTERFACEMULTIPLE`. Solo 5 misiones le dan verbos, y siempre los mismos: `IT_PISTOLA` e `IT_MANO` (con `.CURSOR IDC_PISTOLA` / `IDC_MANO`). A cada seleccionado le manda la misma orden con el mismo punto (`FUN_005e40f0`, [comandos.md](comandos.md)).
- `.ELEMUSABLES` de `SUBINTERFACEMULTIPLE` enumera los elementos del mapa sobre los que se actúa: vehículos, `ALBERGUE` (edificios) y escaleras. En MAPA0000: `CAMION`, `BALSA`, `ALBERGUE01`–`03`. Son verbos de contexto, no van en la pila.
- `.INFOCARAS` da el orden de las caras (MAPA0000: `COMANDO`, `LANCHERO`, `CONDUC`). Que sea el orden en pantalla es **inf.**; aquí se usa para ordenar los retratos.
- La lectura del subinterfaz (`FUN_005df700`) también lee `ESTADO`, `ACTUALILUMINADO` (el verbo marcado), `MOCHILA SI` y `TSINTAXACTIVA` / `PTSINTAXACTIVA` (`AuActiva`, `AuUsar`, `AuGoto`). Cada verbo es un registro de `0x94` bytes en `+0xd80` (lector `FUN_005dcf70`). Claves por verbo: `.TOKEN`, `.DISPONIBLE`, `.ACCION` (la del piloto de la misión 4: `AUQUIETO`) y `.CURSOR`.

### 1.2 La tabla de verbos del ejecutable (obs.)

El inicializador estático `FUN_006d36f0` llena en `0x7b1808` una tabla de registros de `0x94` bytes, uno por verbo. Los verbos de un subinterfaz usan el mismo formato.

| Offset | Campo | |
| --- | --- | --- |
| `+0x00` | nombre (`IT_…`) | obs. |
| `+0x20` | id | obs. (lo usan `FUN_005e0270` y la tabla de armas) |
| `+0x24` | código de 4 letras (`PIST`, `AGAC`…) | obs. |
| `+0x2c` | disponible | obs. (`FUN_005e0270` lo pone a 0; `FUN_005dccd0` lo exige) |
| `+0x30` | activo en su hueco | obs. (`FUN_005dcd20`) |
| `+0x48` | acción que lo ejecuta | inf.: 40 = disparar (pistola, mirilla, arpón, granada, metralleta), 37 = cuchillo, 59 = agacharse, 57 = botiquín, 49 = bombas, 51 = señuelo, 52 = cepo… |
| `+0x50` | subcomando (`PISTOLA`, `SUELTA`, `ACTIVA`, `DESACTIVA`, `LETAL`, `AGAC`, `LEVA`) | obs. |
| `+0x70` | grupo de hueco | obs. (`FUN_005dccd0`, `FUN_005dcd20`) |
| `+0x74` | 1 = inmediato, sin objetivo | inf. (1 en postura, traje, camuflarse, señuelo, bombas, cepo, uniforme, piolet; 0 en armas, mano, botiquín…) |
| `+0x78`, `+0x7c` | cursores | inf. |

Ids: `PISTOLA` 1, `BALSA` 3, `CARTUCHO` 4, `CEPO` 5, `GRANADA` 6, `CUCHILLO` 7, `PIOLET` 8, `LLAVE` 11, `MIRILLA` 12, `ACTIVADOR` 13, `TRAJEBUZO` 14, `MANO` 15, `LANZALLAMAS` 17, `BALLESTA` 28, `UNIFORME` 30, `FUSIL` 31, `METRALLETA` 32, `CAMUFLARSE` 33, `ALICATE` 34, `JERINGUILLALETAL` 35, `INSIGNIA` 36, `SEGNUELO` 37, `ACTSENUELOOFF` 38, `ACTSENUELOON` 39, `BOTIQUIN` 69, `AGACHARSE` 70, `LEVANTARSE` 71, `ARPON` 72, `BOMBATIEMPO` 73.

- **Agacharse y levantarse son verbos** (`IT_AGACHARSE` 70 e `IT_LEVANTARSE` 71, ejecutados por `ClassAUAgacharse`; subcomandos `AGAC` / `LEVA`). Al empezar, agacharse está disponible y levantarse no. Ningún MIS los pone en `.ITEMS`: el original los pintaba en la barra general, con `AGACHAR.RLE` / `DEPIE.RLE` de `GLOBAL.WAD`. Todos los comandos tienen `.NOAGACHA 0`.
- **Huecos compartidos (obs.):** cuando un verbo deja de estar disponible, `FUN_005dcd20` pasa su hueco al siguiente disponible de su mismo grupo (`+0x70`). Un hueco, un icono que cambia: así funcionan postura y señuelo encendido/apagado.
- La tabla de iconos (`0x771c40`, registros de `0x28`) asocia cada verbo a su WAD de `BMPS/SYSTEM/OPCIONES` y a su imagen normal y marcada (`M_*`).

### 1.3 Munición (obs.)

Tabla de armas en `0x7501e0`, registros de `0xa8`: `PISTOLA` 1, `MIRILLA` 2, `METRALLETA` 3, `BALLESTA` 4, `GRANADA` 5, `ARPON` 6.

| Campo | Pistola | Mirilla | Metralleta | Ballesta | Granada | Arpón |
| --- | --- | --- | --- | --- | --- | --- |
| `+0x24` (float, ¿alcance?) | 300 | 1000 | 400 | 800 | 300 | 200 |
| `+0x74` munición por defecto | 1 | 0 | 0 | 0 | 0 | 1 |
| `+0x78` gasto por disparo y divisor del contador | 1 | 1 | 5 | 1 | 1 | 1 |
| `+0x7c` id del verbo | 1 | 12 | 32 | 28 | 6 | 72 |

- **Lectura** (`FUN_00426560`, `auDisparar`): `.ARMAS` habilita armas (`+0x98[i]`). La munición (`+0x48[i]`) se lee de `MUNPISTOLA`, `MUNMIRILLA`, `MUNMETRA`, `FLECHAS`, `GRANADAS`, `PETARDOS` y `MUNARPON`. `MUNFUSIL`, que trae algún MIS, **no lo lee nadie**.
- **Gasto** (`FUN_004273e0`): restar `+0x78`; al llegar a 0, `FUN_0055ef40(id)` → `FUN_005e0270`, que pone el verbo como **no disponible**. Los disparos de pistola (tipos 1 y 2) y de arpón (7 y 8) **no gastan**: munición infinita. La metralleta gasta en su propio bucle (`0x427e46`). El tipo de disparo por arma sale de `FUN_004272f0`. `[0x781a38]` lo anula todo (truco).
- **Contador** (`FUN_004264b0`): `munición / +0x78`, división entera. La metralleta de MAPA0000 enseña 100 / 5 = **20**.
- **Recarga** (`FUN_00427800`): `MSGA_RECARGA_ARMA` suma munición si el arma está habilitada; `MSGA_RECOGE_ARMA` habilita un arma que no tenía y le pone su munición. Las fuentes son los cuerpos y las cajas: `FLAGSRECOGER` con `FL_GRANADAS`, `FL_METRALLETA` y `FL_BALASFRANCOT`, en `ClassAUCoger`, `ClassAcRecarga` y `ClassAcRecogeArma`. **Un verbo agotado puede volver.**
- Por misión: `MUNMIRILLA` va de 3 a 8, `GRANADAS` de 1 a 4 y `MUNMETRA` es 100.

### 1.4 Botiquín (obs.)

`ClassAUBotiquin` (vtable `0x6dc72c`):

- dosis en `+0x178`: **6** por defecto (`0x421f09`); la clave `USOS` pondría `USOS × 2` (`FUN_004218d0`), pero ningún MIS la usa para el botiquín;
- se aplica en el tick 10 de la animación `JERINGA` (`FUN_00421d90`);
- cada dosis (`FUN_004215f0`): si el herido no tiene la energía al máximo, `energía += 34` (`0x22`), sin pasar del máximo, y gasta una dosis. **Con la energía llena no gasta nada**;
- con 0 dosis, el verbo 69 deja de estar disponible.

### 1.5 La mano y otras acciones

- **Mano** (`IT_MANO`): un solo verbo, y lo que hace depende de las acciones del comando:
  - coger objetos y registrar cuerpos (`ClassAUCoger`, `MSG_SOY_UN_MUERTO`): todos;
  - **cargar cuerpos** (`ClassAUGarfio`: `LLEVARMUERTO`, `MSG_SOY_UN_MUERTO`): boina verde y espía;
  - **barriles** (`ClassAUCogeBarril`: `COGEBARRIL`, `LLEVABARRIL`): solo el boina verde;
  - usar elementos y vehículos (`auUsar`, `auUsarVehiculo`).
- **Balsa:** se puede recoger después de desplegarla. `ClassAUManejaItem` (`OTOK`, `ITTOK`, `BICHOSOLTAR`) manda `MSGA_OBJETO_RECOGER` (`FUN_0042dd90`) y `ClassAcZodiac` lo atiende (**obs.**). En MAPA0000 la balsa está en el mapa, en (968, 1339), y `IT_BALSA` empieza no disponible: aparece cuando el marine la coge (**inf.**).
- **Cepo y bombas:** al tocar uno ya colocado, el zapador va hacia él (`FUN_00430200`, `FUN_0042ee40`; **obs.**). Que lo recoja al llegar es **inf.** (los objetos atienden `MSGA_ENTRADAENCONTENEDOR`). `MSGA_RECOGE_BOMBAS` le añade bombas (**obs.**). Hay dos tipos de bomba: de tiempo (`IT_BOMBATIEMPO`, macro `BOMBARET`, `.Retardo`) y por control remoto (`IT_CARTUCHO` + `IT_ACTIVADOR`, macro `BOMBAACT`, `.ACTIVABLE`).
- **Señuelo:** `IT_SEGNUELO` lo deja en el suelo (`DEJASEGNUELO`, inmediato). Después, `IT_ACTSENUELOOFF` / `ON` lo encienden y lo apagan (`MSG_SEGNUELO_ONOFF`). No es una radio.
- **Bucear y camuflarse:** §1.8.

### 1.6 Comandos

| Comando | Verbos (en alguna misión) | Notas |
| --- | --- | --- |
| Boina verde | postura, pistola, cuchillo, mano, señuelo (+ encender/apagar), camuflarse, piolet (misiones 2 y 4) | carga cuerpos y barriles con la mano; escala muros |
| Marine | postura, pistola, cuchillo, mano, arpón (infinito), traje de buzo, balsa | |
| Conductor | postura, pistola, mano, metralleta (a veces no disponible), botiquín | conduce y usa armas fijas: es contexto, no verbo |
| Francotirador | postura, pistola, mano, mirilla (`MUNMIRILLA` de 3 a 8), botiquín (misiones 7, 8, 17) | |
| Zapador | postura, pistola, mano, granada (`GRANADAS`), bomba de tiempo o carga + detonador, cepo, alicates (misión 3) | |
| Espía | postura, pistola, mano, jeringuilla, insignia (`USOS`), uniforme, botiquín | |

### 1.7 Prioridades de las acciones (obs.)

Cada acción tiene una prioridad, su `.CARISMA`, y solo toma el motor si es mayor o igual que la de la acción que lo tiene (`FUN_0041cf70`, `FUN_0041e1c0`). En los comandos: `acMuerte` 999, `acUsaHab` (vehículos) 300, los verbos del jugador `au*` 200, `AcDetenido` 100, `acPisar` y `acDejarRastro` 1.

### 1.8 Camuflarse y bucear (obs.)

Las dos son acciones de usuario del comando (`ClassAU*`). La acción en curso del bicho está en `bicho+0x33c`; al cambiarla (`FUN_00560100`), la anterior recibe el método 10 y el 13 (cancelar) y la nueva el 12 (empezar, con el subcomando). Esto se ha visto en los mensajes del propio bicho (`MSG_PON_A_BUCEAR` → `AuBucear` con `URGENTE`); que las órdenes del jugador pasen por el mismo cambio es **inf.**

**Camuflarse** (`ClassAUCamuflarse`, vtable `0x6dc90c`; estado en `+0x28`):

- **Empezar** (método 12, `FUN_004231d0`): solo si el sector actual (`bicho+0xe4`) es de **tipo 2** (nieve o arena) y nadie le ha visto en el tick anterior (`bicho+0x230`, el bit `FL_VISTOAUX` de `bicho+0x228`, `FUN_0055c0a0`). Si puede, dice `NM` y pasa al estado 1; si no, dice `IM` y no hace nada.
- **Tick** (método 3, `FUN_004234c0`):
  - 1: pide la animación `CAMUFLARSE` a velocidad 1 (`FUN_0055fde0`), que dura `trunc(|b / velocidad|)` ticks (`FUN_0055a700`): **60** en `COMANDO.ANM`. Contador `+0x34` a 0; estado 7;
  - 7: suma uno al contador y, cuando llega a la duración, pasa al 4. Si en el 7 le ven, dice `IM` y lo deja (estados 6 y 0);
  - 4: la animación se para en su fotograma (velocidad `+0x3dc` = 0), el bicho sale de dos listas del mundo (`FUN_006199d0` y `FUN_00619940`: listas `+0x260` y `+0x218` de `[0x7b72f0]`, bits `0x10` y `2` de `entidad+0x38`) y `bicho+0x21c` = 1 (**camuflado**); estado 5;
  - 5: se queda así.
- **Cancelar** (método 10, `FUN_00423090`: dice `NM`; método 13, `FUN_00423010`): si estaba camuflado, vuelve a las listas y dice `NM` otra vez; suelta la animación, `bicho+0x21c` = 0, estado 0. No hay animación de salida.

Que esas listas sean las que miran los ojos de los soldados es **inf.**

**Se dibuja a media transparencia (obs.).** Cada tick, el bicho (`FUN_0055c370`) pasa a su gráfico (`FUN_00582d50` → `FUN_00582110`, `sprite+0x4c`) un parámetro de dibujo: `bicho+0x21c` si está camuflado (1); si no, en el agua y por debajo de su superficie, `sector+0x24 >> 1` en agua poco profunda y 1 en la profunda (`bicho+0x220` > 0; no se ha visto qué es). El blitter (`ClassDC2D` método 7 → `FUN_00636990`, global `0x7d2b80`) pinta las filas de la figura desde ese número hacia abajo mezclándolas al 50 % con lo que hay detrás (`FUN_0064a220`: `(fondo & 0xF7DE) >> 1 + (sprite & 0xF7DE) >> 1`, RGB565) y las demás opacas (`FUN_0064a150`). Con 1, **la figura entera**.

**Bucear** (`ClassAuBucear`, vtable `0x6dc834`, hija de `ClassAcUsuarioGoto`; buceando en `+0x160`):

- **Empezar** (método 12, `FUN_00422b10`): pide al motor los sectores que pisa (`MSGO_MOTOR_GETSECTORESPISADOS`, `FUN_004226f0`) y exige que **todos sean de tipo 1** (agua poco profunda). Si es así, manda `MSGO_MOTOR_SETBUCEAR 1`: el motor (`FUN_004413a0`) se lo pasa al simulador (`FUN_00461440`), que lo acepta si el sitio pasa una comprobación de choque, y quedan a 1 el `+0x98` del motor y el `+0xd8` del simulador. Con el subcomando `URGENTE` no comprueba nada. Aceptado:
  - si nadie le ve y está en la lista `+0x260`, sale de ella (`FUN_006199d0`) y lo apunta en `+0x168`; mientras bucea, lo vuelve a intentar cada tick (`FUN_00422840`);
  - pide `BUCEAR` (bucle por tiempo, `b` = 40, 6 fotogramas) a velocidad 1; pone los bits `0x20000` y `0x800000` en `bicho+0x228`; dobla un número del gráfico (`bicho+0x140 → +0x4c → +8`, guardado en `+0x174`); dice `NM`.
  - Si no se cumple la condición, **no pasa nada y no dice nada**.
- **Mientras bucea:** solo pisa los sectores de agua, tipos 1 y 3 ([navegacion.md](navegacion.md)), y el agua no le frena. Como es una acción "ir a", los toques en el mapa (`MSGA_ACTUASOBREPUNTO`) los atiende ella misma (`FUN_004222a0`, método 24): **anda buceando** y no deja de bucear. Un toque sobre un elemento con el bit `0x2000` en `+0x23c` lo lleva hasta él y, al tocarlo, sale del agua a la fuerza y le manda `MSG_ACTUASOBRE`.
- **Cancelar** (método 10, `FUN_004221a0(0)`: `MSGO_MOTOR_SETBUCEAR 0`; el simulador solo lo rechaza si el cuerpo choca con un obstáculo. Método 13, `FUN_00422d50`): para la marcha, suelta la animación, apaga el sonido, quita los bits, vuelve a la lista y dice `NM`.
- **Sonido:** el constructor (`FUN_004228d0`) crea en `+0x17c` un sonido unido con el código `BUCE` (`BUZO.WAV`, «intfaz: buzo buceando», tabla `0x770c00`) y volumen 0,75 (`0x6dc8b8`). Empezar lo pone en la posición del buzo y lo enciende (`FUN_005d7300`, `FUN_005d8570(1)`); cada tick lo lleva a su posición; cancelar lo apaga (`FUN_005d8570(0)`). Los sonidos unidos ([voces.md](voces.md#efectos)) suenan en bucle (**inf.**) con el volumen según la distancia.
- **Método 17** (`FUN_00422880`, el que pregunta la interfaz, §1.9): devuelve la misma condición de `FUN_004226f0` (todos los sectores pisados de agua poco profunda) y la guarda en `+0x178`. El de camuflarse (`0x41cc20`) devuelve siempre 1.

### 1.9 La interfaz de un comando y la acción en marcha (obs.)

`ClassSubInterfaceAliado` lleva un estado en `+0xdb4`: 0 sin bicho, 1 fuera de juego, **2** libre, **3** verbo pedido, **4** acción de un verbo en marcha, **5** cambio pedido.

- **Tocar un verbo** (`FUN_005dfeb0`): en 2 pasa a 3; en 4, a 5. El verbo pedido va a `+0xdc0`.
- **Arrancarlo** (`FUN_005de2b0`): en 3, busca la acción del verbo (`+0x48`, `FUN_00560090`) y la empieza con su subcomando (`+0x50`, método 12); en 5, antes pregunta a la que corre (método 10) y, si acepta, la cancela (método 13). Pasa a **4** y el verbo queda como **verbo en marcha** (`+0xdbc`).
- **Cada fotograma** (`FUN_005e14b0`): si la acción dice que ha terminado (método 11), de 4 vuelve a 2 (y de 5 a 3) y el verbo en marcha se borra. Camuflarse y bucear no terminan nunca solos: la interfaz se queda en 4.
- **Qué verbos se ven** (`FUN_005def30`): cada verbo con `+0x44` pregunta a su acción (método 17) y guarda la respuesta en `+0x2c`. Se ve si está disponible y, además, si no hay verbo en marcha, o si el que corre tiene `+0x38` ≠ 0, o si **es el que corre**. En la tabla estática, `+0x38` = 0 en `BALSA`, `TRAJEBUZO`, `BOMBATIEMPO`, `CARTUCHO`, `ACTIVADOR`, `SEGNUELO`, `CAMUFLARSE` y `CEPO`: **mientras corren, la pila es solo ese verbo**. `+0x44` = 1 en `TRAJEBUZO`, `BOMBATIEMPO`, `CARTUCHO`, `ACTIVADOR`, `UNIFORME` y `CEPO`.
- **Un toque en el mapa** (`FUN_005e0570`): con un verbo en marcha (salvo si su acción es la 35, que no lleva ningún verbo de la tabla), se le pasa a la acción que corre (su método 4). El buceo lo atiende (anda buceando); camuflarse y la postura lo ignoran (su método 4 solo responde a la depuración).
- **Tocar el verbo en marcha:** lo deshace (lo que se ve en el juego). En el código, `FUN_005dfeb0` compara con `+0xf84` antes de pedir el cambio; ese camino no se ha seguido entero.

## 2. Lo que hace el port

### Datos

- `resolveInterface` lee `.SUBINTERFACES` (`.ITEMS` con `.DISPONIBLE`, `.ACCION` y `.CURSOR`; `.ELEMUSABLES`) e `.INFOCARAS`. `pnpm convert:mission` lo deja en `interface.json`.
- `commandoLoadout` lee de cada comando sus acciones con su `CARISMA`, las armas de `auDisparar .ARMAS`, su munición (`MUN*`, `GRANADAS`, `FLECHAS`; `PETARDOS` no se sabe de qué arma es), los objetos que manejan sus `auManeja*` (`.OBJETOS`, `.TOKENCEPO`), los `USOS` de `auInsignia` y lo que lleva en `.ELEMENTOS`.

### Catálogo (nuestro)

Fijo, en `VERBS` ([src/sim/verbs.ts](../../src/sim/verbs.ts)), con un rango que decide el orden en la pila (de abajo arriba). A igual rango, el orden del catálogo. Cada verbo dice su **uso** (`immediate`: actúa al tocarlo; `target`: se arma y el siguiente toque en el mapa es el objetivo; `drop`: se arma y lo deja a los pies), su **recurso** (munición de un arma, dosis, objetos de una macro, usos o nada) y, en los pares, su **grupo de hueco** (`posture`, `decoy`).

| Rango | Verbos |
| --- | --- |
| 1 | `AGACHARSE` / `LEVANTARSE` (inmediato, grupo postura) |
| 2 | `PISTOLA` (objetivo, infinita) |
| 3 | `MANO` |
| 4 | `CUCHILLO`, `JERINGUILLALETAL` |
| 5 | `MIRILLA`, `ARPON` (infinito), `METRALLETA` (munición / 5), `GRANADA` |
| 6 | `SEGNUELO` (suelta), `BALSA`, `BOMBATIEMPO` (suelta), `CARTUCHO` (suelta), `BOTIQUIN` (dosis), `UNIFORME` (inmediato) |
| 7 | `ACTSENUELOOFF` / `ON` (inmediatos, grupo señuelo), `ACTIVADOR`, `CEPO` (suelta), `CAMUFLARSE`, `TRAJEBUZO`, `PIOLET` (inmediatos), `INSIGNIA` (usos), `ALICATE` |

Como la postura, la pistola y la mano las tienen todos, las tres de abajo no se mueven al cambiar de comando. Los `IT_…` que no están en el catálogo (`LLAVE`, `LANZALLAMAS`, `BALLESTA`, `FUSIL`; ningún MIS los pone en `.ITEMS`) se ignoran.

### Estado de cada comando

`createKit` lo inicializa como el original: los verbos de sus `.ITEMS` con su `.DISPONIBLE`, más la postura (agacharse sí, levantarse no); la munición de `+0x74`, sobrescrita por las claves `MUN*`; 6 dosis de botiquín. Los contadores: `verbCount` (munición / gasto, dosis, objetos que lleva de la macro del verbo, usos; `null` si no hay número). `spend`, `refill`, `pickWeapon` y `applyDose` son las reglas de gasto y recarga de §1.3 y §1.4. Nadie las llama todavía: no hay disparos ni heridas.

### La pila

`verbStack(kits)` (el último kit es el del último seleccionado):

- **uno solo:** sus verbos visibles (disponibles y, si tienen contador, por encima de 0), por rango; de cada par, el primero disponible. Un verbo agotado desaparece y vuelve al recargarlo;
- **varios:** la postura del último y, de `PISTOLA` y `MANO` (lo que permite el `SUBINTERFACEMULTIPLE` del original), los que tienen visibles todos. Un cuchillo o un botiquín mandarían a todos contra el mismo objetivo.

### Árbitro y acciones

- `MotorArbiter` ([src/sim/arbiter.ts](../../src/sim/arbiter.ts)): una acción de prioridad mayor o igual se queda con el motor y la que lo tenía espera; una menor espera. Al soltarlo, lo toma la mayor de las que esperan. **Supuesto:** que la acción desplazada espere en cola (en el original vuelve a pedirlo).
- Cada comando lleva un árbitro. Andar es su `auGoto` y cada verbo pide el motor con el `CARISMA` de su acción en el MIS (200 si no la trae). Una orden que no consigue el motor se descarta (**supuesto**); hoy no pasa, porque no hay acciones de más de 200.
- La orden es `{ type: 'verb', unit, verb, target? }`, encolada como las demás (determinista). Cada verbo es una `VerbAction` con su fase (`approach`, `draw`, `aim`, `act`, `end`, como el `+0x28` de `ClassAUDisparar`) y su resultado (`done`, `NM`, `IM`; las voces `NM` / `IM` ya están en [voces.md](voces.md)). En esta fase:
  - **postura:** la transición `AGACHARSE` de siempre; al acabar, el hueco cambia (`AGACHARSE` ↔ `LEVANTARSE`);
  - **camuflarse** y **traje de buzo:** §2.1;
  - **los demás:** un *stub* que termina en el mismo tick sin efecto. El panel de depuración lo enseña como «pendiente». Un *stub* no para una marcha: el `auGoto` recupera el motor.

### 2.1 Camuflarse y bucear

- **La interfaz (§1.9):** `Kit.running` es el verbo en marcha (`+0xdbc`): se pone al arrancar la acción y se borra en el tick en que termina. Cada verbo lleva `exclusive` (`+0x38` = 0) y `live` (`+0x44`); `VerbSlot.allowed` es la respuesta del método 17 de su acción, que el mundo pregunta en cada tick (solo el traje de buzo; los demás vivos no están modelados y quedan permitidos). `verbShown` es la regla de `FUN_005def30` y la usan la pila y `startVerb`: un verbo que no se ve no se ejecuta.
- La fase `hold` de una `VerbAction` es un efecto que dura hasta que algo lo cancela (camuflado, buceando); la acción guarda el motor. `state` y `ticks` son el estado propio de la acción y su contador (`+0x28` y `+0x34` de `ClassAUCamuflarse`). El panel enseña `hold` como «activo hasta otra orden».
- **Camuflarse:** los estados 1, 7, 4 y 5 del original, en el mismo orden y con los mismos ticks: la animación `CAMUFLARSE` empieza en el tick siguiente a la orden y el comando queda camuflado (`Unit.camouflaged`) 61 ticks después, en el último fotograma. Visto (`Unit.seen`) no puede o lo deja; hoy nadie le ve, porque no hay detección. Si estaba andando, para. Desde que empieza, la pila es solo `CAMUFLARSE`, los toques en el mapa no hacen nada y tocar el verbo lo deshace. Camuflado se dibuja con `alpha` 0,5 (`seeThrough`, la mezcla al 50 % del original).
- **Traje de buzo:** la condición de `FUN_004226f0` (`World.canDive`) con los sectores que toca el círculo del cuerpo (`sectorsUnder`; cómo llena el motor su lista no se ha leído). El verbo solo se ve donde se cumple: no en tierra ni, buceando, en agua profunda (ahí la pila queda vacía y no se puede salir). Buceando (`Unit.diving`) anda por el grafo del buceador (`World.meshOf`), sin la mitad del agua, con la animación `BUCEAR` (`Unit.pose`, la petición de animación del bicho, que manda sobre las de andar y estar quieto) y el sonido `BUCE` (`Unit.sound`). La pila es solo el traje; un toque en el mapa lo lleva buceando, sin el `auGoto`. Al bucear y al salir no se comprueba el choque del simulador.
- **Voces:** la simulación apunta las frases (`MV` al empezar a andar, también buceando, salvo corriendo; `NM`, `IM`; `World.takeSaid`) y el motor las dice con las reglas de [voces.md](voces.md). Un toque que la acción en marcha ignora no dice nada.
- Que el comando camuflado o buceando salga de las listas del mundo no tiene efecto todavía: es para cuando haya detección.

### Interfaz (nuestro)

- Una pila abajo a la derecha, en espejo de la de retratos, a 12 px de los bordes o a los márgenes seguros si son mayores: tarjetas pegadas, del mismo tamaño que los retratos (`stackScale`): el mismo para retratos y verbos. Como mucho 4/3 de píxel CSS por píxel del marco en pantalla táctil (tarjetas de 72 px en un iPad) y 2 en escritorio (96 px); si no caben los 7 verbos que puede llegar a tener un comando (o los retratos, bajo los botones de arriba), justo la escala que los llena, aunque sea fraccionaria: 48 px en un Android de 360 px de alto, 57 en uno de 423. El pixel art (marcos, retratos y barra) se pinta entonces con *sharp bilinear*, como el mapa ([src/components/sharp.ts](../../src/components/sharp.ts)): una copia ampliada por bloques al número entero siguiente que el navegador reduce con filtrado lineal, así que cada píxel es un bloque igual y nítido. No depende de cuántos verbos tenga el seleccionado. El botón de pantalla completa va arriba a la izquierda, a la derecha del de depuración.
- **Inmediato:** un toque y lo ejecutan todos los seleccionados (con varios, solo la postura: la del último vale para todos).
- **Objetivo y suelta:** un toque lo arma y otro lo desarma. Con un verbo armado, el siguiente toque en el mapa es la orden, caiga donde caiga (también sobre un comando: el botiquín apunta a él), y el verbo se desarma. Arrastrar o pellizcar no lo consume. Un cambio de selección lo desarma.
- El verbo armado (`ACTUALILUMINADO`) es del motor, por interfaz: el de cada comando o el de varios. Se ve como una línea fina de color sobre la ventana. El contador va arriba a la derecha de la ventana, con sombra.
- **Gráficos:** el marco (`marco-verbo.png`, 50 × 48) es el del retrato hasta la columna 43 y su borde izquierdo en espejo; la ventana, 38 × 38 en (6, 5), como la del retrato. Cada icono es una imagen aparte (fondo negro) a 38, 76 y 114 px como mucho, nunca por encima de la resolución del original, que la interfaz pone con `srcset`; si el mayor no llega a 60 px, se añaden copias por bloques ×2 y ×3 (*sharp bilinear*). Las recetas (recorte, giro, escala, desplazamiento y las prolongaciones de alicates, cartuchos y piolet) son las aprobadas en la revisión, y la salida coincide byte a byte con la propuesta revisada.

## 3. Abierto

- Qué es exactamente el campo `+0x74` de un verbo (inmediato o no) y los dos cursores `+0x78` / `+0x7c`.
- Dónde y cómo pintaba el original el contador (`ClassVentanaBalas`, vtable `0x6fb574`).
- Si el zapador recoge el cepo o la bomba al llegar, y si el señuelo se recoge.
- El camino exacto del interfaz cuando se toca el verbo en marcha (`+0xf84` en `FUN_005dfeb0`), y qué acción es la 35, a la que no se le pasan los toques.
- La transparencia en el agua (el parámetro `sector+0x24 >> 1` y qué es `bicho+0x220`): no se aplica.
- Qué listas son `+0x260` y `+0x218` (camuflarse y bucear sacan de ellas al comando) y qué número del gráfico dobla el buceo (`bicho+0x140 → +0x4c → +8`).
- Qué son los bits `0x20000` y `0x800000` de `bicho+0x228` que pone el buceo, y las llamadas `FUN_005d7300` (cada tick, en la posición del bicho) y `FUN_005d8570(1 / 0)`.
- Cómo se asigna el grupo de hueco `+0x70`: en la tabla estática está a 0 en todos los verbos.
- El significado de `+0x24` (¿alcance?), `+0x28` (¿daño?) y `+0x2c` (¿recarga?) de la tabla de armas: hará falta para los disparos.
- De qué arma es la munición `PETARDOS`.
- Si una acción desplazada por otra de más prioridad vuelve a pedir el motor o espera.
- Si el icono de los interruptores del señuelo enseña el estado (como el original) o la acción (como la postura). Hasta decidirlo, como el original.
