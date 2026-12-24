# Los objetos: qué sueltan, recogen y usan los comandos

Todo lo que un comando puede dejar en el suelo, coger, llevar encima o usar con la mano, en las 26 misiones. Sale de los MIS y las macros (`DATOS/MISIONES`) y de `Commandos.exe` (REA + Ghidra). **Obs.** = lo hace el código (se cita la dirección). **Inf.** = deducido. Los verbos que los manejan están en [verbos.md](verbos.md); aquí, los objetos. Las misiones se citan por su número de mapa, como allí: 3 es `MAPA0003`, y la primera es `MAPA0000`.

En el port están el señuelo, que se suelta, se enciende, se apaga y se recoge con la mano ([verbos.md §1.10 y §2.2](verbos.md#110-el-señuelo-obs)), la balsa, que se despliega en el agua y se pliega y se recoge con la mano ([verbos.md §1.11 y §2.3](verbos.md#111-la-balsa-obs)), el barril, que el boina verde coge (con la mano o tocándolo), lleva andando y suelta ([verbos.md §1.12 y §2.4](verbos.md#112-el-barril-obs)), la bomba de tiempo, que el zapador suelta, cuenta, explota y deja boquete, y se recoge con la mano mientras cuenta ([verbos.md §1.13 y §2.5](verbos.md#113-la-bomba-obs)), y el cepo, que el zapador suelta y recoge y que salta al pisarlo un soldado ([verbos.md §1.14 y §2.6](verbos.md#114-el-cepo-obs)); los cinco en [src/sim/objects.ts](../../src/sim/objects.ts), con las máscaras de §1.4. La explosión mata a quien pille en su radio y el cepo, al soldado que lo pisa ([muerte.md](muerte.md)). El barril estalla con un tiro, con la bomba o con otra explosión, y las explosiones queman y dejan en ruinas las casas y los árboles ([explosiones.md](explosiones.md)). Están también **los cuerpos**, que el boina verde coge con la mano, lleva a cuestas y suelta ([verbos.md §1.16 y §2.8](verbos.md#116-los-cuerpos-obs)): no son objetos del mundo, sino el mismo personaje muerto, con la máscara de uso `0x20`. Del resto (las cargas y el detonador, la caja de bombas, el uniforme, las cajas de munición), el inventario se lee (`commandoLoadout.carried` y `handles`, [src/formats/interface.ts](../../src/formats/interface.ts)) y los verbos que sueltan cuentan los objetos de su macro (`verbCount`, [src/sim/verbs.ts](../../src/sim/verbs.ts)), pero nada se suelta ni se recoge.

## 1. Cómo funciona en el original

### 1.1 La mano decide por el tipo del objeto (obs.)

`IT_MANO` ejecuta `auCoger` (`ClassAUCoger`, vtable `0x6dcb9c`). Su tick (`FUN_004253e0`; estado en `+0x160`) anda hasta el elemento tocado (`+0x178`) o hasta un cuerpo (`+0x17c`), se gira hacia él y, al llegar (estado 5), hace una de dos cosas:

- **Un elemento** (`FUN_00424ea0`): mira `elemento+0x238 & comando+0x308`, una máscara de tipos de objeto, y según el bit:

  | Bit | Qué hace | Quién lo atiende |
  | --- | --- | --- |
  | `1` | se manda a sí mismo `MSG_SOY_UNA_BOMBA` con el elemento | el comando, que pasa a `AuManejaBomba` |
  | `2` | `MSG_SOY_LA_ZODIAK` | `AuManejaBalsa` (subcomando `IT_BALSA`) |
  | `4` | `MSG_SOY_UN_SEGNUELO` | `AuManejaSegnuelo` |
  | `8`, `0x10`, `0x20`, `0x40`, `0x80` | manda `MSG_ACTUASOBRE` **al elemento** | el elemento (las cajas de munición, §2.4) |
  | ninguno | nada | |

- **Un cuerpo**, si el comando tiene el bit `0x20` de `+0x304`: se manda `MSG_SOY_UN_MUERTO`, que lleva a `AuGarfio` (cargarlo). Ese bit lo pone `AuGarfio` (§1.4).

Las máscaras del comando las ponen sus acciones al leer el MIS:

| Clave | Lector | Campo | `FL_GRANADAS` | `FL_METRALLETA` | `FL_BALASFRANCOT` |
| --- | --- | --- | --- | --- | --- |
| `auCoger .FLAGSRECOGER` | `FUN_00424740` | `comando+0x308` (qué recoge) | `8` | `0x10` | `0x20` |
| `auUsar .FLAGSUSAR` | `FUN_00432280` | `comando+0x304` (qué usa) | `0x200` | `0x400` | `0x800` |

Las cajas de munición (`acRecarga` `FUN_00525e90`, `acRecogeArma` `FUN_00526680`) suman bits a su `+0x238` y `+0x23c` al leer su `.FLAGSRECOGER`: que sean los mismos `8` / `0x10` / `0x20` es **inf.** `acCogeBombas` pone `+0x238 = 0x100` y `+0x23c = 0x4000` (`FUN_004f8470`); `acMuerte`, `+0x23c = 0x20` (`FUN_005129d0`). Los bits `1`, `2`, `4`, `0x40` y `0x80` los ponen las propias acciones al añadirse (§1.4).

### 1.2 El comando reparte por lo que "dice ser" el objeto (obs.)

El manejador de mensajes de `ClassBichoAliado` (`FUN_00560bf0`) convierte cada `MSG_SOY_*` en la acción de usuario que lo maneja (`FUN_00560100`, el cambio de acción de [verbos.md §1.8](verbos.md#18-camuflarse-y-bucear-obs)) y se la reenvía:

| Mensaje | Acción |
| --- | --- |
| `MSG_SOY_UNA_BOMBA` | `AuManejaBomba` |
| `MSG_SOY_UN_CEPO` | `AuManejaCepo` |
| `MSG_SOY_UN_SEGNUELO` | `AuManejaSegnuelo` |
| `MSG_SOY_LA_ZODIAK` | `AuManejaBalsa` (`IT_BALSA`) |
| `MSG_SOY_UNA_ESCALA` | `AuEscalar` |
| `MSG_SOY_UN_MUERTO` | `AuGarfio` |
| `MSG_SOY_UN_BARRIL` | `AuCogeBarril` |
| `MSG_SOY_UN_VEHICULO`, `MSG_SOY_UNA_CASA` | `MSGA_ENTRAR_HABITACULO` (subir, entrar) |
| `MSGA_ESTOYDISFRAZADO` | `AuInsignia` |

Si el comando no tiene esa acción en su MIS, no pasa nada. Así un mismo toque con la mano hace cosas distintas según el comando.

### 1.3 Lo que contesta cada objeto (obs.)

Mensajes que atiende cada clase en su método 4:

| Clase | Mensajes |
| --- | --- |
| `ClassAcSegnuelo` (`FUN_005289d0`) | `MSG_ACTUASOBRE`, `MSG_SOY_UN_SEGNUELO`, `MSG_SEGNUELO_ONOFF`, `MSGA_ENTRADAENCONTENEDOR`, `MSGA_SALIDADECONTENEDOR` |
| `ClassAcBomba` (`FUN_004e4e60`) | `MSG_ACTUASOBRE`, `MSG_SOY_UNA_BOMBA`, `MSG_MANIPULA_BOMBA`, `MSG_ACTIVA_BOMBA`, `MSGA_IMPACTO`, entrar y salir del contenedor |
| `ClassAcMina` (`FUN_00511aa0`) | `MSG_ACTUASOBRE`, `MSG_SOY_UNA_BOMBA`, `MSG_MANIPULA_BOMBA`, `MSGA_IMPACTO`, `MSGA_COLISION_DINAMICA`, entrar y salir del contenedor |
| `ClassAcCepo` (`FUN_004f35d0`) | `MSG_ACTUASOBRE`, `MSG_SOY_UN_CEPO`, `MSGA_COLISION_DINAMICA`, entrar y salir del contenedor |
| `ClassAcZodiac` (`FUN_0053e110`) | `MSG_ACTUASOBRE`, `MSGA_OBJETO_RECOGER`, `MSGA_IMPACTO`, `MSGA_ULTIMO_PASAJERO_MUERTO`, entrar y salir del contenedor |
| `ClassAcBarrilExpl` (`FUN_004e3ed0`) | `MSG_ACTUASOBRE`, `MSG_SOY_UN_BARRIL`, `MSGA_IDENTIFICATE`, `MSGA_IMPACTO`, `MSGA_IMPACTO_SALVAJE`, salir del contenedor |
| `ClassAcUniforme` (`FUN_00536b90`) | `MSG_ACTUASOBRE` → manda `MSGA_DISFRAZATE`, que atiende `ClassAcSerEspia` |

**Recoger es entrar en un contenedor (inf.).** Los objetos que se cogen y se dejan son justo los que atienden `MSGA_ENTRADAENCONTENEDOR` y `MSGA_SALIDADECONTENEDOR`, y los comandos que llevan objetos tienen `.CONTENEDOR 1` en el MIS: boina verde, zapador, espía y marine (este, en todas las misiones menos la 16). Conductor, francotirador y presos tienen 0. La caja de bombas (`CAJABOMB`) también es contenedor, con las bombas dentro.

### 1.4 Las máscaras de cada acción (obs.)

El registro de acciones (`0x7af978`) tiene 134 entradas de `0x24` bytes, que rellena `FUN_006cf7b0` al arrancar: nombre, fábrica, si es de usuario (`+0x10`) y tres máscaras, `+0x14`, `+0x18` (**lo que se coge**) y `+0x1c` (**lo que se usa**). Al añadir una acción a un bicho, sus máscaras se suman a las del bicho:

- a un objeto (`ClassBicho` método 12, `FUN_0055d920`): `+0x238 |= [+0x18]`, `+0x23c |= [+0x1c]` (y `+0x234 |= [+0x14]`);
- a un comando (`ClassBichoAliado` método 12, `FUN_00561f00`): `+0x308 |= [+0x18]`, `+0x304 |= [+0x1c]`. `acSerEspia` suma además `0x40` a `+0x304` (el uniforme).

| Acción | Coge / se coge (`+0x18`) | Usa / se usa (`+0x1c`) |
| --- | --- | --- |
| `AcBomba` | `1` | — |
| `AcZodiac` | `2` | `0x2000` |
| `AcSegnuelo` | `4` | — |
| `AcCepo` | `0x40` | — |
| `AcBarrilExpl` | `0x80` | `0x80` |
| `AcEscala` | — | `0x101` |
| `AcPilotaje` | — | `0x1000` |
| `AcUniforme` | — | `0x40` |
| `AcBarcaMadera` | — | `0x2000` |
| `AcCasa`, `AcBarrera`, interruptores… | — | `1` |
| `AuManejaBomba` | `0x101` | `0x4000` |
| `AuManejaBalsa` | `2` | — |
| `AuManejaSegnuelo` | `4` | — |
| `AuManejacepo` | `0x40` | — |
| `AuCogeBarril` | `0x80` | `0x80` |
| `AuGarfio` | — | `0x20` |
| `AuUsar` | — | `1` |
| `AuUsarVehiculo` | — | `8` |
| `AuCoger` (la mano) | — | — |

La primera, `+0x14` (`bicho+0x234`), dice qué encuentran los cursores: con el bit `1`, los de las armas ([mirilla.md §1.5](mirilla.md#15-a-quién-se-le-puede-dar)). Lo traen `AcMuerte` (`0x81`), `AcExplotaVeh` (`0x81`), `AcBarrilExpl` (`0xa5`), `AcBomba` (`0xa1`), `AcNidoMetralleta`, `AcCanon` y `AcTanque` (`0x85`), `AcMetrallero`, `AcAleman` y `AcPerro` (`0x83`), los cerebros de los soldados y de las patrullas (`0x183`: `AcBap1`, `AcBap2`, `AcBanpe1`, `AcBanpe2`, `AcBuscaAyuda`, `AcIngeniero10`, `AcMicciona`, `AcpSargento`, `AcpPatrullero`), `AcGasolina12` y `AcCableGrua12` (`0x81`). Sin él: `AcZodiac`, `AcSegnuelo` y `AcCepo` (`0x20`), `AcCanonero` (`0x80`) y las que se usan o se cogen (`4`: `AcCasa`, `AcEscala`, `AcPilotaje`, `AcRecarga`, los interruptores…).

Así, qué hace la mano (§1.1) sale de `objeto+0x238 & comando+0x308`, y qué hace un toque sin verbo, de `objeto+0x23c & comando+0x304` (`FUN_005de3f0`): si da algo, y no hay verbo pedido ni en marcha, el toque no es un punto sino `auUsar` sobre el objeto ([verbos.md §1.12](verbos.md#112-el-barril-obs)). **Un mismo objeto es un destino para un comando y una acción para otro:** el barril, para el boina verde, se coge; para el marine, es el suelo de al lado.

## 2. Catálogo

### 2.1 Lo que se suelta y se recoge

| Objeto | Macro y acción | Quién | Soltar | Recoger | Dónde empieza |
| --- | --- | --- | --- | --- | --- |
| **Señuelo** | `SEGNUELO`: `acSegnuelo` (`.INTERVALOSND 30`), `MotorObjeto .EXPLOTA 1` | boina verde (`auManejaSegnuelo .OBJETOS [ .TOKEN … .ACTIVABLE SI ]`) | `IT_SEGNUELO`, delante, en la primera de 16 direcciones donde quepa (obs.); luego `IT_ACTSENUELOOFF` / `ON` lo encienden y apagan (`MSG_SEGNUELO_ONOFF`) | con la mano: bit `4` → `AuManejaSegnuelo`, que lo vuelve a meter en el contenedor y devuelve `IT_SEGNUELO` (obs., [verbos.md §1.10](verbos.md#110-el-señuelo-obs)) | en el inventario, uno, en las 19 misiones del boina verde. En la 8 y la 17 sin `.ACTIVABLE` |
| **Bomba de tiempo** | `BOMBARET`: `acBomba .RETARDO 200` (gráfico `ARTEFACT`) | zapador (`auManejaBomba .OBJETOS`, `.ACTIVABLE NO`) | `IT_BOMBATIEMPO` la deja delante (16 direcciones); al acabar de soltarla empieza a contar, con tic-tac, y explota al acabar el retardo (obs.) | con la mano: bit `1` → `MSG_SOY_UNA_BOMBA` al propio zapador → `AuManejaBomba`, que recoge la primera al alcance (`FUN_0042ee40`) y la mete en el contenedor; si contaba, se para (obs., [verbos.md §1.13](verbos.md#113-la-bomba-obs)) | inventario: 1 (2) y 4 (1). Sueltas en el mapa: 3 (2). En la caja: 2 (1) y 18 (4) |
| **Carga por control remoto** | `BOMBAACT`: `acBomba .RETARDO 0` (gráfico `CARTUCHO`) | zapador (`.ACTIVABLE SI`) | `IT_CARTUCHO` la deja; `IT_ACTIVADOR` hace estallar las colocadas (`MSG_ACTIVA_BOMBA`, **inf.**) | como la bomba de tiempo | inventario: 5 (1), 7 (2), 9 (2), 15 (3), 17 (2), 19 (3), 20 (4), 25 (2). En la caja: 11 (3) |
| **Cepo** | `CEPO`: `acCepo` (`MotorObjeto .EXPLOTA 0`) | zapador (`AuManejacepo .TOKENCEPO`) | `IT_CEPO` (subcomando `SUELTA`) lo deja delante (16 direcciones), armado; salta cuando lo pisa alguien que no es aliado (`MSGA_COLISION_DINAMICA` → `MSGA_IMPACTO` tipo `0xe`, sonido `SWCH`) (obs.) | con la mano: bit `0x40` → `MSG_ACTUASOBRE` → `MSG_SOY_UN_CEPO` → `AuManejaCepo`, que lo recoge si está al alcance (`FUN_00430200`); saltado también, y al soltarlo vuelve a estar armado (obs., [verbos.md §1.14](verbos.md#114-el-cepo-obs)) | inventario, uno, en las 14 misiones del zapador |
| **Mina** | `MINA`: `AcMina .ACTIVA 1` | — | — | contesta `MSG_SOY_UNA_BOMBA` y `MSG_MANIPULA_BOMBA`: un zapador la manejaría como una bomba (**inf.**) | solo la 6, que no tiene zapador |
| **Balsa** | `ZODIAC` (`ZODIAC5`, `ZODIAC17`): `acZodiac`, y es un vehículo (`acPilotaje .TIPOVEH BALSA`, 3 o 5 plazas) | marine (`auManejaBalsa .OTOK BALSA .ITTOK IT_BALSA .BICHOSOLTAR LANZABARCA`) | `IT_BALSA` la despliega delante, en el agua (obs.) | con la mano: bit `2` → `AuManejaBalsa`, que le pide plegarse (`MSGA_OBJETO_RECOGER`) y la mete en su contenedor; vuelve `IT_BALSA` (obs., [verbos.md §1.11](verbos.md#111-la-balsa-obs)). Con alguien subido no se pliega; subir, remar y bajar: [vehiculos.md](vehiculos.md#la-balsa-subir-remar-y-bajar) | inventario: 1, 2, 5, 12, 17 y 23. En el mapa: 0 (968, 1339), 3 y 11 |
| **Barril** | `BARRIL`: `acBarrilExpl`, `MotorObjeto .EXPLOTA 1`, `MASA 200` | quien tenga `auCogeBarril`: en los datos, solo el boina verde (19 misiones) | lo lleva andando (`LLEVABARRIL`, sin correr) y lo deja delante al cambiar de acción: en la primera de 64 direcciones donde quepa, o dice `IM` (obs., [verbos.md §1.12](verbos.md#112-el-barril-obs)) | con la mano (bit `0x80`) o con un toque sin verbo (uso `0x80`): `MSG_ACTUASOBRE` → `MSG_SOY_UN_BARRIL` → `AuCogeBarril`, `COGEBARRIL` (obs.). Explota con un impacto: un tiro, una bomba u otra explosión ([explosiones.md](explosiones.md#15-el-barril-acbarrilexpl-obs)) | en el mapa, en 16 misiones (5 en `MAPA0000`, 4 en `MAPA0001`) |
| **Cuerpo** | un soldado muerto (`acMuerte`) | boina verde y espía (`auGarfio`; el espía con `.ESPIADES SI` en las misiones 9, 13 y 15, **inf.**: también disfrazado) | lo carga y lo deja (`LLEVARMUERTO`, sin correr): en la primera de 8 direcciones absolutas donde quepa, o no lo suelta (obs., [verbos.md §1.16](verbos.md#116-los-cuerpos-obs)) | con la mano: `MSG_SOY_UN_MUERTO` → `AuGarfio` (obs.); en el port, el boina verde | donde caiga; deja un charco de sangre que no se mueve con él ([muerte.md](muerte.md)) |

**La balsa sigue una regla (inf., de los datos):** `IT_BALSA` empieza **no disponible** justo cuando la balsa está en el mapa (0, 3 y 11) y disponible cuando el marine la lleva en el inventario. En las misiones sin balsa el marine no tiene el verbo. Así que el verbo aparece al cogerla.

**Inventario con posición.** Algunos objetos del inventario traen `.XYZ` distinta de 0 (el cepo del zapador en las misiones 1, 3, 4, 5, 7, 9, 11, 18, 20 y 25; las cargas de la 25; el señuelo de la 8 y la 9). No se sabe si empiezan colocados ahí o si son restos del editor.

### 2.2 La caja de bombas

`CAJABOMB` (`acCogeBombas .TOKENBOMBAS BOMBA`, `.CONTENEDOR 1`, tooltip lleno `RBMB` / vacío `EMPT`) guarda bombas en su `.ELEMENTOS`: misión 2 (1 de tiempo), 11 (3 cargas) y 18 (4 de tiempo). La vacía el zapador: `AuManejaBomba` le manda `MSGA_RECOGE_BOMBAS` (`FUN_0042f190`, obs.) y su verbo de bomba aparece o se llena. En las tres el zapador empieza sin bombas (solo con el cepo), así que la caja es la única fuente. La caja se queda.

### 2.3 El uniforme

`UNIFORME` (`acUniforme .UNIFORME ESPIAA`, gráfico `UNIFORME`): con la mano, manda `MSGA_DISFRAZATE` a quien lo toca, y `acSerEspia` lo atiende (obs.). En el mapa en las misiones 3, 6, 10, 16, 18, 20 y 24, todas con espía. El verbo `IT_UNIFORME` (inmediato) se lo pone y se lo quita (**inf.**). Abierto: si el uniforme desaparece del mapa al cogerlo y si va al contenedor del espía.

### 2.4 Las cajas de munición

Se usan con la mano y no se llevan: `MSG_ACTUASOBRE` (§1.1), con tooltip lleno y vacío (`EMPT`), así que se gastan (**inf.**).

| Macro | Acción | Da | Quién (`FLAGSRECOGER`) | Misiones |
| --- | --- | --- | --- | --- |
| `CAJABALA` | `acRecarga .TOKENARMA MIRILLA .BALASRECARGA $BALAS` | balas de francotirador (`MSGA_RECARGA_ARMA`) | francotirador (`FL_BALASFRANCOT`) | 2 (`.BALAS 3`) |
| `CAJAMETR` | `acRecogeArma .TOKENARMA METRALLETA .BALASINICIALES 50` | la metralleta, si no la tenía (`MSGA_RECOGE_ARMA`) | conductor (`FL_METRALLETA`) | 2, 22 |
| `CAJAGRAN` | `acRecogeArma .TOKENARMA GRANADA .BALASINICIALES $GRANADAS` | granadas | zapador (`FL_GRANADAS`) | 25 (`.GRANADAS 4`) |

Los comandos con `FLAGSRECOGER` son los de esas misiones y los de la 18: allí el conductor tiene `FL_METRALLETA` y el zapador `FL_GRANADAS`, con `IT_METRALLETA` e `IT_GRANADA` no disponibles al empezar, pero **en la misión 18 no hay ninguna caja**. El arma tiene que salir de otro sitio (¿los cuerpos?, **inf.**): abierto.

### 2.5 Lo que solo se usa

No se lleva: se toca con la mano (`auUsar`, que tienen todos) o es un verbo de contexto (`.ELEMUSABLES` del `SUBINTERFACEMULTIPLE`). Fuera del alcance de los verbos de la pila; aquí solo la lista.

| Elemento | Acción | Misiones |
| --- | --- | --- |
| Vehículos (camión, lancha, tanque, coche, autogiro, teleférico…) | `acPilotaje`, `auUsarVehiculo .VEHICULOS` (`TIERRA`, `AGUA`, `AIRE`, `BALSA`, `ARMA_ESTATICA`). En el port, la balsa y el camión (objeto de tipo `vehicle`, acción `ACPILOTAJE`): se sube tocándolos ([vehiculos.md](vehiculos.md#el-camión)) | casi todas |
| Edificios (`ALBERGUE…`) | `acCasa`: `MSG_SOY_UNA_CASA` → `MSGA_ENTRAR_HABITACULO`. En el port, las de tipo `0x200`: se entra tocándolas y se sale con el verbo `CASA` ([casas.md](casas.md)) | casi todas |
| Escaleras (`ESCALA`) | `acEscala .PUNTOBAJO .PUNTOALTO`; `MSG_SOY_UNA_ESCALA` → `AuEscalar`. Se desenrolla desde arriba y se sube y se baja con un toque ([escalar.md §8](escalar.md#8-las-escaleras-de-mano)); solo se recoge con `.PORTATIL`, que ninguna tiene | 12 misiones |
| Interruptores | `AcInterruptor .ESTADOINICIAL .EVENTOACT .EVENTODES` | 3, 10, 12, 17, 20 |
| Puertas con candado | `AcPuertaCandado` (`MSGA_ABRIR_PUERTACANDADO`) | 3, 4, 12 |
| Alambradas | `auAlicate` del zapador (`IT_ALICATE`, `MSGA_CORTA_ALAMBRE`) | 3 |
| Teléfonos | `acInterfono` | 6 |
| Grifo, válvula, gasolina | `acGrifo12`, `AcValvula15`, `acGasolina12` | 12, 15 |

## 3. Por comando

| Comando | Suelta | Recoge o carga | Usa |
| --- | --- | --- | --- |
| Boina verde | señuelo | su señuelo (**inf.**), barriles, cuerpos | lo de §2.5 |
| Marine | balsa (la despliega) | la balsa (plegarla, cogerla del mapa) | sube a la balsa y a vehículos de agua |
| Zapador | bombas de tiempo, cargas, cepo | sus bombas y su cepo, la caja de bombas, la caja de granadas, ¿minas? | detonador, alicates |
| Espía | — | cuerpos; el uniforme (`MSGA_DISFRAZATE`) | insignia, jeringuilla, botiquín |
| Francotirador | — | la caja de balas | |
| Conductor | — | la caja de la metralleta | vehículos de tierra y armas fijas |

**En `MAPA0000`:** el boina verde suelta y enciende el señuelo, carga los 5 barriles y los cuerpos; el marine coge la balsa de (968, 1339) y gana `IT_BALSA`; el conductor no recoge nada.

## 4. Abierto

- Qué hace el detonador (`IT_ACTIVADOR`, `FUN_0042fa50`) con las cargas colocadas.
- Cómo se sube a la balsa (desplegarla y plegarla: [verbos.md §1.11](verbos.md#111-la-balsa-obs)).
- De dónde sacan la metralleta y las granadas el conductor y el zapador en la misión 18.
- Si el uniforme desaparece al cogerlo y qué hace `IT_UNIFORME`.
- La posición de los objetos del inventario (§2.1).
