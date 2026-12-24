# Los verbos de los comandos

Lo que cada comando puede hacer además de andar: postura, armas, mano, señuelo, botiquín… En el original son los iconos de su interfaz; aquí, una pila abajo a la derecha. Todo sale de los MIS de las 26 misiones, de los WAD de la interfaz y de `Commandos.exe` (REA + Ghidra). **Obs.** = lo hace el código (se cita la dirección). **Inf.** = deducido.

Código: [src/formats/interface.ts](../../src/formats/interface.ts) (lectura del MIS), [src/sim/verbs.ts](../../src/sim/verbs.ts) (catálogo, estado y contadores), [src/sim/arbiter.ts](../../src/sim/arbiter.ts) (prioridades), [src/sim/verbAction.ts](../../src/sim/verbAction.ts) y [src/sim/world/verbs/](../../src/sim/world/verbs/) (la orden `verb`: [running.ts](../../src/sim/world/verbs/running.ts) la lleva, con la tabla `MECHANICS` de qué hace cada verbo, y cada mecánica está en su fichero), [src/sim/objects.ts](../../src/sim/objects.ts) (los objetos: el señuelo), [src/engine/game/missionWorld.ts](../../src/engine/game/missionWorld.ts) (kits y objetos de la misión), [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts) (verbo armado, toques), [VerbStack.vue](../../src/components/VerbStack.vue) y [VerbCard.vue](../../src/components/VerbCard.vue). Los gráficos los genera `pnpm convert:ui` ([tools/verbIcons.ts](../../tools/verbIcons.ts), recetas en [tools/verb-icons.json](../../tools/verb-icons.json)).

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
| `+0x4c` | 1 = en marcha, un toque en el suelo se le pasa (y suelta a un detenido, `FUN_005e0570`) | obs.: 0 en `BALSA`, `BOMBATIEMPO`, `CARTUCHO`, `ACTIVADOR`, `SEGNUELO`, `ACTSENUELOON`, `ACTSENUELOOFF`, `CAMUFLARSE`, `CEPO`, `AGACHARSE` y `LEVANTARSE`; 1 en los demás ([detencion.md §5](detencion.md#5-lo-que-puede-hacer-el-jugador)) |
| `+0x50` | subcomando (`PISTOLA`, `SUELTA`, `ACTIVA`, `DESACTIVA`, `LETAL`, `AGAC`, `LEVA`) | obs. |
| `+0x70` | grupo de hueco | obs. (`FUN_005dccd0`, `FUN_005dcd20`) |
| `+0x74` | 1 = inmediato, sin objetivo | inf. (1 en postura, traje, camuflarse, señuelo, bombas, cepo, uniforme, piolet; 0 en armas, mano, botiquín…) |
| `+0x90` | `BPERMITIDOENVEHICULOS` | obs. (lector `FUN_005dcf70`, 0 por defecto, `SI` → 1): solo `IT_MIRILLA` e `IT_TRAJEBUZO`; son los verbos que se pueden usar desde un vehículo ([vehiculos.md](vehiculos.md#bajar-lo-que-hace-el-original-y-el-verbo-barca)) |
| `+0x78`, `+0x7c` | los dos cursores del verbo en marcha: el primero si el método 14 de su acción da 0 y el segundo si da 1 (las armas: donde se puede disparar y donde no; el buceo: sobre la balsa y en lo demás) | obs.: `IT_PISTOLA` `0x1c` / `0x1d`, `IT_METRALLETA` `0x1e` / `0x1f`, `IT_MIRILLA` `0x18` / `0x19` ([disparo.md §1.9](disparo.md#19-el-cursor-se-puede-disparar-ahí-obs)); `IT_TRAJEBUZO` `0x15` / `0x14` (§1.8) |

Ids: `PISTOLA` 1, `BALSA` 3, `CARTUCHO` 4, `CEPO` 5, `GRANADA` 6, `CUCHILLO` 7, `PIOLET` 8, `LLAVE` 11, `MIRILLA` 12, `ACTIVADOR` 13, `TRAJEBUZO` 14, `MANO` 15, `LANZALLAMAS` 17, `BALLESTA` 28, `UNIFORME` 30, `FUSIL` 31, `METRALLETA` 32, `CAMUFLARSE` 33, `ALICATE` 34, `JERINGUILLALETAL` 35, `INSIGNIA` 36, `SEGNUELO` 37, `ACTSENUELOOFF` 38, `ACTSENUELOON` 39, `BOTIQUIN` 69, `AGACHARSE` 70, `LEVANTARSE` 71, `ARPON` 72, `BOMBATIEMPO` 73.

- **Agacharse y levantarse son verbos** (`IT_AGACHARSE` 70 e `IT_LEVANTARSE` 71, ejecutados por `ClassAUAgacharse`; subcomandos `AGAC` / `LEVA`). Al empezar, agacharse está disponible y levantarse no. Ningún MIS los pone en `.ITEMS`: el original los pintaba en la barra general, con `AGACHAR.RLE` / `DEPIE.RLE` de `GLOBAL.WAD`. Todos los comandos tienen `.NOAGACHA 0`.
- **Huecos compartidos (obs.):** cuando un verbo deja de estar disponible, `FUN_005dcd20` pasa su hueco al siguiente disponible de su mismo grupo (`+0x70`). Un hueco, un icono que cambia: así funcionan postura y señuelo encendido/apagado.
- La tabla de iconos (`0x771c40`, registros de `0x28`) asocia cada verbo a su WAD de `BMPS/SYSTEM/OPCIONES` y a su imagen normal y marcada (`M_*`).

### 1.3 Munición (obs.)

Tabla de armas en `0x7501e0`, registros de `0xa8`: `PISTOLA` 1, `MIRILLA` 2, `METRALLETA` 3, `BALLESTA` 4, `GRANADA` 5, `ARPON` 6.

| Campo | Pistola | Mirilla | Metralleta | Ballesta | Granada | Arpón |
| --- | --- | --- | --- | --- | --- | --- |
| `+0x24` alcance (float) | 300 | 1000 | 400 | 800 | 300 | 200 |
| `+0x28` (float, no visto) | 80 | 100 | 100 | 100 | 200 | 100 |
| `+0x2c` enfriamiento (ticks) | 1 | 10 | 10 | 10 | 1 | 60 |
| `+0x70` disparo retardado | 0 | 0 | 0 | 0 | 1 | 0 |
| `+0x74` munición por defecto | 1 | 0 | 0 | 0 | 0 | 1 |
| `+0x78` gasto por disparo y divisor del contador | 1 | 1 | 5 | 1 | 1 | 1 |
| `+0x7c` id del verbo | 1 | 12 | 32 | 28 | 6 | 72 |

Las animaciones de desenfundar (`+0x30`) y de disparar (`+0x50`) y lo que hace cada campo al disparar: [disparo.md §1.2](disparo.md#12-la-tabla-de-armas-obs).

- **Lectura** (`FUN_00426560`, `auDisparar`): `.ARMAS` habilita armas (`+0x98[i]`). La munición (`+0x48[i]`) se lee de `MUNPISTOLA`, `MUNMIRILLA`, `MUNMETRA`, `FLECHAS`, `GRANADAS`, `PETARDOS` y `MUNARPON`. `MUNFUSIL`, que trae algún MIS, **no lo lee nadie**.
- **Gasto** (`FUN_004273e0`): restar `+0x78`; al llegar a 0, `FUN_0055ef40(id)` → `FUN_005e0270`, que pone el verbo como **no disponible**. Los disparos de pistola (tipos 1 y 2) y de arpón (7 y 8) **no gastan**: munición infinita. La metralleta gasta en su propio bucle (`0x427e46`). El tipo de disparo por arma sale de `FUN_004272f0`. `[0x781a38]` lo anula todo (truco).
- **Contador** (`FUN_004264b0`): `munición / +0x78`, división entera. La metralleta de MAPA0000 enseña 100 / 5 = **20**.
- **La metralleta** (obs., [disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta)): no gasta `+0x78` por tiro, sino 1 por bala en su ráfaga, y la quinta no gasta: **4 por ráfaga, 25 ráfagas con 100**. Tras la 24.ª quedan 4 y el contador marca 0, pero **el verbo se ve**: la pila solo mira si está disponible (`FUN_005def30`). La 25.ª lo deja no disponible y, en el estado 1 siguiente, la acción para con `IM`.
- **Recarga** (`FUN_00427800`): `MSGA_RECARGA_ARMA` suma munición si el arma está habilitada; `MSGA_RECOGE_ARMA` habilita un arma que no tenía y le pone su munición. Las fuentes son los cuerpos y las cajas: `FLAGSRECOGER` con `FL_GRANADAS`, `FL_METRALLETA` y `FL_BALASFRANCOT`, en `ClassAUCoger`, `ClassAcRecarga` y `ClassAcRecogeArma`. **Un verbo agotado puede volver.**
- Por misión: `MUNMIRILLA` va de 3 a 8, `GRANADAS` de 1 a 4 y `MUNMETRA` es 100.

### 1.4 Botiquín

`ClassAUBotiquin` (vtable `0x6dc72c`, hija de `AcUsuarioGoto`): lector `FUN_004218d0`, mensajes `FUN_00421980`, tick `FUN_00421d90`, dosis `FUN_004215f0`. Estado en `+0x160`, herido en `+0x17c`, contador en `+0x174`, «ya puesta» en `+0x170`.

**Observado:**

- **Dosis** en `+0x178`: **6** por defecto (`0x421f09`); la clave `USOS` pondría `USOS × 2`, pero ningún MIS la usa para el botiquín.
- **Empezar** (método 12, `0x421520`): estado 1 («ACTIVA»).
- **Sobre un elemento** (`MSGA_ACTUASOBREELEMENTO`): si su método 2 (vtable+8, `0x421bc4`) da 2 y `energía < máximo`, va hacia él (`FUN_0041eab0`, diciendo `MV` si no corre) y pasa al estado 3. El 2 lo da `ClassBichoAliado` (`0x55ef10`); `ClassBicho`, los soldados, da 1 (`0x559310`): **solo cura a aliados. No mira si está muerto.** Con la energía llena, o con cualquier otra cosa, va hasta el elemento (estado 2), también diciendo `MV` y sin decir que no puede; uno mismo entero incluido.
- **Sobre un punto** (`MSGA_ACTUASOBREPUNTO`): va al punto (estado 2; corriendo con doble clic), esté en el estado que esté.
- **Estado 3:** en cada tick mira si el herido está al alcance de la mano (`FUN_0055aca0`); si no, sigue tras él aunque se mueva. La búsqueda (`FUN_0041e240`) no mira si ha muerto, si va en un vehículo o si está en una casa. Sin camino, dice `NM` y se queda en el estado 3. Al alcanzarlo para el motor, pide la animación `JERINGA` (velocidad 1, prioridad 6) con el último argumento de `FUN_0055fde0` a 1, que **le quita la postura agachada**, pone el contador a 0 y pasa al 4. No se gira hacia él.
- **Estado 4:** el contador sube mientras no pase de la duración de la animación (`bicho+0x3d0`); **al llegar a 10 se pone la dosis**. Cuando la ha pasado, la pone si no lo había hecho y termina. Ya no mira dónde está el herido.
- **La dosis:** si al herido le falta energía, `energía += 34` (`0x22`), sin pasar del máximo, y gasta una. **Con la energía llena no gasta nada.** Con 0 dosis, el verbo 69 deja de estar disponible.
- **Cancelar** (método 13, `0x421580`): suelta la animación y para; dice `NM` salvo en el estado 4.
- **Cursor:** tiene los suyos, `0x2d` y `0x2e` (`+0x78`, `+0x7c` de su registro); el primero sobre un aliado al que le falta energía y el segundo en lo demás (método 14, `+0x16c`; la comprobación, `0x4216c0`).
- **`JERINGA` solo está en `ESPIA.ANM`, `ESPIAA.ANM` y `OFICIAL.ANM`.** El conductor (`MECANIC.ANM`) no la tiene. `FUN_0055a700` no escribe la duración si no encuentra la secuencia, y `FUN_0055fde0` la acaba de poner a 0. `FUN_005545c0` no pone otra: deja la que estaba.
- **Al entrar en un vehículo o una casa**, `FUN_005375c0` saca al bicho de la selección: ya no se puede tocar.

**Inferido:**

- El conductor cura **sin animación**, con la dosis en el segundo tick tras llegar (duración 0).
- Curarse a uno mismo sale del mismo camino: uno está siempre a su alcance.
- Agachado, buceando o camuflado **la acción no mira nada**: basta que el toque dé con el bicho. Desde un vehículo no se puede usar (`BPERMITIDOENVEHICULOS` = 0).
- No suena ninguna voz ni efecto al pinchar.

### 1.5 La mano y otras acciones

La lista completa de objetos (qué se suelta, se recoge y se usa, y en qué misiones) y cómo reparte la mano según lo que toca: [objetos.md](objetos.md).

- **Mano** (`IT_MANO`): un solo verbo, y lo que hace depende de las acciones del comando:
  - coger objetos y registrar cuerpos (`ClassAUCoger`, `MSG_SOY_UN_MUERTO`): todos;
  - **cargar cuerpos** (`ClassAUGarfio`: `LLEVARMUERTO`, `MSG_SOY_UN_MUERTO`): boina verde y espía;
  - **barriles** (`ClassAUCogeBarril`: `COGEBARRIL`, `LLEVABARRIL`): quien tenga `auCogeBarril`, en los datos solo el boina verde. También con un toque sin verbo: §1.12;
  - usar elementos y vehículos (`auUsar`, `auUsarVehiculo`).
- **Balsa:** `IT_BALSA` la despliega delante, en el agua, y la mano (o el mismo verbo, junto a ella) la pliega y la recoge: §1.11. En MAPA0000 la balsa está en el mapa, en (968, 1339), y `IT_BALSA` empieza no disponible: aparece cuando el marine la recoge (**obs.**: el estado 5 de `ClassAUManejaItem` lo muestra).
- **Cepo y bombas:** con la mano, el zapador va hasta uno ya colocado y lo recoge al llegar: vuelve a su contenedor y el verbo vuelve a verse (**obs.**, §1.13 y §1.14). `MSGA_RECOGE_BOMBAS` le añade bombas (**obs.**). Hay dos tipos de bomba: de tiempo (`IT_BOMBATIEMPO`, macro `BOMBARET`, `.Retardo`) y por control remoto (`IT_CARTUCHO` + `IT_ACTIVADOR`, macro `BOMBAACT`, `.ACTIVABLE`).
- **Señuelo:** `IT_SEGNUELO` lo deja delante, `IT_ACTSENUELOOFF` / `ON` lo encienden y lo apagan (`MSG_SEGNUELO_ONOFF`) y la mano lo recoge: §1.10. No es una radio.
- **Bucear y camuflarse:** §1.8.

### 1.6 Comandos

| Comando | Verbos (en alguna misión) | Notas |
| --- | --- | --- |
| Boina verde | postura, pistola, cuchillo, mano, señuelo (+ encender/apagar), camuflarse, piolet (misiones 2 y 4) | carga cuerpos y barriles con la mano; escala muros tocándolos, sin verbo (`auEscalar .ESCALAMUROS SI`, [escalar.md](escalar.md)) |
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

La `+0x260` es la que miran los ojos de los soldados (obs., `FUN_005fdff0`, [vision.md](vision.md#la-detección-observado)); la `+0x218`, no se ha visto quién la usa.

**Se dibuja a media transparencia (obs.).** Cada tick, el bicho (`FUN_0055c370`) pasa a su gráfico (`FUN_00582d50` → `FUN_00582110`, `sprite+0x4c`) un parámetro de dibujo: `bicho+0x21c` si está camuflado (1); si no, en el agua y por debajo de su superficie, `sector+0x24 >> 1` en agua poco profunda y 1 en la profunda (`bicho+0x220` > 0; no se ha visto qué es). El blitter (`ClassDC2D` método 7 → `FUN_00636990`, global `0x7d2b80`) pinta las filas de la figura desde ese número hacia abajo mezclándolas al 50 % con lo que hay detrás (`FUN_0064a220`: `(fondo & 0xF7DE) >> 1 + (sprite & 0xF7DE) >> 1`, RGB565) y las demás opacas (`FUN_0064a150`). Con 1, **la figura entera**.

**Bucear** (`ClassAuBucear`, vtable `0x6dc834`, hija de `ClassAcUsuarioGoto`; buceando en `+0x160`):

- **Empezar** (método 12, `FUN_00422b10`): pide al motor los sectores que pisa (`MSGO_MOTOR_GETSECTORESPISADOS`, `FUN_004226f0`) y exige que **todos sean de tipo 1** (agua poco profunda). Si es así, manda `MSGO_MOTOR_SETBUCEAR 1`: el motor (`FUN_004413a0`) se lo pasa al simulador (`FUN_00461440`), que lo acepta si el cuerpo no se mete en tierra (abajo), y quedan a 1 el `+0x98` del motor y el `+0xd8` del simulador. Con el subcomando `URGENTE` no comprueba nada. Aceptado:
  - si nadie le ve y está en la lista `+0x260`, sale de ella (`FUN_006199d0`) y lo apunta en `+0x168`; mientras bucea, lo vuelve a intentar cada tick (`FUN_00422840`);
  - pide `BUCEAR` (bucle por tiempo, `b` = 40, 6 fotogramas) a velocidad 1; pone los bits `0x20000` y `0x800000` en `bicho+0x228`; dobla un número del gráfico (`bicho+0x140 → +0x4c → +8`, guardado en `+0x174`); dice `NM`.
  - Si no se cumple la condición, **no pasa nada y no dice nada**.
- **Los sectores que pisa** (`FUN_00446650` devuelve la lista del motor, `+0x6c` cuántos y `+0x70`, 8 como mucho y sin repetir, `FUN_00440ff0`). `MotorAliado` la vacía al empezar cada tick del simulador (método 28, `0x441390`), ande o no, y mete:
  - en la fase 4 de la física ([obstaculos-choq.md](obstaculos-choq.md#paredes-con-el-cuerpo-fase-4-observado)), el sector de detrás de cada arista que toca el cuerpo **y que no es una pared para él** (método 32, `FUN_00445f20`; lo decide `FUN_00460de0` antes de mirar la máscara de fases): uno que puede pisar y sin desnivel;
  - al acabar el tick (método 29, `FUN_00441b50`), el de su centro (`bicho+0xe4`).

  Al que bucea **la tierra le es una pared: nunca está en la lista**, aunque tenga el cuerpo encima, y puede salir pegado a la orilla. La ruta lo lleva hasta a 8 de ella y su radio es 10, así que casi siempre la toca. A pie, la orilla a la que puede subir sí está en la lista (para bucear, el cuerpo entero tiene que estar en el agua), y el agua profunda, que es su pared, no.
- **La comprobación del simulador** (`FUN_00461440` → `FUN_00437f20(máscara de tipos, x, y, radio)`: el centro, a menos del radio por fuera de todas las aristas de un sector de uno de esos tipos): para bucear, ninguno de tipo 0 (tierra); para salir, ninguno de tipo 3 (agua profunda). No mira los CHOQ.
- **Mientras bucea:** solo pisa los sectores de agua, tipos 1 y 3 ([navegacion.md](navegacion.md)), y el agua no le frena. Como es una acción "ir a", los toques en el mapa (`MSGA_ACTUASOBREPUNTO`) los atiende ella misma (`FUN_004222a0`, método 24): **anda buceando** y no deja de bucear (y olvida el elemento al que iba: `+0x16c` = 0, `+0x19c` = 0).
- **Subir a la balsa buceando** (obs.). Con el buceo en marcha, `FUN_005e0570` le pasa también el toque sobre un elemento (`MSGA_ACTUASOBREELEMENTO`). `FUN_004222a0`: si el elemento tiene el bit `0x2000` en `+0x23c` (el de `acZodiac`: la balsa), lo apunta en `+0x19c` con `+0x16c` = 1; sea el que sea, va hacia donde está (método 23, `FUN_0041e960`, que dice `MV` si no es doble clic). Con `+0x16c`, un `MSGA_COLISION_DINAMICA` con otro elemento con ese bit pone el bit 1 de `+0x170`, y el tick (`FUN_00422e30`) entonces lo borra, pone `+0x16c` = 0, **sale del agua a la fuerza** (`FUN_004221a0(1)`: `MSGO_MOTOR_SETBUCEAR` con `0x80`), se cancela (método 13: `NM`) y manda `MSG_ACTUASOBRE` al de `+0x19c`. La balsa contesta con su `acPilotaje` `MSG_SOY_UN_VEHICULO` (si no está bloqueada; `acZodiac` solo pone su `+0x38`, el de volver a flote); el comando lo convierte en `MSGA_ENTRAR_HABITACULO` ([objetos.md §1.2](objetos.md#12-el-comando-reparte-por-lo-que-dice-ser-el-objeto-obs)), y su `acUsaHab` (`FUN_0053a4c0`) le busca plaza (`FUN_005393c0`) y **lo sube en el acto** (`FUN_00538530`), desde donde está: no va al punto de subida de la orilla. Sin plaza, no sube (`FUN_00537a90`), y ya ha salido del agua.
- **El cursor buceando** (obs.): con un verbo en marcha, `FUN_005e0f10` deja el cursor a la acción (método 15). El de `AuBucear` (`FUN_00422030`) pone `+0x164` = 1 si bajo el ratón hay un elemento con el bit `0x2000`, y su método 14 (`FUN_00422010`) devuelve `+0x164 == 0`, que elige entre los dos cursores del verbo (como con las armas, [disparo.md §1.9](disparo.md#19-el-cursor-se-puede-disparar-ahí-obs)): los de `IT_TRAJEBUZO` (tabla de `FUN_006d36f0`, registro en `0x7b20b4`) son `0x15` (`CUR_USAR`, la mano que tira de la palanca) sobre la balsa y `0x14` (la flecha) en lo demás. Es el mismo cursor que fuera del agua sobre lo que se usa.
- **Cancelar** (método 10, `FUN_004221a0(0)`: `MSGO_MOTOR_SETBUCEAR 0`; el simulador solo lo rechaza si el cuerpo se mete en agua profunda. Método 13, `FUN_00422d50`): para la marcha, suelta la animación, apaga el sonido, quita los bits, vuelve a la lista y dice `NM`.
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

### 1.10 El señuelo (obs.)

Dos piezas: la acción del comando, `ClassAUManejaSegnuelo` (vtable `0x6dd82c`), y el objeto, `ClassAcSegnuelo` (vtable `0x6eecf0`, macro `SEGNUELO`). La acción guarda sus entradas en `+0x2c` (registros de `0x2c` bytes; `+0x28`, cuántas): el objeto (`+0`), si lo lleva (`+0x24`) y el orden en que lo soltó (`+0x28`, del contador `+0x34`). Además, el estado (`+0x38`), la entrada en curso (`+0x30`), el ángulo que espera (`+0x48`) y el interruptor (`+0x44`).

**Empezar** (método 12, `FUN_00431c40`) con el subcomando del verbo (`SUELTA`, `ACTIVA`, `DESACTIVA`):

1. `ACTIVA` o `DESACTIVA` (`FUN_00430ff0`): toma el señuelo soltado primero (el `+0x28` más bajo que no sea 0). Da la vuelta a `+0x44`, le manda `MSG_SEGNUELO_ONOFF`, cambia el hueco (`ACTIVA`: aparece `ACTSENUELOON` y se oculta `ACTSENUELOOFF`; `DESACTIVA`, al revés) y dice `NM` (tipo 2). La acción termina en el acto. Sin señuelo en el suelo, nada.
2. Si no, recoger (`FUN_00431270`, que es también su respuesta a `MSG_SOY_UN_SEGNUELO`): el primero de sus señuelos en el suelo **al alcance de la mano** (`FUN_0055aca0`: los dos volúmenes a 2 o menos, `bicho+0x17c`, y casi a la misma altura). Se gira hacia él (`MSGO_MOTOR_SETANG`), dice `NM` y pasa al estado 2.
3. Si no, soltar (`FUN_00431bb0`): el primero que lleve y quepa (`FUN_00431430`). Le da el siguiente número de `+0x34`, dice `NM` y pasa al estado 4.

**Dónde cae** (`FUN_00431430` → `FUN_00559ed0`): prueba 16 direcciones, de frente y luego de 22,5° en 22,5° en el sentido de las agujas, a `radio del comando + radio del señuelo + 1` del centro (21 con los cilindros de 10). Vale la primera donde el suelo está a menos de 20 de altura del comando y la física lo acepta (`FUN_00440d90`). Ahí sale del contenedor (`MSGA_SALIDADECONTENEDOR`, que lo apaga), **oculto** (`FUN_00559340(0)`, `bicho+0x120`), y el comando se gira hacia ese ángulo, que se guarda en `+0x48`.

**Tick** (método 3, `FUN_00430e00`):

- 2: lo mete en el contenedor (`FUN_00559d60`; `MSGA_ENTRADAENCONTENEDOR` apaga su sonido); la entrada queda llevada y con orden 0; estado 3.
- 3: `SEGNUELO` vuelve a estar disponible y se oculta el interruptor que se viera (`OFF`, u `ON` si `+0x44` = 1). Termina.
- 4: cuando el comando mira a menos de 5° de `+0x48` (sin normalizar los ángulos), 5.
- 5: el señuelo se ve (`FUN_00559340(1)`) y deja de estar llevado; se oculta `SEGNUELO`, aparece `ACTSENUELOOFF` y `+0x44` = 0. Termina.

**Cancelar** (método 13, `FUN_00430a90`): solo pone el estado a 0. Si se cancela entre el 4 y el 5, el señuelo se queda en el suelo **sin verse** y ya no se puede volver a soltar (no está en el contenedor). El método 10 acepta siempre; el 11 dice que ha terminado cuando el estado es 0.

**El interruptor enseña el estado:** al soltarlo se ve `ACTSENUELOOFF` (apagado), y tocarlo lo enciende (`ACTIVA`); entonces se ve `ACTSENUELOON`, que lo apaga. En la interfaz, los títulos dicen la acción («Encender el señuelo», «Apagar el señuelo»).

**El objeto** (`ClassAcSegnuelo`; mensajes en `FUN_005289d0`):

- su constructor (`FUN_00528570`) crea en `+0x38` un sonido unido a él con el código `DCOY` (`SEGNUELO.WAV`, «máquina: sonido del señuelo», tabla `0x770c00`) y volumen 0,75 (`0x6dc8b8`, el mismo que el del buzo);
- `MSG_SEGNUELO_ONOFF`: si no está en la lista del mundo (bit 4 de `entidad+0x38`), entra (`FUN_006195e0`), `+0x28` = 1 (encendido), `+0x2c` = 1 y su sonido suena (`FUN_005d9840(1)`); si está, sale (`FUN_006197b0`), `+0x28` = 0 y el sonido se apaga;
- `MSGA_SALIDADECONTENEDOR`: si estaba en la lista, sale y se apaga; `MSGA_ENTRADAENCONTENEDOR`: apaga el sonido;
- `MSG_ACTUASOBRE` (la mano lo toca): manda `MSG_SOY_UN_SEGNUELO` a quien lo toca;
- su tick (`FUN_00528700`): encendido, lleva el sonido a su posición (`FUN_005da490`); además baja `+0x30` hasta 0 y luego `+0x2c` hasta 0, que vuelve a `+0x34` = `.INTERVALOSND` (30). Quién lee esos contadores no se ha visto; al leer el MIS apunta `bicho+0x218` a su `+0x28` (encendido). El oído no los usa: lee el ruido que dura ([ruidos-eventos.md §1.1](ruidos-eventos.md#11-los-ruidos-obs)).

**La mano** (`ClassAUCoger`, tick `FUN_004253e0`, estado en `+0x160`):

- 2: anda hacia el elemento (`+0x178`) con su "ir a" (`FUN_0041e4e0`). Si ha desaparecido o lo lleva alguien, lo deja. Al alcance (`FUN_0055aca0`), para y se gira hacia él (`FUN_00424cd0`: `MSGO_MOTOR_SETANG`, ángulo en `+0x170`, contador `+0x174` = 3); estado 5. Con un objeto que no es un señuelo pide además `ANDAR` (bit 4 de `+0x238`).
- 5: cuando mira a menos de 5°, o cuando el contador baja de 0 (4 ticks como mucho), le pasa el elemento según su tipo (`FUN_00424ea0`, [objetos.md](objetos.md#11-la-mano-decide-por-el-tipo-del-objeto-obs)) y termina. El señuelo lleva al comando a `AuManejaSegnuelo` (`MSG_SOY_UN_SEGNUELO` → `FUN_00431270`), que lo recoge si es suyo y está al alcance.

### 1.11 La balsa (obs.)

Otra vez dos piezas: la acción del marine, `ClassAUManejaItem` (vtable `0x6dd5f4`, la `auManejaBalsa` del MIS), y el objeto, `ClassAcZodiac` (vtable `0x6effc4`, macro `ZODIAC`, gráfico `BARCA`). La acción es general: su lector (`FUN_0042d710`) toma `.OTOK` (`+0x28`, el principio del nombre de su objeto: `BALSA`), `.ITTOK` (`+0x48`, su verbo: `IT_BALSA`) y `.BICHOSOLTAR` (`+0x68`, la animación del comando para soltarlo: `LANZABARCA`, 3 fotogramas en 9 ticks). Encuentra su objeto por el nombre (`bicho+0x14`, con `strncmp`): en el mundo (`FUN_0042e380`) o en su contenedor (`FUN_00557c40`). Estado en `+0x24` (1 en reposo), contador `+0x94`, ángulo `+0x98`, objeto `+0x9c`.

**Empezar** (método 12, `FUN_0042e5c0`): solo en reposo y si el comando no va dentro de nada (`FUN_0042dc20`). Entonces:

1. **Recoger** (`FUN_0042e380`): el primero de sus objetos en el mundo al alcance de la mano (`FUN_0055aca0`) y sin nadie a bordo. Se gira hacia él (`MSGO_MOTOR_SETANG`) y pasa al estado 4.
2. Si no, **soltar** el que lleve: estado 6, contador a 0 y un primer intento de frente (`FUN_0042dc90` con `+0x98` = 0). Sin nada que soltar, termina.

**Soltar** (`FUN_0042dc90`): `FUN_00559ed0` con el ángulo `+0x98` y su último argumento a 1, que hace que la física compruebe además los obstáculos y los personajes (fases `0x18`; el señuelo pasa 0). Si cabe: dice `NM`, lo oculta (`FUN_00559340(0)`), pide `BICHOSOLTAR` hacia delante (prioridad 6) y pasa al estado 7, con `+0x98` como giro pendiente (por encima de 180, menos 360). El objeto sale del contenedor (`MSGA_SALIDADECONTENEDOR`).

**Tick** (método 3, `FUN_0042e120`):

- 6: busca otro sitio. Prueba `+0x98` = orientación + 11,25°·k y luego orientación − 11,25°·k, para k = 1, 2… (lo hace todo en un tick). El código suma la orientación aquí y `FUN_00559ed0` la vuelve a sumar, así que los ángulos probados no son los de alrededor del comando. A los 16 intentos dice `IM` y vuelve a reposo.
- 7: gira al comando lo que queda de `+0x98`, como mucho 45° por tick y escribiendo la orientación directamente (`FUN_00616ef0`), hasta que queda menos de 1°; estado 3.
- 3 (`FUN_0042d880`): cuenta hasta lo que dura la animación pedida (`bicho+0x3d0`); entonces muestra el objeto (`FUN_00559340(1)`), oculta el verbo (`FUN_0055ef40`), quita el bit `0x1000000` de `bicho+0x228` y vuelve a reposo.
- 4 (`FUN_0042dd90`): cada tick le manda `MSGA_OBJETO_RECOGER` al objeto y para el motor (`MSGO_MOTOR_PARAR`). Si el objeto dice que sí, pide `BICHOSOLTAR` **hacia atrás** (velocidad −1, prioridad 10), lo mete en su contenedor (`FUN_00559d60`) y pasa al estado 5.
- 5 (`FUN_0042d900`): cuando acaba la animación, muestra el verbo (`FUN_0055ef20`), pone el bit `0x1000000`, dice `NM` y vuelve a reposo.

**No se puede cancelar:** su método 10 (`FUN_0042d860`) contesta 0, así que la interfaz no la cambia por otra. El 11 da la acción por terminada en reposo; el 13 suelta la animación y la pone en reposo.

**La balsa** (`ClassAcZodiac`; tick `FUN_0053e790`, mensajes `FUN_0053e110`, estado en `+0x24`):

- `MSGA_SALIDADECONTENEDOR` o `MSG_ACTUASOBRE` ponen `+0x38` = 1 (se borra al final de cada tick); `MSGA_ENTRADAENCONTENEDOR` la pone en el estado 7.
- `MSGA_OBJETO_RECOGER` (`FUN_0053de80`): a flote (3) y sin pasajeros (`FUN_0053de20`), se manda `MSGA_NODEJARSUBIR`, pasa al 5 y contesta **que no**; plegada (7), **que sí**; pinchada (8), se pliega (7) sin animación y dice que sí.
- 7, plegada: con `+0x38`, `INFLAR` hacia delante (`FUN_0053e410`) y estado 4.
- 4: espera lo que dura la animación, como mucho 40 ticks (`FUN_0053e6b0`, `+0x7c`); estado 3. `INFLAR` dura 20.
- 3, a flote: un impacto con nadie dentro, o el último pasajero muerto, la llevan al 8 (pinchada, `PINCHAR`; bloqueada para subir, y en agua profunda se hunde: [vehiculos.md](vehiculos.md#la-balsa-pinchada-obs)).
- 5: con pasajeros vuelve al 3; si no, `INFLAR` **hacia atrás** y estado 6.
- 6: espera la animación (20 ticks); estado 7.

Así, recoger la balsa es: el comando pregunta, la balsa se pliega en 20 ticks (y mientras contesta que no), el comando vuelve a preguntar, ella dice que sí y entra en el contenedor mientras él reproduce `LANZABARCA` al revés. Soltarla es: sale del contenedor oculta, se infla desde ese momento y se ve cuando el comando acaba de girarse y de lanzarla.

### 1.12 El barril (obs.)

**Quién:** quien tenga `auCogeBarril` en el MIS. En los datos es solo el boina verde (19 misiones, `MAPA0000` y `MAPA0001` incluidas). Las máscaras de `AcBarrilExpl` y `AuCogeBarril` son `0x80` para coger y `0x80` para usar ([objetos.md §1.4](objetos.md#14-las-máscaras-de-cada-acción-obs)).

**Dos maneras de llegar a él:**

1. **Con la mano** (`IT_MANO`, `auCoger`): al llegar, `FUN_00424ea0` dice `NM` (siempre, sea lo que sea) y reparte por `elemento+0x238 & comando+0x308`. Con `0x80` le manda `MSG_ACTUASOBRE` al barril.
2. **Con un toque sin verbo sobre él:** la interfaz (`FUN_005e0570`) mira `elemento+0x23c & comando+0x304` (`FUN_005de3f0`). Si da algo, y no hay verbo pedido ni en marcha, `FUN_005de4d0` cancela la acción del comando (métodos 10 y 13) y arranca `auUsar` (acción 44). `auUsar` (`FUN_00432c60`) anda hasta el barril, se gira (±5° o un contador) y le manda `MSG_ACTUASOBRE`. El cursor sobre él cambia (`0x15`, `CUR_USAR`, `FUN_005e0f10`); en el port, el toque deja esa marca donde cae hasta que llega o se cancela ([vehiculos.md](vehiculos.md#la-balsa-subir-remar-y-bajar)). Si la máscara no da nada, el toque es un punto: **el mismo barril es una acción para el boina verde y un destino para el marine.**

El barril (`FUN_004e3ed0`) contesta a `MSG_ACTUASOBRE` mandando `MSG_SOY_UN_BARRIL` a quien lo ha tocado. El comando (`FUN_00560bf0`) cambia a `AuCogeBarril` (`FUN_00560100`) y se lo reenvía. Un comando sin `AuCogeBarril` no hace nada más.

**`AuCogeBarril`** (`ClassAUCogeBarril`, vtable `0x6dca1c`, hija de `ClassAcUsuarioGoto`; estado `+0x160`, contador `+0x164`, barril `+0x170`, elemento de destino `+0x174`):

- **Empezar** (método 12, `FUN_00423740`): estado 1 y `+0x174` = 0. `MSG_SOY_UN_BARRIL` (método 4, `FUN_00423fa0`): estado 2, el barril en `+0x170`.
- **Tick** (método 3, `FUN_004237a0`), que acaba con el del "ir a" (`FUN_0041e4e0`):
  - 2: pide `COGEBARRIL` (de una vez, 1 fotograma, `b` = 3: 3 ticks), contador a 0, estado 3;
  - 3: cuenta hasta lo que dura la animación (`bicho+0x3d0`); entonces pide `LLEVABARRIL`, mete el barril en su contenedor (`FUN_00559d60`), suena `RABC` y pasa al 4;
  - 4, llevándolo: si tiene elemento de destino y lo tiene al alcance de la mano (`FUN_0055aca0`), lo suelta.
- **Toques mientras lo lleva** (método 4): en un punto (`MSGA_ACTUASOBREPUNTO`, también con doble toque) anda llevándolo (método 24, que dice `MV`). Su segundo argumento es el sector del punto (`param_2[9]`), no el de correr, que va a 0: **con el barril no se corre.** Si en el punto hay un elemento (`FUN_00598360`), lo apunta en `+0x174`. En un elemento (`MSGA_ACTUASOBREELEMENTO`) va hacia él (método 23).
- **Soltar = cancelar** (método 13, `FUN_00423ed0`): lo llama cualquier acción que la sustituya, **cualquier verbo** (también la postura, `ClassAUAgacharse`), la mano o un toque sobre algo que se usa. Para la marcha. Si lo lleva (4): `FUN_00423bd0(1)` y, si no cabe, `FUN_00423bd0(0)`; si tampoco, dice `IM` y nada más (el barril sigue en el contenedor y la acción en el 4, aunque la nueva empiece). Si cabe, o si aún no lo había cogido (2 y 3), dice `NM`, suelta la animación y pasa al 0.
- **Dónde cae** (`FUN_00423bd0(sólido)`): para k = 0…31, +11,25°·k y luego −11,25°·k respecto a donde mira, con `FUN_00559ed0` (a radio + radio + 1 = 21 del centro). Con `sólido` = 1 cuentan los obstáculos y los personajes; con 0, no. En el primer sitio donde cabe sale del contenedor **visible**, el comando **gira de golpe** a ese ángulo (`FUN_00616ef0`), el motor del barril recibe `MSGO_MOTOR_BORRAFISICA` y suena `RABS`.
- El método 10 acepta siempre; el 11 da la acción por terminada en el estado 0.
- **Sonidos** (`FUN_005d7290` → `FUN_005d6e70`): una vez, sin posición, a 0,75: `RABC` (`ESFUERZO.WAV`, «aliado: coge barril») y `RABS` (`BARRIL.WAV`, «aliado: suelta barril»).
- **Animaciones** (`COMANDO.ANM`): `COGEBARRIL`, de una vez; `LLEVABARRIL`, en bucle **por distancia** (`a` = 33, 8 fotogramas, como `ANDAR`). Parado, se queda en el fotograma en el que está.

### 1.13 La bomba (obs.)

Dos piezas: la acción del zapador, `ClassAUManejaBomba` (vtable `0x6dd6b4`, `auManejaBomba` del MIS), y el objeto, `ClassAcBomba` (vtable `0x6eb8d0`, macros `BOMBARET` y `BOMBAACT`, gráficos `ARTEFACT` y `CARTUCHO`). La acción guarda sus entradas en `+0x28` (`+0x2c`, cuántas), registros de `0x40` bytes: el objeto (`+0`), `.ACTIVABLE` (`+0x30`, 1 con `SI`), **se arma al soltarla** (`+0x34`, 1 si no es activable), llevada (`+0x2c`) y orden de soltado (`+0x3c`, del contador `+0x34` de la acción). Lector del MIS `FUN_0042f750`. Estado `+0x38`, contador `+0x3c`, entrada en curso `+0x30`, ángulo `+0x44`.

**`.ACTIVABLE NO` es la bomba de tiempo, que se arma sola al soltarla; `SI`, la carga, que espera al detonador.**

**Empezar** (método 12, `FUN_0042fed0`) con el subcomando del verbo: `ACTIVA`, el detonador (`FUN_0042fa50`, no leído); `SUELTA`, soltar; otro, recoger.

- **Soltar** (`FUN_0042f030`): la primera entrada llevada que quepa (`FUN_0042e820`: las 16 direcciones del señuelo, `FUN_00559ed0(…, 0)`, sin obstáculos ni personajes). El comando gira hacia el sitio (`MSGO_MOTOR_SETANG`), el motor de la bomba recibe `MSGO_MOTOR_BORRAFISICA`, la bomba sale del contenedor **oculta** y el ángulo va a `+0x44`. Dice `NM`, la entrada toma el siguiente orden y pasa al estado 4. Si ninguna cabe, nada, sin decir nada.
- **Recoger** (`FUN_0042ee40`, también su respuesta a `MSG_SOY_UNA_BOMBA`): la primera entrada **no llevada** al alcance de la mano (`FUN_0055aca0`), no necesariamente la que se ha tocado. Dice `NM`, se gira hacia ella, pide `PONEBOMBA` **hacia atrás** (velocidad −1, prioridad 10, una vez), contador 0, estado 2.

**Tick** (método 3, `FUN_0042ebe0`):

- 2: la mete en el contenedor (`FUN_00559d60`); llevada = 1, orden = 0; estado 3.
- 3: cuenta hasta lo que dura la animación (`bicho+0x3d0`) y termina.
- 4: cuando mira a menos de 5° de `+0x44` (sin contador que lo limite), `PONEBOMBA` hacia delante (prioridad 6, una vez), contador 0, estado 5.
- 5: cuenta hasta lo que dura la animación; entonces la muestra (`FUN_00559340(1)`), llevada = 0 y, si se arma al soltarla, le manda `MSG_MANIPULA_BOMBA`. Termina.

**No se puede cancelar:** el método 10 (`FUN_0042e660`) contesta 0. El 11 la da por terminada en el estado 0; el 13 (`FUN_0042e640`) suelta la animación y pone el estado 0.

**Verbo vivo** (método 17, `FUN_0042f4b0`): `BOMBATIEMPO` (73) y `CARTUCHO` (4) se ven si alguna entrada está llevada; `ACTIVADOR` (13), si alguna tiene orden ≠ 0 (la que ha explotado, `bicho+0x228 & 0x1000`, lo pierde).

**La mano** sobre una bomba no pasa por ella: con el bit `1`, `FUN_00424ea0` le manda `MSG_SOY_UNA_BOMBA` **al propio comando**, y su `AuManejaBomba` recoge la primera que tenga al alcance. `MSG_ACTUASOBRE` solo lo contesta la bomba con `.ACTIVABLE 1` en su `acBomba` (`+0x40`), y ninguna macro lo pone.

**El objeto** (`ClassAcBomba`; constructor `FUN_004e49e0`, lector `FUN_004e45a0`, mensajes `FUN_004e4e60`, tick `FUN_004e55b0`):

- Parámetros, con el valor por defecto que le da la fábrica (`0x5c19b6`): `.RETARDO` `+0x28` (150), `.RADIO` `+0x34` (200), `.POTENCIA` `+0x2c` (250), `.FUERZA` `+0x30` (10000), `.RELOJ` `+0x38` (1), `.MASAEXPLOSION` `+0x48` (100000), `.ACTIVABLE` `+0x40` (0); `.SINSOCAVON` pone `+0x44` = 0 (por defecto 1: deja boquete). Estado `+0x24` (1 quieta, 2 contando), contador `+0x18`, explotada `+0x3c`. El constructor crea un sonido unido con el código `TKTK` (`TICTAC.WAV`, «máquina: tic-tac bomba»).
- `MSG_MANIPULA_BOMBA` o `MSG_ACTIVA_BOMBA`, sin explotar: entra en la lista del mundo (`FUN_006195e0`); con `ACTIVA`, o si estaba quieta, o si ya había agotado el retardo, **empieza a contar**: contador 0, estado 2 y, si el retardo no es 0, el tic-tac suena en su sitio (`FUN_005d7300`, `FUN_005d8570(1)`). Un `MANIPULA` mientras cuenta la para (estado 1).
- Entrar o salir de un contenedor: contador 0, tic-tac apagado, estado 1. **Recoger una bomba que cuenta la desactiva**; soltada otra vez, cuenta desde 0.
- `MSGA_IMPACTO`, sin explotar: estado 2 y contador = retardo: explota en el tick siguiente (en cadena).
- Tick: contando, contador + 1 y, con `.RELOJ`, `FUN_00592930((retardo − contador) · 60 / retardo)`, un reloj de 60 pasos; al llegar al retardo apaga el tic-tac y **explota**. Explotada, espera a que acabe su animación (`FUN_00553d00`) y sale de las listas del mundo (`FUN_006197f0`, `FUN_006197b0`, `FUN_00619940`): desaparece.
- **Explotar** (`FUN_004e5480`): `FUN_0062e540(10, 1.0)` (no leída); un boquete `BOQUETET` (`FUN_004e4c10`): `GRANDE`, o `NADA` si no deja boquete o el sector bajo ella es de tipo 1 o 3 (agua); la bomba pasa a `EXPLOS1`, secuencia `EXPLOSION1`; suena `XPLO` (`EXPLOSI.WAV`, «explosión normal») a 0,75 (`FUN_005da680`); `bicho+0x228 |= 0x1001`; y el daño en área, `FUN_00575670(bomba, 1, RADIO, POTENCIA)`: `MSGA_IMPACTO` de tipo 1 (muerte instantánea) a todo lo que haya en el radio, comandos incluidos, y a las otras bombas y los barriles ([muerte.md §1.4](muerte.md#14-la-explosión-y-el-cepo-obs)).

**Animaciones:** `PONEBOMBA` (`ARTIFIC.ANM`), de una vez, 4 fotogramas en 14 ticks, la de soltar y recoger la bomba y el cepo. `ARTEFACT.ANM`: `DEJABOMBA` encadena enseguida a `ARTEFACTO` (un fotograma). `EXPLOS1.ANM`: `EXPLOSION1`, de una vez, 14 fotogramas en 20 ticks. `BOQUETET.ANM`: `GRANDE`, `PEQUE` y `NADA`, de un fotograma.

**En `MAPA0001`:** el zapador lleva `BOMBA1` y `BOMBA2` (`BOMBARET`, `.Retardo 200`, `.ACTIVABLE NO`): dos bombas de tiempo que explotan 200 ticks (10 s) después de terminar de soltarlas.

### 1.14 El cepo (obs.)

La acción, `ClassAUManejaCepo` (vtable `0x6dd78c`, `AuManejacepo .TOKENCEPO` del MIS), y el objeto, `ClassAcCepo` (vtable `0x6ec5ec`, macro `CEPO`). Estado `+0x28`, contador `+0x2c`, `.TOKENCEPO` `+0x30`, ángulo `+0x50`, cepo en curso `+0x54`.

- **Empezar** (método 12, `FUN_0042ff50`): con `SUELTA`, estado 2. Nada más.
- **Mensajes** (método 4, `FUN_004306e0`): `MSG_SOY_UN_CEPO` → dice `NM` y recoge el cepo que le pasan (`FUN_00430200`).
- **Recoger** (`FUN_00430200`): si no tiene uno en curso y está al alcance de la mano, se gira hacia él, pide `PONEBOMBA` hacia atrás (prioridad 10), contador 0, estado 3. Si no, estado 0.
- **Dónde cae** (`FUN_004303b0`): como la bomba (16 direcciones, sin obstáculos ni personajes, oculto, `BORRAFISICA`); el ángulo va a `+0x50`.

**Tick** (método 3, `FUN_00430830`):

- 2: busca en su contenedor un objeto cuyo nombre empiece por `.TOKENCEPO` (`FUN_00557c40`). Si lo hay y cabe, dice `NM`, estado 5, contador 4. Si no, se cancela, sin decir nada.
- 5: cuando mira a menos de 5° de `+0x50`, o cuando el contador llega a 0 (4 ticks como mucho), `PONEBOMBA` hacia delante (prioridad 6), contador 0, estado 6.
- 6: cuenta hasta lo que dura la animación; muestra el cepo y termina.
- 3: lo mete en el contenedor; estado 4.
- 4: cuenta hasta lo que dura la animación y termina.

**Cancelar:** el método 10 (`FUN_0042ffb0`) acepta salvo en el estado 5; el 11 da la acción por terminada en el 0; el 13 (`FUN_0042ff80`) suelta la animación, `+0x54` = 0 y estado 0.

**Verbo vivo** (método 17, `FUN_004305e0`): `CEPO` se ve si hay en el contenedor un objeto de `.TOKENCEPO`.

**El objeto** (`ClassAcCepo`; mensajes `FUN_004f35d0`, lector `FUN_004f3390`; sin tick propio):

- `MSG_ACTUASOBRE` (la mano, con el bit `0x40`): contesta `MSG_SOY_UN_CEPO` a quien lo toca, siempre.
- `MSGA_SALIDADECONTENEDOR`: estado 3 (**armado**), `+0x74` = 0, `+0x30` = 1. `MSGA_ENTRADAENCONTENEDOR`: quita el bit 1 de `bicho+0x228`.
- `MSGA_COLISION_DINAMICA` (el contacto de la física, [obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado); el cepo está en su lista: `CEPO.MAC` da `.LISTAS [ EJEC CHOC SELE ]`), armado: si quien choca no es de tipo 2 (su método 2, en `+8` de la vtable: 2 en `ClassBichoAliado`, los comandos, y 1 en `ClassBicho`) y tiene bando (`FUN_0040893b`, el mismo `FUN_00559320` de [vision.md](vision.md): `bicho+0x108`, o `+0x10c` si es 0; 0 es neutral), le manda `MSGA_IMPACTO` de tipo `0xe` y potencia 1 (`FUN_00587990`: **muerte instantánea**, [muerte.md §1.2](muerte.md#12-classacmuerte-obs)), `+0x74` = 1, estado 4 (**saltado**) y suena `SWCH` (`SWITCH.WAV`, «clak interruptor») en su sitio a 0,75 (`FUN_005d8520`).
- Animación (`CEPO.ANM`): solo `PILLAR`, de una vez, 3 fotogramas en 4 ticks (`ZEPO0002` → `ZEPO0000`). **Inf.:** `+0x74` es su velocidad; armado se queda abierto en el primer fotograma y al saltar se cierra.
- Un cepo saltado se puede recoger, y al soltarlo vuelve a estar armado.

**En `MAPA0001`:** el zapador lleva `CEPO1` (con `.XYZ [208 2220 0]` aunque va en el contenedor; la posición no se usa, **inf.**).

### 1.15 El cuchillo (obs.)

`IT_CUCHILLO` ejecuta `auAcuchillar`, `ClassAUAcuchillar` (vtable `0x6dc40c`, hija de `ClassAcUsuarioGoto`, la base de las acciones de usuario que andan). Lo tienen el boina verde y el marine. Campos: estado `+0x160`, correr `+0x164` (doble toque), `+0x168` (sin uso visto), apuñalado ya `+0x16c`, objetivo `+0x174`; contador `+0x18`.

| Método | Función | Qué hace |
| --- | --- | --- |
| 1 (leer MIS) | `FUN_0041ed00` | nada: `auAcuchillar` solo trae `.CARISMA` |
| 3 (tick) | `FUN_0041f570` | abajo |
| 4 (mensajes) | `FUN_0041f180` | abajo |
| 10 (¿se puede cancelar?) | `FUN_0041eda0` | siempre 1 |
| 12 (empezar) | `FUN_0041ed50` | objetivo, correr, `+0x168` y `+0x16c` a 0; estado 1 |
| 13 (parar) | `FUN_0041f080` | manda `MSGA_ARMA_ENFUNDADA`, objetivo 0, estado 0, suelta la animación (`FUN_0055f9a0(2)`) y para el motor (método 26, `+0x68`) |
| 24 / 25 | `FUN_0041e7d0` / `FUN_0041eab0` | "ir a un punto" / "ir a un elemento" de la base |

**Mensajes** (`FUN_0041f180`):

- `MSGA_ACTUASOBREELEMENTO` (o `…DBLCLK`) con un elemento, **si no está en el estado 5**: manda `MSGA_ARMA_DESENFUNDADA` (a su propio motor, `bicho+4`), correr = doble toque, **va hacia el elemento** (método 25 con `(elemento, correr, 1, 0)`), objetivo = elemento, apuñalado = 0, **estado 3**.
- `MSGA_ACTUASOBREPUNTO` (o `…DBLCLK`), si no está en el 5: objetivo 0, estado 2, va al punto (método 24). En el estado 2 no hace nada más que andar.
- En el estado 5 (apuñalando) ignora toques nuevos.

**Ir hacia un elemento** (método 25, `FUN_0041eab0`), común a todas las acciones de usuario:

- Sin correr, dice `MV` (`FUN_0055f9a0(1)`, [voces.md](voces.md)). Corriendo, nada.
- Guarda el elemento (`+0x9c`), el destino es **su posición de ese momento** (`+0x30..+0x38`) y su sector (`+0xa0`); pide ruta (`FUN_0048d910`). Pose de la marcha: `ANDAR`, `CORRE` o, tumbado (`bicho+0x228 & 0x10000`), `ARRASTRARSE` (y entonces no corre).
- **Cada tick** (en la base, `FUN_0041e4e0` → `FUN_0041e240`): el destino pasa a ser **la posición actual del elemento**; si el elemento ha cambiado de sector (su sector frente a `+0xa0`), pide ruta nueva hasta él, **a ese sector suyo** (`FUN_0048d910` lo recibe como argumento: no se busca el sector del punto) (`FUN_00404c46`); si el comando ya está en el mismo sector que el elemento, va directo (`+0x40` = 0). **Lo persigue.**
- Si la marcha acaba sin llegar (bits de `+0x2c` en `FUN_0041e4e0`): con el bit `0x20` dice `NM`; con el bit 2, `IM` ([voces.md](voces.md)).

**Tick** (`FUN_0041f570`), con la base (`FUN_0041e4e0`) al final, que es la que anda:

- **3, yendo a por él:** si hay objetivo, **lo tiene al alcance de la mano** (`FUN_0055aca0`: los volúmenes a 2 o menos, el mismo de la mano) y **no está muriendo ni muerto** (`objetivo+0x228 & 0x1000` = 0): gira **de golpe** hacia él (`FUN_00616ef0` con el ángulo de `FUN_0041efc0`, un `atan2` en grados), para el motor (método 26), pide `SACACUCHILLO` hacia delante (velocidad 1), prioridad 6, de una vez (`FUN_0055fde0`), contador 0, **estado 5**. Si el objetivo ya está muriendo o muerto, termina (`FUN_0041ed10`). Si aún no está al alcance, sigue andando.
- **5, apuñalando:** `c` = contador; contador + 1. Mientras `c` < lo que dura la animación (`bicho+0x3d0`): si el contador **llega a 6** y hay objetivo, **apuñala** (`FUN_0041edc0`) y marca apuñalado. Cuando `c` llega a la duración: si no había apuñalado, apuñala ahora; y termina.
- **Terminar** (`FUN_0041ed10`): objetivo, correr, `+0x168` y apuñalado a 0, **estado 1** y `FUN_00403ea4` sobre el motor (**inf.**: vuelve al reposo). El verbo queda como estaba antes del toque.

**Apuñalar** (`FUN_0041edc0`): `FUN_00587990(comando, objetivo, 7, 0x78)` y objetivo = 0: **`MSGA_IMPACTO` de tipo 7 y potencia 120** ([muerte.md](muerte.md)). Un soldado tiene 100: muere de una cuchillada, y suena `CUCH` en su sitio.

**Animación:** `SACACUCHILLO` (`COMANDO.ANM`, `LANCHIST.ANM`), de una vez, 4 fotogramas en 13 ticks: **el golpe en el tick 6**, 14 ticks en total.

### 1.16 Los cuerpos (obs.)

Un muerto queda como cuerpo con la máscara de uso `0x20` ([muerte.md §1.2](muerte.md#12-classacmuerte-obs)). **Quién lo carga:** quien tenga `AuGarfio` en el MIS; en `MAPA0000` y `MAPA0001`, solo el boina verde (`COMANDO`), con la máscara de uso `0x20` ([objetos.md §1.4](objetos.md#14-las-máscaras-de-cada-acción-obs)).

**Llegar:** con la mano (`ClassAUCoger`, `FUN_004253e0`): anda hasta el cuerpo (`+0x17c`) y, al llegar, si el comando tiene el bit `0x20` de `comando+0x304`, se manda `MSG_SOY_UN_MUERTO` con el cuerpo, que `FUN_00560bf0` convierte en `AuGarfio` ([objetos.md §1.1 y §1.2](objetos.md#11-la-mano-decide-por-el-tipo-del-objeto-obs)).

`ClassAUGarfio` (vtable `0x6dd0ac`, hija de `ClassAcUsuarioGoto`; estado `+0x160`, cuerpo `+0x170`, llevándolo `+0x174`, ángulo del cuerpo `+0x1a8`):

- **Empezar** (método 12, `FUN_00429920`): estado 1, cuerpo 0.
- **`MSG_SOY_UN_MUERTO`** (método 4, `FUN_00429e40`), si no está en el 3: cuerpo = el del mensaje, **estado 2**.
- **Tick** (método 3, `FUN_0042a290`), con la base al final:
  - **2:** si el cuerpo está al alcance de la mano (`FUN_0055aca0`) y **nadie lo lleva** (`cuerpo+0x134` = 0): pide `LLEVARMUERTO` (velocidad 0, prioridad 2, en bucle), **mete el cuerpo en su contenedor** (`FUN_00559d60`: deja de dibujarse), manda `MSGA_ARMA_DESENFUNDADA` y **le pone encima un sprite** (`FUN_005ed070` y compañía, el "bicho añadido" del comando): el ANM que da la tabla de `0x750898` para su gráfico, secuencia `ANDAR`, desplazamiento (0, 0, 0), visible. Llevándolo = 1, **estado 3**. Si alguien lo lleva, se cancela (método 13).
  - **3, llevándolo:** cada tick el sprite del cuerpo toma el ángulo del comando (`FUN_00616ee0` → `+0x1a8`) y se actualiza.
- **Tabla de `0x750898`** (registros de `0x40`: gráfico del comando, gráfico del cuerpo a cuestas): `ESPIA` → `MUERTO`, `ESPIAA` → `MUERTO`, `ESPIADES` → `MUERT-ED`, **`COMANDO` → `MUERTO-C`**, `COMADES` → `MUERT-CD`. Un espía disfrazado (`+0x168`) busca `ESPIADES`.
- **Toques mientras lo lleva** (método 4): en un punto, anda hasta él (método 24); en un elemento, va hacia él (método 23); **el correr solo se pide si no está en el 3: con el cuerpo no se corre**. Un `MSGA_IMPACTO` mientras lo lleva lo cancela (método 13).
- **Soltar = parar** (método 13, `FUN_0042a950`): si lo lleva (3), intenta soltarlo (`FUN_0042a490`); **si no cabe, no hace nada más** (sigue en el 3, con el cuerpo). Si cabe, o si aún no lo había cogido: `FUN_005ed720(0)` (quita el sprite), suelta la animación, para el motor, cuerpo 0, estado 0, y dice `NM` (`FUN_0055f9a0(2)`).
- **Dónde cae** (`FUN_0042a490`): para k = 0…7, el ángulo `k · 45°` (**ángulos absolutos**, no respecto a donde mira) con `FUN_00559ed0(cuerpo, ángulo, 0)` (el mismo que el señuelo y el barril: delante del comando, a radio + radio + 1; con 0, sin contar obstáculos ni personajes). En el primero que cabe: el motor del cuerpo recibe `MSGO_MOTOR_BORRAFISICA`, deja de llevarlo y manda `MSGA_ARMA_ENFUNDADA`.
- Método 10 (`FUN_00429940`): siempre 1. Método 9 (`FUN_0042aa00`): guardar y cargar partida.

**Animaciones** (`COMANDO.ANM`): `LLEVARMUERTO`, en bucle **por distancia** (8 fotogramas, `a` = 33, como `ANDAR` y `LLEVABARRIL`). `MUERTO-C.ANM`: `ANDAR`, 1 fotograma (por dirección), `b` = 2.

### 1.17 La pistola y la metralleta (obs.)

`ClassAUDisparar` (vtable `0x6dcebc`), la acción de todas las armas: [disparo.md §1](disparo.md#1-lo-observado-en-el-original). Lo que toca a los verbos:

- tocar `PISTOLA` empieza la acción en el acto: desenfunda (`DESENFUNDAPISTOLA`), dice `NM` y se queda con el arma fuera (estado 1). No termina sola;
- `PISTOLA` tiene `+0x38` ≠ 0: mientras corre, **la pila sigue enseñando los demás verbos** (no es exclusiva, como el camuflaje). Tocar otro la cancela; tocarla otra vez, también: la guarda y dice `NM`;
- con el arma fuera, **cada toque en el mapa es un disparo**: sobre un elemento (`MSGA_ACTUASOBREELEMENTO`) o al suelo (`MSGA_ACTUASOBREPUNTO`). La acción no tiene "ir a";
- el tiro: daño 40 (tipo 0), alcance 300, la línea por el SEC y los troncos; fuera de alcance o sin línea, dice `IM` y no dispara. La pistola no gasta munición.
- `METRALLETA` es la misma acción con el arma 3: también `+0x38` ≠ 0; desenfunda `DESENFUNDAMETRALLETA`, alcance 400, y cada tiro es una ráfaga de cinco balas que hieren con su polvo ([disparo.md §1.10](disparo.md#110-la-metralleta-del-comando-metralleta)). Durante la ráfaga (estado 5) los toques no le llegan.
- **El modo de la petición de animación** (`bicho+0x3a8`, el tercer argumento de `FUN_0055fde0`, obs. por sus llamadas): 2, las continuas (`ANDAR`, `BUCEAR`, `LLEVABARRIL`, `COGEBARRIL`, `LLEVARMUERTO` y la de quedarse quieto); 6, las de una vez hacia delante (`CAMUFLARSE`, `PONEBOMBA`, `SACACUCHILLO`, `ESCALAR_EMPIEZA`, `DISPARAMETRALLETA`); `0xa`, las de una vez hacia atrás. El 4 solo lo pone la ráfaga, en cada bala (**inf.**: sigue la de disparar sin volver a empezar).

## 2. Lo que hace el port

### Datos

- `resolveInterface` lee `.SUBINTERFACES` (`.ITEMS` con `.DISPONIBLE`, `.ACCION` y `.CURSOR`; `.ELEMUSABLES`) e `.INFOCARAS`. `pnpm convert:mission` lo deja en `interface.json`.
- `commandoLoadout` lee de cada comando sus acciones con su `CARISMA`, las armas de `auDisparar .ARMAS`, su munición (`MUN*`, `GRANADAS`, `FLECHAS`; `PETARDOS` no se sabe de qué arma es), los objetos que manejan sus `auManeja*` (`.OBJETOS`, `.TOKENCEPO`), las bombas de `auManejaBomba` con `.ACTIVABLE SI` (`activable`), el `.TOKENCEPO` de `AuManejacepo` (`trap`), los `USOS` de `auInsignia` y lo que lleva en `.ELEMENTOS`.

### Catálogo (nuestro)

Fijo, en `VERBS` ([src/sim/verbs.ts](../../src/sim/verbs.ts)), con un rango que decide el orden en la pila (de abajo arriba). A igual rango, el orden del catálogo. Cada verbo dice su **uso** (`immediate`: actúa al tocarlo; `target`: se arma y el siguiente toque en el mapa es el objetivo; `drop`: se arma y lo deja a los pies; `held`: se empieza al tocarlo y, mientras corre, cada toque en el mapa es su objetivo; tocarlo otra vez lo deshace), su **recurso** (munición de un arma, dosis, objetos de una macro, usos o nada) y, en los pares, su **grupo de hueco** (`posture`, `decoy`).

| Rango | Verbos |
| --- | --- |
| 0 | `BARCA` (**nuestro**, id −1, inmediato): bajar de la balsa; `CAMION` (**nuestro**, id −2, inmediato): bajar del camión; `CASA` (**nuestro**, id −3, inmediato): salir de la casa ([casas.md](casas.md)); `NIDO` (**nuestro**, id −4, inmediato): dejar la ametralladora ([nido.md](nido.md)). Solo en la pila de un comando subido a ese vehículo, sentado en ese nido o metido en esa casa |
| 1 | `AGACHARSE` / `LEVANTARSE` (inmediato, grupo postura) |
| 2 | `PISTOLA` (mantenido, infinita) |
| 3 | `MANO` |
| 4 | `CUCHILLO`, `JERINGUILLALETAL` |
| 5 | `MIRILLA` (mantenido, munición), `ARPON` (infinito), `METRALLETA` (mantenido, munición / 5), `GRANADA` |
| 6 | `SEGNUELO` (inmediato, como en el original), `BALSA` (inmediato), `BOMBATIEMPO` (inmediato, como en el original), `CARTUCHO` (suelta), `BOTIQUIN` (dosis), `UNIFORME` (inmediato) |
| 7 | `ACTSENUELOOFF` / `ON` (inmediatos, grupo señuelo), `ACTIVADOR`, `CEPO` (inmediato, como en el original), `CAMUFLARSE`, `TRAJEBUZO`, `PIOLET` (inmediatos), `INSIGNIA` (usos), `ALICATE` |

Como la postura, la pistola y la mano las tienen todos, las tres de abajo no se mueven al cambiar de comando. Los `IT_…` que no están en el catálogo (`LLAVE`, `LANZALLAMAS`, `BALLESTA`, `FUSIL`; ningún MIS los pone en `.ITEMS`) se ignoran.

### Estado de cada comando

`createKit` lo inicializa como el original: los verbos de sus `.ITEMS` con su `.DISPONIBLE`, más la postura (agacharse sí, levantarse no); la munición de `+0x74`, sobrescrita por las claves `MUN*`; 6 dosis de botiquín. Los contadores: `verbCount` (munición / gasto, dosis, objetos que lleva de la macro del verbo, usos; `null` si no hay número). `spend`, `spendRounds`, `refill`, `pickWeapon` y `applyDose` son las reglas de gasto y recarga de §1.3 y §1.4; `refill` y `pickWeapon` no las llama nadie todavía.

### La pila

`verbStack(kits)` (el último kit es el del último seleccionado):

- **uno solo:** sus verbos visibles (disponibles y, si tienen contador, por encima de 0), por rango; de cada par, el primero disponible. Un verbo agotado desaparece y vuelve al recargarlo;
- **varios:** la postura del último y, de `PISTOLA` y `MANO` (lo que permite el `SUBINTERFACEMULTIPLE` del original), los que tienen visibles todos. Un cuchillo o un botiquín mandarían a todos contra el mismo objetivo;
- **en un vehículo o en una casa** (`Kit.aboard`, que pone el mundo al subir o al entrar; en una casa no deja ningún otro verbo): su verbo para bajar o salir (`BARCA`, `CAMION`, `NIDO` o `CASA`) abajo del todo y, de los demás, solo los que el vehículo deja (`BPERMITIDOENVEHICULOS`: el traje de buzo si es la balsa, la mira si tiene `FTCANSHOOT`). Con varios seleccionados, el verbo de bajar sale solo si todos van en el mismo vehículo; la postura, la pistola y la mano no salen.

### Árbitro y acciones

- `MotorArbiter` ([src/sim/arbiter.ts](../../src/sim/arbiter.ts)): una acción de prioridad mayor o igual se queda con el motor y la que lo tenía espera; una menor espera. Al soltarlo, lo toma la mayor de las que esperan. **Supuesto:** que la acción desplazada espere en cola (en el original vuelve a pedirlo).
- Cada comando lleva un árbitro. Andar es su `auGoto` y cada verbo pide el motor con el `CARISMA` de su acción en el MIS (200 si no la trae). Una orden que no consigue el motor se descarta (**supuesto**); hoy no pasa, porque no hay acciones de más de 200.
- La orden es `{ type: 'verb', unit, verb, target? }`, encolada como las demás (determinista). Cada verbo es una `VerbAction` con su fase (`approach`, `draw`, `aim`, `act`, `end`, como el `+0x28` de `ClassAUDisparar`) y su resultado (`done`, `NM`, `IM`; las voces `NM` / `IM` ya están en [voces.md](voces.md)). En esta fase:
  - **postura:** la transición `AGACHARSE` de siempre; al acabar, el hueco cambia (`AGACHARSE` ↔ `LEVANTARSE`);
  - **camuflarse** y **traje de buzo:** §2.1;
  - **el señuelo** (soltarlo, encenderlo y apagarlo) y **la mano sobre un señuelo:** §2.2;
  - **la balsa:** §2.3; **la mano sobre un barril:** §2.4;
  - **la bomba de tiempo** (soltarla) y **la mano sobre una bomba:** §2.5; **el cepo** (soltarlo) y **la mano sobre un cepo:** §2.6;
  - **el cuchillo:** §2.7; **la mano sobre un cuerpo:** §2.8;
  - **la pistola:** §2.9;
  - **los demás** (y la mano sobre cualquier otra cosa): un *stub* que termina en el mismo tick sin efecto. El panel de depuración lo enseña como «pendiente». Un *stub* no para una marcha: el `auGoto` recupera el motor.
- Otro verbo mientras corre uno lo cancela antes (`FUN_005de2b0`, estado 5). Tocar otra vez el que corre lo deshace; uno con objetivo se vuelve a apuntar.

### 2.1 Camuflarse y bucear

- **La interfaz (§1.9):** `Kit.running` es el verbo en marcha (`+0xdbc`): se pone al arrancar la acción y se borra en el tick en que termina. Cada verbo lleva `exclusive` (`+0x38` = 0) y `live` (`+0x44`); `VerbSlot.allowed` es la respuesta del método 17 de su acción, que el mundo pregunta en cada tick (solo el traje de buzo; los demás vivos no están modelados y quedan permitidos). `verbShown` es la regla de `FUN_005def30` y la usan la pila y `startVerb`: un verbo que no se ve no se ejecuta.
- La fase `hold` de una `VerbAction` es un efecto que dura hasta que algo lo cancela (camuflado, buceando); la acción guarda el motor. `state` y `ticks` son el estado propio de la acción y su contador (`+0x28` y `+0x34` de `ClassAUCamuflarse`). El panel enseña `hold` como «activo hasta otra orden».
- **Camuflarse:** los estados 1, 7, 4 y 5 del original, en el mismo orden y con los mismos ticks: la animación `CAMUFLARSE` empieza en el tick siguiente a la orden y el comando queda camuflado (`Unit.camouflaged`) 61 ticks después, en el último fotograma. Visto (`Unit.seen`) no puede o lo deja; hoy nadie le ve, porque no hay detección. Si estaba andando, para. Desde que empieza, la pila es solo `CAMUFLARSE`, los toques en el mapa no hacen nada y tocar el verbo lo deshace. Camuflado se dibuja con `alpha` 0,5 (`seeThrough`, la mezcla al 50 % del original).
- **Traje de buzo:** la condición de `FUN_004226f0` (`canDive`) con los sectores que pisa el cuerpo (`steppedSectors`, la lista del motor, §1.8). El simulador rechaza además bucear con el cuerpo en tierra (`overlapsType`) aunque sea un muro; **nuestro:** ahí el verbo no se ve (en el original se ve y no hace nada). **Nuestro:** al salir no se pregunta por el agua profunda, porque solo queda la que para el cuerpo es pared: la no transitable (en la 0001, los sectores 141 y 155), la de detrás de una franja de tierra o la de pasada una esquina. Ahí el original enseña el verbo y no deja salir; el port deja (0,1 % de los puntos de salida de la 0000 y 0,8 % de la 0001). El verbo solo se ve donde se cumple: no en tierra ni, buceando, en agua profunda (ahí la pila queda vacía y no se puede salir). Buceando (`Unit.diving`) anda por el grafo del buceador (`World.meshOf`), sin la mitad del agua, con la animación `BUCEAR` (`Unit.pose`, la petición de animación del bicho, que manda sobre las de andar y estar quieto) y el sonido `BUCE` (`Unit.sound`). La pila es solo el traje; un toque en el mapa lo lleva buceando, sin el `auGoto`. Medido llevando al marine buceando a la mitad de cada orilla por la que se puede subir: el verbo sale en las 44 de MAPA0000 y en las 22 de MAPA0001 (`missionDive.spec.ts`); antes de leer la lista del motor, en ninguna. Con un punto cada 8 a lo largo de toda la costa, a 8 de ella (también al pie de los muros), de 11 a 1241 de 1257 y de 18 a 473 de 489; en los que faltan, el cuerpo toca el agua profunda.
- **Subir a la balsa buceando:** buceando, `World.canUse` dice que sí a la balsa (`canDiveTo`: el bit `DIVE_OUT_USE` de su máscara de uso y, **nuestro**, que pueda subir ya, `canBoard`), así que su toque es la orden `use` y deja la mano de la palanca (`C_USAR1`/`C_USAR2`) en lugar de la marca de destino, como fuera del agua. `startDiveTo` guarda la balsa en la acción del buceo (`VerbAction.object`, el `+0x19c`), dice `MV` y va buceando a donde está; un toque en el mapa la olvida. En cada tick (`diveContact`), cuando su cilindro toca el de la balsa (el del `SimBalsa`, radio 30; **nuestro**: el contacto de la física con la balsa no está modelado), sale del agua (`NM`) y sube a su plaza desde allí (`board`). **Nuestro:** si para entonces la balsa ya no admite a nadie (llena o pinchada), sigue buceando donde está en lugar de salir del agua, también en agua profunda, sin poder ir a ninguna parte. `World.usingElement` dice a qué va, para la marca.
- **Voces:** la simulación apunta las frases (`MV` al empezar a andar, también buceando, salvo corriendo; `NM`, `IM`; `World.takeSaid`) y el motor las dice con las reglas de [voces.md](voces.md). Un toque que la acción en marcha ignora no dice nada.
- Que el comando camuflado o buceando salga de la lista del mundo es `Unit.unlisted`: los soldados no lo ven (`World.sightTargets`). Buceando, sale al empezar y en cada tick (`stepDive`) si nadie lo vio en el anterior (`Unit.seen`), y vuelve al salir del agua.

### 2.2 El señuelo

- **Objetos del mundo** ([src/sim/objects.ts](../../src/sim/objects.ts)): `World.objects`, con quién los lleva (`holder`, el contenedor), si se ven (`shown`, `bicho+0x120`), si están encendidos (`on`), su orden de soltado (`dropped`) y su sonido. Llevado, va con su comando y no se dibuja. El motor los saca de los `.ELEMENTOS` de los comandos hechos con la macro `SEGNUELO` (`missionObjects`); en MAPA0000, `SEGNUELOUNO`, del boina verde.
- **`AuManejaSegnuelo`** (`Unit.decoys`: sus señuelos, `+0x44` y `+0x34`): los tres verbos la empiezan con su subcomando (`SEGNUELO` → `SUELTA`, `ACTSENUELOOFF` → `ACTIVA`, `ACTSENUELOON` → `DESACTIVA`) y siguen los estados 2, 3, 4 y 5 de §1.10 en el mismo orden y con los mismos ticks: soltado de frente, el señuelo aparece en el tick siguiente a la orden; en otra dirección, cuando el comando ya mira hacia él (gira 45° por tick). Soltar y recoger paran la marcha; el interruptor no. Mientras suelta, la pila es solo `SEGNUELO` y los toques en el mapa no hacen nada.
- **Dónde cae:** las 16 direcciones de `FUN_00431430`. Cabe si el sector es transitable, está a menos de 20 de altura y el cilindro no toca paredes (**supuesto**: la comprobación de la física del original no se ha leído entera). Los obstáculos CHOQ y los personajes no cuentan: el señuelo llama a `FUN_00559ed0` con su último argumento a 0 (§1.11).
- **Encendido**, suena `DCOY` (`SEGNUELO.WAV`) en bucle en su sitio, con el volumen según la distancia, como el del buzo. Además hace el ruido que dura `DCOY` que oyen los soldados ([ruidos-eventos.md §2.1](ruidos-eventos.md#21-los-ruidos-noisets)). Al soltarlo sale apagado, aunque se recogiera encendido.
- **La mano sobre un señuelo:** con la mano armada, el toque elige el objeto que haya debajo (por el rectángulo de su sprite, [navegacion.md](navegacion.md#qué-hay-bajo-el-toque-observado)). El comando dice `MV` y anda hacia él (**inf.**: el "ir a" de `auCoger` va al sitio del objeto) hasta tenerlo al alcance, se gira (±5° o 4 ticks) y, si es su señuelo, su `AuManejaSegnuelo` lo recoge y dice `NM`; otro comando se queda a su lado. Si la marcha termina sin llegar, la mano lo deja (**nuestro**). Un toque en el mapa mientras anda la cancela y lo manda andar (**nuestro**: no se ha leído qué hace su método 4 con el toque).
- Se dibuja con la misma vista que los personajes (`LiveUnitView`) y se ordena con ellos por su volumen de 10 × 5.

### 2.3 La balsa

- **Objetos con tipo** ([src/sim/objects.ts](../../src/sim/objects.ts)): `ObjectKind` sale de la acción de su macro (`acSegnuelo` → `decoy`, `acZodiac` → `raft`). Cada uno lleva su animación (`sequence`, `frame`, hacia delante o atrás) y el estado de su acción; los mensajes son funciones (`leaveContainer`, `enterContainer`, `askToPickUp`) y su tick es `stepObject`, después de los personajes. La balsa sigue los estados 3, 4, 5, 6 y 7 de `ClassAcZodiac` con sus ticks. Una balsa en el mapa empieza a flote y una llevada, plegada (**supuesto**).
- **`ClassAUManejaItem`** (`Unit.items`, de `KitInput.item`, que lee `commandoLoadout` de cualquier acción con `.OTOK` e `.ITTOK`): el verbo de su `.ITTOK` (`BALSA`) la arranca y sigue los estados 6, 7, 3, 4 y 5 de §1.11 con los mismos ticks, incluido el doble sumando de la orientación del estado 6. No se puede cancelar: ni tocar el verbo ni un toque en el mapa la paran. `BALSA` es inmediato (**nuestro**, como el señuelo: la acción no usa un punto).
- **Dónde cabe:** el sitio de delante (`placeAhead`, común con el señuelo), sobre **agua bajo su centro**, a menos de 20 de altura y sin tocar obstáculos CHOQ ni personajes. **No** se le exige que su círculo no pise la orilla: en MAPA0000 la balsa está a 41 del sitio de la orilla desde el que el marine la lanza (**inf.**: el original pregunta a la física de su `MotorBalsa .SOBREAGUA`, que no se ha leído). En tierra no cabe: dice `IM`.
- **La mano reparte por tipo** (`handOver`, como `FUN_00424ea0`): el señuelo, a `AuManejaSegnuelo`; la balsa, a `ClassAUManejaItem` si su `.OTOK` la nombra. Otro comando se queda a su lado. La acción nueva pasa a ser la del comando, fuera de la interfaz.
- **Animaciones:** el marine reproduce `LANZABARCA` hacia delante al soltarla y hacia atrás al recogerla (`requestPose` con velocidad −1); la balsa, `INFLAR` hacia delante al salir del contenedor y hacia atrás al plegarse, y `ANDAR` a flote.
- **En el motor:** `missionObjects` toma los objetos que lleva un comando y los que están en el mapa; estos salen del mapa cocido y se dibujan en vivo (`LiveUnitView`), como los personajes. En MAPA0000, la balsa `BALSA` en (968, 1339).
- El bit `0x1000000` de `bicho+0x228` (balsa llevada) no se modela. Subir a ella, remar y bajar con el verbo `BARCA` están en [vehiculos.md](vehiculos.md#la-balsa-subir-remar-y-bajar); con alguien dentro no se pliega.

### 2.4 El barril

- **Máscaras** ([src/sim/objects.ts](../../src/sim/objects.ts)): `ACTION_MASKS` es la tabla de [objetos.md §1.4](objetos.md#14-las-máscaras-de-cada-acción-obs). Cada `WorldObject` lleva `masks` (`pick`, `use`) de sus acciones; cada comando, `Unit.masks`, de las de su kit (`commandoMasks`, con el `0x40` de `acSerEspia`). `objectKind` da `barrel` para `AcBarrilExpl`, y `missionObjects` pasa las acciones de la entidad: los barriles del mapa salen del mapa cocido y se dibujan en vivo con `BARRIL.ANM`.
- **La mano reparte con las máscaras** (`handOver`): dice `NM` al llegar, siempre, y mira `objeto.pick & comando.pick`: `0x80`, el barril (`actOn` = `MSG_ACTUASOBRE` → `AuCogeBarril`); `4`, el señuelo; `2`, la balsa. Con otra cosa no hace nada.
- **El toque sin verbo: destino o acción, según quién toca.** En el motor ([src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts)), en este orden: un comando se selecciona; un soldado que ve enseña su cono; un objeto del mapa que el **único** comando seleccionado puede usar (`World.canUse`: `objeto.use & comando.use`, sin verbo en marcha) es la orden `{ type: 'use', unit, object }`; si no, un punto. El mundo hace lo de `auUsar` (`Unit.use`, con `stepReach`, común con la mano): toma el motor con el `CARISMA` de `AUUSAR`, cancela el verbo en marcha y suelta el barril que lleve, dice `MV`, anda hasta el objeto, se gira y se lo da. **Nuestro:** de los bits de uso solo se atiende `0x80`; casas, vehículos y el resto siguen siendo un punto hasta que se modelen. El barril se toca por todo su dibujo (`BARREL_PICK_HEIGHT`, 24 píxeles), no por el del señuelo.
- **`AuCogeBarril`** (`Unit.barrel`, solo con `AUCOGEBARRIL` en el kit): fuera de la pila, la interfaz queda libre. Estados 2, 3 y 4 con los ticks del original; al final, `LLEVABARRIL` (`requestPose`), el barril al contenedor y `RABC`.
  - Un toque en el mapa mientras lo lleva: anda llevándolo, con `MV`; el doble toque también anda.
  - Cualquier verbo, la mano o un toque sobre otro barril lo sueltan antes (`takeOver` → `putDownBarrel`).
  - **Si no cabe:** dice `IM`, lo sigue llevando y **la orden nueva se descarta** (**nuestro**, decidido en la revisión: en el original la acción nueva empieza igual y el barril se queda en el contenedor sin nadie que lo lleve).
  - No se modela soltarlo junto a un elemento tocado (`+0x174`), ni `bicho+0x36c`, ni los cursores, ni la explosión.
- **Dónde cae** (`placeBarrel`): las 32 + 32 direcciones con `fitsAt`, primero con obstáculos y personajes y luego sin ellos, con el suelo de un peatón y a menos de 20 de altura, como el señuelo. Visible al instante; el comando gira de golpe.
- **La animación de una acción por distancia:** `Unit.pose` avanza con lo andado si su secuencia tiene `a` (como `FUN_00582d50` con todas); si no, por tiempo. Afecta a `LLEVABARRIL`.
- **Sonidos de una vez:** `World.takeSounds()` da `{ effect, volume }` y el motor los toca sin posición (`Speech.effect`, `WebVoicePlayer.once`). `EFFECTS` añade `RABC` (`ESFUERZO`) y `RABS` (`BARRIL`).
- **En el mapa:** en MAPA0000 y MAPA0001 los barriles están al otro lado del agua del boina verde: hasta que cruce, tocarlos no lo mueve (no hay camino), como un punto inalcanzable.
- **Explota** con un tiro, con la bomba o con otra explosión, en su tick siguiente, y deja un boquete ([explosiones.md](explosiones.md#15-el-barril-acbarrilexpl-obs)). Llevado a cuestas no explota: va en un contenedor.

### 2.5 La bomba de tiempo

- **Objetos** ([src/sim/objects.ts](../../src/sim/objects.ts)): `objectKind` da `bomb` para `acBomba`. Cada bomba lleva su `delay` (`.RETARDO`; 150 si falta), si deja boquete (`crater`, `.SINSOCAVON`), su estado (`BOMB`: 1 quieta, 2 contando), su contador (`ticks`), `exploded` y `removed` (fuera de las listas del mundo). Entrar o salir de un contenedor la para (contador 0, quieta, sin tic-tac): **recogerla mientras cuenta la desarma**. `handleBomb` es `MSG_MANIPULA_BOMBA`. Su tick (`stepObject`): contando en el mapa suena `TKTK` en bucle en su sitio y, al llegar al retardo, explota.
- **`AuManejaBomba`** (`Unit.bombs`: sus entradas de `.OBJETOS`, con `activable` y `carried`, el `+0x2c` del original, que no es lo mismo que estar en el contenedor; el orden de soltado es `WorldObject.dropped`): `BOMBATIEMPO` la arranca con `SUELTA` y sigue los estados 4 y 5 de §1.13; la mano, con el bit `1`, le pasa `MSG_SOY_UNA_BOMBA` y recoge la primera bomba suya que tenga al alcance, no necesariamente la tocada (estados 2 y 3). Al terminar de soltar una bomba de tiempo, `MSG_MANIPULA_BOMBA`: empieza a contar en ese mismo tick. **No se puede cancelar**: ni el verbo otra vez, ni otro verbo, ni un toque en el mapa, tampoco cuando la arrancó la mano.
- **Dónde cae** (`putAhead`, común con el cepo): las 16 direcciones del señuelo, sin obstáculos ni personajes (tampoco otros objetos: la segunda bomba puede caer encima de la primera), oculta hasta que acaba `PONEBOMBA`. El comando gira hacia ella y la marcha se para. Si no cabe en ninguna, no hace nada ni dice nada.
- **La animación del comando:** `PONEBOMBA` (14 ticks en `ARTIFIC.ANM`) hacia delante al soltar y hacia atrás al recoger (`requestPose`). Al terminar, la acción la suelta.
- **Verbo vivo** (`askActions`, el método 17): `BOMBATIEMPO` y `CARTUCHO` se ven si alguna entrada está llevada; `ACTIVADOR`, si alguna tiene orden de soltado y no ha explotado. El contador (`verbCount`) baja de 2 a 1 al acabar de soltar y el verbo desaparece con la última; vuelve al recogerla. `CARTUCHO` y `ACTIVADOR` siguen siendo *stubs*.
- **La explosión:** en el tick 200 después de empezar a contar (contando ese), `stepObject` la marca `exploded`, la pasa a dibujarse con `EXPLOS1` (`EXPLOSION1`, 14 fotogramas en 20 ticks) y el mundo (`blowUp`) toca `XPLO` en su sitio, deja un boquete (`World.craters`: `GRANDE`, o `NADA` en agua o con `.SINSOCAVON`) y hace el daño en área: **mata a todo el que tenga `acMuerte` a menos de 200** (`.RADIO`) **más su radio** en horizontal (210 para un personaje) y a su altura ([explosiones.md §1.2](explosiones.md#12-la-explosión-obs)), **comandos incluidos** (el zapador, si no se aleja), si los alcanza la línea de la explosión; las otras bombas y los barriles del radio explotan en el tick siguiente, y las casas y los árboles que toca arden ([explosiones.md](explosiones.md), [muerte.md §2](muerte.md#2-lo-que-hace-el-port)). Al acabar la animación sale del mundo: no se dibuja, no se toca ni se recoge. Sin la sacudida de la cámara ni el reloj de `.RELOJ` (no leídos).
- **En el motor:** `missionObjects` pasa el `.RETARDO`, `.SINSOCAVON`, `.RADIO` y `.POTENCIA` del `acBomba`, y a las bombas les añade las secuencias de `EXPLOS1`. `tools/elements.ts` convierte `EXPLOS1` y `BOQUETET` cuando la misión tiene `acBomba`, aunque ninguna entidad los nombre; con ellos, el atlas de elementos de `MAPA0001` pasa de 2048 px de alto y se le deja llegar a 4096. La vista de la bomba (`LiveUnitView.setAnim`) cambia de ANM al explotar; los boquetes se pintan en el suelo, bajo los objetos (`GroundMarkLayer`, la misma capa que los charcos de sangre).
- **Sonidos con sitio:** `World.takeSounds()` da `PlayedSound` (`{ effect, volume, at? }`); con `at`, el motor les aplica la atenuación y el paneo de los sonidos unidos (`attachedLevel`) desde el centro de la pantalla. `EFFECTS` añade `TKTK` (`TICTAC`), `XPLO` (`EXPLOSI`) y `SWCH` (`SWITCH`).

### 2.6 El cepo

- **Objetos:** `objectKind` da `trap` para `acCepo`. Estado `TRAP` (3 armado, 4 saltado) y la animación `PILLAR` parada en su primer fotograma (abierto) mientras está armado (`playback` 0, **inf.**: el `+0x74` del original). Salir de un contenedor lo arma; uno en el mapa al empezar, armado (**supuesto**).
- **`AuManejaCepo`** (`Unit.trap`, de `KitInput.trap`, el `.TOKENCEPO`): `CEPO` la arranca con `SUELTA` y sigue los estados 2, 5 y 6 de §1.14, con el límite de 4 ticks del 5; la mano, con el bit `0x40`, pasa por `actOn` (`MSG_ACTUASOBRE` → `MSG_SOY_UN_CEPO`): el comando dice `NM` (la mano ya lo había dicho) y lo recoge por los estados 3 y 4. Se cancela salvo en el estado 5. Dónde cae, la animación del comando y la marcha, como la bomba.
- **Verbo vivo:** `CEPO` se ve mientras el contenedor tenga un objeto de `.TOKENCEPO`. Así desaparece en cuanto sale (también mientras lo suelta: la pila queda vacía, como en el original) y vuelve al recogerlo.
- **Salta** (`touchOthers`, la segunda pasada de la física, después de mover a todos, cada tick): el primer personaje de la lista de la física (`inPhysics`) que no es un comando, tiene bando y cuyo cilindro toca el del cepo (`d² < (r + r cepo)²`, con `z cepo ≤ z + alto` y `z < z cepo + alto cepo`), se mueva o no; todo como en el original ([obstaculos-choq.md](obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)). `PILLAR` hacia delante (se cierra en 4 ticks), `SWCH` en su sitio, estado saltado y `MSGA_IMPACTO` de tipo `0xe` y potencia 1 al soldado: **cae muerto** ([muerte.md](muerte.md)). Uno que aún cae lo dispara (sigue en la lista hasta ser cuerpo); un cuerpo, llevado o no, no. Saltado se puede recoger y, al soltarlo, vuelve a estar armado.
  - **Nuestro**: los vehículos, que también tienen simulador, no lo disparan (en el port no son personajes).

### 2.7 El cuchillo

- **El verbo** `CUCHILLO` (objetivo) ya no es un *stub*. Lo tienen el boina verde y el marine. El toque con él armado lleva el soldado que haya debajo (`target.unit`).
- **A quién** (`knifeTarget`): **nuestro**, solo a un soldado vivo, de pie en el suelo: no a un comando, ni a un vehículo, ni a quien vaya en uno, ni a un muerto o uno que muere. El original no filtra.
- **Sin soldado** (o con uno que no vale): **nuestro**, el toque es un punto: el comando anda hasta allí (`MV`) y el cuchillo termina. En el original se queda en el estado 2, andando con el cuchillo en la mano.
- **La acción** (`VerbAction` del `CUCHILLO`, `state` como `+0x160`, `KNIFE`):
  - **Empezar** (`startKnife`): dice `MV` (**nuestro**: el doble toque no llega a un verbo armado; nunca corre) y va a por el soldado; estado 3.
  - **3, cada tick** (`chase`, el "ir a un elemento" de §1.15): el destino es la posición actual del soldado; en su mismo sector va recto; si tiene ruta a su sector, el final de la ruta se mueve con él; **solo pide ruta nueva cuando el soldado cambia de sector**, y la pide al sector del soldado, no al del punto: sobre la arista entre dos sectores pueden ser distintos (`findPath` con `targetSector`). Si la marcha se acaba sin llegar (sin ruta o atascado): dice `NM` y termina (**inf.**, el bit `0x20` de la base). Así termina en `MAPA0000` con los soldados del otro lado del agua.
  - **Al alcance** (`inReach`, 2 entre cilindros) y el soldado sin `death`: gira de golpe, para, `SACACUCHILLO` (`requestPose`), contador 0, estado 5. Si ha muerto mientras tanto, termina sin más.
  - **5:** el contador del original: el golpe (`impact` de tipo 7 y potencia 120) en el 6.º tick y el final en el 14.º. El soldado empieza a caer el tick siguiente al golpe.
  - **Terminar** (`overKnife`): para la marcha (`FUN_00403ea4`, **inf.**), suelta la animación y el verbo acaba con `done` (o `NM`).
  - **Cancelar:** siempre, con otro verbo o con el mismo otra vez; antes del tick 6, sin golpe. Un toque en el mapa mientras va a por él lo cancela y lo manda andar (**nuestro**: en el original sigue en el estado 2, andando con el cuchillo en la mano); apuñalando (estado 5), el toque no hace nada, como en el original.
- **El soldado mientras lo persiguen** sigue con su vida: no hay detección.

### 2.8 Los cuerpos

- **El cuerpo es la misma `Unit`** (**nuestro**), con `death.phase` = `body`: no es un `WorldObject`. Al quedar cuerpo gana `masks.use |= 0x20`; un comando con `AUGARFIO` en el kit tiene `use & 0x20` (`ACTION_MASKS`).
- **La mano sobre un cuerpo:** con la mano armada, el toque lleva el cuerpo (`target.unit`); `startHand` acepta un objeto o un cuerpo en el suelo que nadie lleva (`lyingBody`). Anda hasta él (`stepReach`, común con los objetos), dice `NM` al llegar y, si el comando tiene `use & 0x20`, empieza `AuGarfio` (`handBody`); si no (el marine), nada: registrar cuerpos queda fuera.
- **El toque sin verbo sobre un cuerpo** es un punto (**nuestro**: `acMuerte` no contesta a `MSG_ACTUASOBRE`, §3).
- **`AuGarfio`** (`Unit.grapple`, solo con `AUGARFIO` en el kit; el patrón del barril, fuera de la pila, con el motor por su `.CARISMA`):
  - **2** (el tick siguiente a llegar): con el cuerpo al alcance y sin que nadie lo lleve, `LLEVARMUERTO`, el cuerpo **al contenedor** (`holder` = el comando: no se dibuja, no choca, no se toca) y estado 3. Si no (lo lleva otro, ya no está al alcance), `NM` y termina. **Nuestro:** `LLEVARMUERTO` con velocidad 1, porque en el port la velocidad de una petición también multiplica lo andado (el 0 del original la pararía; **inf.**: allí avanza por distancia igual).
  - **3, llevándolo:** el cuerpo sigue al comando (`x`, `y`, `z` y `angle`). Un toque en el mapa o sobre un elemento lo hace andar llevándolo, con `MV`, **sin correr** (también con doble toque).
  - **Soltarlo:** cualquier verbo, la mano o un toque sobre algo que se usa (`takeOver` → `putDownBody`). Las 8 direcciones **absolutas** de §1.16 (`placeBody`), con `fitsAt` sin obstáculos ni personajes, con el suelo de un peatón y a menos de 20 de altura. En la primera que cabe, el cuerpo sale del contenedor, visible, con el ángulo que tenía; dice `NM`; suelta la pose; fin.
  - **Si no cabe:** como el barril (**nuestro**): dice `IM`, lo sigue llevando y **la orden nueva se descarta**.
  - Un comando no lleva a la vez un barril y un cuerpo: coger uno pasa por `takeOver`, que suelta el otro.
  - Si el comando muere llevándolo, lo suelta sin decir nada ([muerte.md §2](muerte.md#2-lo-que-hace-el-port)).
- **En el motor:** mientras lo lleva, `LiveUnitView` pinta encima del comando `MUERTO-C.ANM` (`ANDAR`, la dirección de su ángulo, desplazamiento 0; `BODY_ON_BACK` es la tabla de `0x750898`) y el cuerpo llevado no se pinta por su cuenta. `tools/elements.ts` convierte el ANM del cuerpo a cuestas de cada comando con `AuGarfio`, según su gráfico. El panel de depuración enseña el cuerpo que lleva.
- **El charco no se mueve** con el cuerpo: es otro elemento.

### 2.9 La pistola, el rifle y la metralleta

Todo en [disparo.md §2](disparo.md#2-lo-que-hace-el-port). Lo que toca a los verbos:

- `PISTOLA`, `MIRILLA` y `METRALLETA` son los verbos `held`; `ARPON` y `GRANADA` siguen siendo *stubs* con objetivo. Lo de la mirilla, en [mirilla.md](mirilla.md); en la balsa se enseña, pero aún no hace nada (VER-01.3).
- La metralleta gasta con `spendRounds` (1 por bala, salvo la quinta) y su verbo se ve con el contador a 0 mientras esté disponible (`verbVisible`: los de munición solo miran la disponibilidad).
- Al tocarlo, una orden `verb` sin objetivo: la `VerbAction` empieza en la fase `hold` (`state` = el `+0x28` de `ClassAUDisparar`) y suelta antes el barril o el cuerpo que lleve. Mientras corre, la pila no cambia (no es `exclusive`) y el verbo se ve marcado, como uno armado.
- Con un arma fuera, el motor convierte cada toque en el mapa en la orden `{ type: 'verb', verb, target }` de cada seleccionado que tenga una fuera, con la suya; la misma orden sin objetivo la guarda. Otro verbo, la mano, o morir también la guardan.

### 2.10 El botiquín

[src/sim/world/verbs/medkit.ts](../../src/sim/world/verbs/medkit.ts), para cualquier comando con `IT_BOTIQUIN` y `AuBotiquin`. Sigue §1.4; la animación se pide por nombre, así que la hace quien la tenga en su ANM.

**Nuestro:**

- Sobre el cuerpo de un comando va, gasta la dosis y sigue muerto, como el original; pero el original le sube 34 de energía y aquí se queda en 0, que es como se sabe que está muerto. Se nota en dos cosas: en el original la barra de su retrato sube, porque solo mira la energía (`FUN_0060c670`), y aquí el cuerpo nunca llega a «lleno» y admite más dosis.
- Si al herido se lo llevan a cuestas o sale del mapa mientras va, lo deja.
- En el original, ir a un punto o a un elemento (estado 2) no termina al llegar: el verbo sigue encendido y otro toque sobre un herido lo cura. Aquí se apaga, como el cuchillo.
- El toque en el suelo mientras cura termina la acción en silencio y es una orden de andar normal.
- Sin los cursores propios del original, y sin marca en el mapa, como los demás verbos con objetivo.

### Interfaz (nuestro)

- Una pila abajo a la derecha, en espejo de la de retratos, a 12 px de los bordes o a los márgenes seguros si son mayores: tarjetas separadas 3 px, del mismo tamaño que los retratos (`stackScale`): el mismo para retratos y verbos. Como mucho 4/3 de píxel CSS por píxel de la tarjeta en pantalla táctil (tarjetas de 72 px en un iPad) y 2 en escritorio (96 px); si no caben los 7 verbos que puede llegar a tener un comando (o los retratos, bajo los botones de arriba), justo la escala que los llena, aunque sea fraccionaria: 45 px en un Android de 360 px de alto, 54 en uno de 423. El pixel art (retratos y barra) se pinta entonces con *sharp bilinear*, como el mapa ([src/components/sharp.ts](../../src/components/sharp.ts)): una copia ampliada por bloques al número entero siguiente que el navegador reduce con filtrado lineal, así que cada píxel es un bloque igual y nítido. No depende de cuántos verbos tenga el seleccionado. El botón de pantalla completa está en los menús de inicio y de pausa, arriba a la derecha.
- **Inmediato:** un toque y lo ejecutan todos los seleccionados (con varios, solo la postura: la del último vale para todos). El señuelo es inmediato: lo deja delante del comando, no en un punto que se toque.
- **Objetivo y suelta:** un toque lo arma y otro lo desarma. Con un verbo armado, el siguiente toque en el mapa es la orden, caiga donde caiga (también sobre un comando: el botiquín apunta a él), y el verbo se desarma. Arrastrar o pellizcar no lo consume. Un cambio de selección lo desarma.
- El verbo armado (`ACTUALILUMINADO`) es del motor, por interfaz: el de cada comando o el de varios. Se ve como una línea fina de color sobre la ventana. El contador va arriba a la derecha de la ventana, con sombra.
- **Gráficos:** el marco es el mismo que el de los retratos, de 48 × 48 ([comandos.md](comandos.md)); el del juego (`marco-verbo.png`) se sigue generando, pero no se pinta. Cada icono es una imagen aparte (fondo negro) a 38, 76 y 114 px como mucho, nunca por encima de la resolución del original, que la interfaz pone con `srcset`; si el mayor no llega a 60 px, se añaden copias por bloques ×2 y ×3 (*sharp bilinear*). Las recetas (recorte, giro, escala, desplazamiento y las prolongaciones de alicates, cartuchos y piolet) son las aprobadas en la revisión, y la salida coincide byte a byte con la propuesta revisada.

## 3. Abierto

- La física con la que se coloca un objeto (`FUN_00440d90` con las fases `0x18`, y el simulador de `MotorBalsa .SOBREAGUA`): por eso la regla de dónde cabe la balsa es supuesta.
- Qué es el bit `0x1000000` de `bicho+0x228` (el marine lleva la balsa) y qué cambia.
- Qué hace el original al tocar un objeto que se usa y al que no hay camino (`auUsar` sin ruta).

- Qué es exactamente el campo `+0x74` de un verbo (inmediato o no).
- Dónde y cómo pintaba el original el contador (`ClassVentanaBalas`, vtable `0x6fb574`).
- La bomba y el cepo: qué hacen `FUN_0062e540` (¿la sacudida de la cámara?), el reloj de `.RELOJ` (`FUN_00592930`), el boquete (`FUN_004e4c10`), el detonador (`FUN_0042fa50`). Del daño en área queda saber quién nota el empujón (`FUN_005752c0`): [explosiones.md §3](explosiones.md#3-abierto).
- El cuchillo: qué hace en el estado 2 (andando a un punto con el cuchillo en la mano) y si el original deja apuñalar a un compañero o a un vehículo (no filtra).
- Los cuerpos: qué contesta `acMuerte` a `MSG_ACTUASOBRE` (`FUN_0053eba0`; el toque sin verbo sobre un cuerpo), registrarlos sin `AuGarfio` y el espía (`MUERT-ED`, `ESPIADES`).
- Qué hace la mano con un toque en el mapa mientras anda (su método 4, `0x4248a0`) y cómo termina su "ir a" sin llegar (`FUN_0041e4e0`).
- Quién lee los contadores del señuelo (`+0x2c`, `+0x30`, `.INTERVALOSND`) y su lista del mundo (bit 4 de `entidad+0x38`). El oído no: lee su ruido que dura ([ruidos-eventos.md §1.1](ruidos-eventos.md#11-los-ruidos-obs)).
- El camino exacto del interfaz cuando se toca el verbo en marcha (`+0xf84` en `FUN_005dfeb0`), y qué acción es la 35, a la que no se le pasan los toques.
- La transparencia en el agua (el parámetro `sector+0x24 >> 1` y qué es `bicho+0x220`): no se aplica.
- Qué listas son `+0x260` y `+0x218` (camuflarse y bucear sacan de ellas al comando) y qué número del gráfico dobla el buceo (`bicho+0x140 → +0x4c → +8`).
- Qué son los bits `0x20000` y `0x800000` de `bicho+0x228` que pone el buceo, y las llamadas `FUN_005d7300` (cada tick, en la posición del bicho) y `FUN_005d8570(1 / 0)`.
- Cómo se asigna el grupo de hueco `+0x70`: en la tabla estática está a 0 en todos los verbos.
- Quién lee el campo `+0x28` de la tabla de armas ([disparo.md §3](disparo.md#3-abierto)).
- De qué arma es la munición `PETARDOS`.
- Si una acción desplazada por otra de más prioridad vuelve a pedir el motor o espera.
