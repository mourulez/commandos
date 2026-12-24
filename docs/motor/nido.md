# El nido de ametralladora y su artillero

En la misión 1, `AMETRALLADORA2` (`NIDOMET`, sobre su base `METRBASE`) es una ametralladora fija con un artillero alemán sentado en ella, `ART_AMETRALLADORA`. En la misión 2 hay dos más, `METR_NORTE` y `METR_ESTE`, con los suyos (`ART_METR_NORTE`, `ART_METR_ESTE`). El nido es un vehículo de una plaza que no se mueve: el artillero sube, gira el arma y dispara ráfagas. Muerto el artillero, la plaza queda libre y la puede tomar un comando: **solo el conductor**, el único con la habilidad `ARMA_ESTATICA`.

Método y herramientas en [docs/formatos/ejecutable.md](../formatos/ejecutable.md). Los vehículos, sus plazas y el bando, en [vehiculos.md](vehiculos.md); el disparo de los soldados y el polvo que hiere, en [disparo.md](disparo.md) y [soldados.md](soldados.md).

## 1. Lo que hace el original (obs.)

### 1.1 En el MIS

- El nido es un `BICHO` de la macro `NIDOMET` (`NIDOMET.MAC`): gráfico `METRALLA`, `MotorObjeto .FIJO`, `acVehDescubierto` (se dibuja a quien va en él), `.CARISMA 100` y `AcNidoMetralleta`, con sus claves.
- El artillero lleva `acMetrallero` y entra en el nido al empezar (`.VEHICULO` del MIS): su gráfico es el de su tipo (`CABO`, con `CANONERO` y `CANONERODISPARAR`). `.RANGOVISION` (180 en la 1, 60 en la 2) y `.CARISMA` (300) son de `acMetrallero`.
- Quién puede subir: `acUsaHab .HABILIDAD [ TIERRA ARMA_ESTATICA ]` y `auUsarVehiculo .VEHICULOS [ TIERRA ARMA_ESTATICA ]`. En las dos misiones solo el conductor (`CONDUC`) las tiene; el boina verde, el marine, el francotirador y el zapador no. El conductor sentado usa su `MECANIC`, con `CANONERO` y `CANONERODISPARA`.

### 1.2 `ClassAcNidoMetralleta` (vtable `0x6edeec`)

- **Constructor** (`FUN_00514a80`): el habitáculo (`+0x100`) es de **una plaza**, de tipo `ARMA_ESTATICA` (`+0x110` = `0x10`), sentado en su punto con `CANONERO`.
- **Lector** (`FUN_00513d40`): `TIEMPO_RECARGA` (`+0x28`, 10 por defecto), `TAMANO_RAFAGA` (`+0x2c`, 10, al menos 1), `ARCO_RAFAGA` (30), `AUTOMATICO` (`+0x38`, 0), `RADIO_DE_ACCION` (`+0x3c`, 600), `BUNKER` (`+0x40`: la secuencia pasa a `DISPBUNKER` y `GIRO` a 90) y `GIRO` (`+0x34`, 180). `+0x20` es su carisma, con el que pide girar a su motor.
- **Tick** (`FUN_005155d0`): con `BUNKER`, solo se ve disparando (`+0xa4`); sin ocupante y sin `AUTOMATICO`, deja el bit `0x10` de uso (se puede subir); baja la recarga; por estado (`+0x94`): 0 quieto, gira hacia donde apunta; 1, gira y, a menos de 0,25° y cargado, empieza la ráfaga; 2 y 3, una bala por tick.
- **Girar** (`FUN_00514fc0`): `MSGO_MOTOR_SETANG` a su motor hacia el punto (`+0x84`). Si quien va en él no es un comando, no pasa de `GIRO` a cada lado de donde empezó (`+0x90`).
- **Estado** (`FUN_00514e80`): al 2, el fogonazo `RAFAGANIDO`, la ráfaga entera, la secuencia `DISPARA` y su sonido (`MET1`, «metralleta pesada», `AMETRALL.WAV`) en bucle; al 0, el sonido apagado, `NODISPARA` y la recarga.
- **Una bala** (`FUN_00515240`): a la distancia en el plano del punto, por su ángulo y a la altura del punto; con un comando, como mucho `RADIO_DE_ACCION`. Con un comando, `FUN_005d3c70`; si no, `FUN_005d2850` (la bala del fusil de un soldado, sin dispersión: la dispersión está en `FUN_004fd660`, que el nido no usa). A las dos últimas balas, estado 3 y `DISPARONIDO`; acabada, estado 0.
- **La bala del comando** (`FUN_005d3c70`): alcance 400 (`FUN_005cf680`); busca en su línea (con `FUN_005cf8b0`) el primer elemento, sin contarse a sí mismo ni a su vehículo; si da, le llega un impacto de 100; el polvo, de bando alemán (1) y potencia 100, hiere una vez. Si no da, `DISPFALL` `ANDAR`. La del soldado (`FUN_005d2850`) es de bando 2 y hiere con 30 ([disparo.md](disparo.md)).
- **Mensajes** (`0x514320`):
  - `MSGA_APUNTAR(punto, paso)`: salvo disparando, apunta ahí **adelantado**: el paso del blanco por `(TAMANO_RAFAGA + 1) / 2 + 2`, donde irá a mitad de ráfaga;
  - `MSGA_DISPARAR`: salvo disparando, al estado 1;
  - `MSGA_TORRETA_APUNTA(punto)`: el del comando que lo usa, apunta ahí y al estado 1;
  - `MSGA_IMPACTO`: se lo pasa a quien va en él;
  - `MSGA_ENTRA_EN_HABITACULO`: el nido toma el bando del que sube y, si es un comando, entra en la lista de selección;
  - `MSGA_SALIDA_DE_HABITACULO`: bando 0 y la ráfaga a cero.

### 1.3 El artillero: `ClassAcMetrallero` (vtable `0x6edda0`)

- **Constructor** (`FUN_005102a0`): a menos de 100 (`+0x2c`, al cuadrado) se baja; dispara 10 ticks (`+0x30`); la alarma, 20 ticks después del cuerpo (`+0xa4`).
- **Estado** (`FUN_0050f2f0`, 20 ticks cada uno, `+0xe8`): 1 fuera del nido (`DISPARAR`, y `DISPARAR_OFF` si tiene blanco), 2 fuera disparando (`MSGA_DISPARAR_SIN_OBJETIVO` al punto), 3 en calma (`CANONERO`), 4 apuntando (`CANONERO`), 5 disparando (`CANONERODISPARAR`, `MSGA_DISPARAR` al nido).
- **Ve un comando** (`FUN_005109f0`, `FUN_005101e0`): uno detenido o muriéndose no es blanco; uno que se mueve, o que ya es hostil ([detencion.md](detencion.md)) aunque esté quieto, lo **alerta** (`+0xd0`). Si está a menos de `RANGOVISION` grados de donde empezó el nido (`FUN_0050fdd0`), lo hace su blanco, le presta atención 10 ticks y lo mira 5.
- **Atención** (`FUN_00510dd0`): mientras lo mira, `MSGA_FIJAR_VISTA` a su vista, la primera vez con «¡alto!» (`ALTO`); si deja de verlo, la cabeza mira donde apuntó; acabada (`FUN_00510100`), solo queda alertado si le han dado (`MSGA_IMPACTO`, `+0xcc`).
- **Tick** (`FUN_00511170`): en calma (3), el nido vuelve a 100 por delante de donde empezó (`FUN_0050f820`); apuntando (4, `FUN_005107f0`), a menos de 100 del blanco se baja (1), sin atención vuelve a la calma, y si no manda `MSGA_APUNTAR` al nido y, a menos de 10° y alertado, dispara (5) 10 ticks; fuera (1, `FUN_005106b0`), con el blanco cerca se gira y le dispara con su fusil (2), lejos vuelve a subir y apunta, y sin blanco en 20 ticks sube y se calma.
- **Un cuerpo**: «¡un muerto!» (`VMUE`) una vez y «¡alarma!» (`ALRM`) 20 ticks después.
- **Las peticiones de giro** (`MSGO_MOTOR_SETANG`) llevan carisma: el artillero (300) manda sobre el nido (100).

## 2. En el port

- **El nido** es un objeto de tipo `nest` ([objects.ts](../../src/sim/objects.ts)) con su máquina, `NestState` ([nest.ts](../../src/sim/nest.ts)), y un habitáculo de una plaza ([craft.ts](../../src/sim/craft.ts)): tipo `0x10`, descubierto, toma el bando del que sube y vuelve a 0 vacío, con un motor fijo que no anda. Las claves salen del MIS (`entityNest`, [entities.ts](../../src/formats/entities.ts)).
- **El giro**: el motor `.FIJO` gira el nido de golpe, al final del tick, al ángulo que pide quien tiene más carisma (**supuesto**: no está leído qué hace `MSGO_MOTOR_SETANG` en un motor fijo).
- **El artillero** es `GunnerState` ([gunner.ts](../../src/sim/gunner.ts)): ve con la vista de los soldados ([vision.md](vision.md)), y el mundo le da lo que ve en cada tick. Fuera del nido dispara con su fusil, como un soldado.
- **Las balas** del artillero alemán son las del fusil de un soldado (`bulletShot`), sin dispersión; las de un comando, las suyas (`nestBullet`, [shot.ts](../../src/sim/shot.ts)): 400 de alcance, el primero de la línea (personajes, objetos que estallan y vehículos) recibe 100, y el polvo hiere una vez con 100.
- **Los fogonazos** salen del hotspot de la `DISPARA` de `METRALLA`: `RAFAGANIDO` y `DISPARONIDO`, de `DISPARO.ANM`. **Nuestro**: `RAFAGANIDO` es de un solo frame y se repite en cada bala de la ráfaga, para que se vea mientras dispara. El sonido `MET1` suena en bucle mientras dura la ráfaga.
- **Un tiro o una explosión** que alcanza el nido le llega entero a quien va en él (`MSGA_IMPACTO`).
- **Tomar el arma.** Con la plaza libre, el conductor la toca (la misma orden `use` que con un vehículo, y la misma marca), va, sube y queda sentado en `CANONERO`; disparando, `CANONERODISPARA`. Su pila es solo el verbo **nuestro** `NIDO` (id −4, rango 0, inmediato, de `auUsarVehiculo`; icono **nuestro**: `METR0000` de `METRBASE` con el conductor y el arma, `MTRS0003` y `METR0004`): bajar a su lado. Mientras está sentado, cada toque en el mapa es `MSGA_TORRETA_APUNTA`: al personaje o al objeto tocado (a sus pies) o al suelo; el nido gira y suelta una ráfaga. Con un comando, el nido no tiene `GIRO`. Los demás comandos seleccionados van al punto.
- **Al artillero se le puede tocar** aunque vaya en un vehículo (el nido lo mete en la lista de selección): se le dispara, y el boina verde o el marine lo acuchillan por la espalda.

**No está**: el `BUNKER` (ninguna de las dos misiones lo usa: el nido se pinta siempre), `AUTOMATICO` (ninguno lo es), `ARCO_RAFAGA`, reaccionar a lo que oye (lo oye, [ruidos-eventos.md](ruidos-eventos.md)), la alarma general (el «¡alarma!» es solo la voz) y otro alemán que vuelva a sentarse en el nido.

### En el código

- [nest.ts](../../src/sim/nest.ts): `createNest`, `nestAim`, `nestFire`, `stepNest`, `nestEmptied`.
- [gunner.ts](../../src/sim/gunner.ts): `createGunner`, `gunnerSees`, `gunnerHit`, `gunnerDies`, `stepGunner`.
- [seeing.ts](../../src/sim/world/soldiers/seeing.ts): `see()` lleva a los artilleros y a los nidos y aplica las peticiones de giro; [nests.ts](../../src/sim/world/soldiers/nests.ts): `stepNestOf`, `gunnerHost`, `atGun`; [objectImpacts.ts](../../src/sim/world/impacts/objectImpacts.ts): `impactNest`; [boarding.ts](../../src/sim/world/vehicles/boarding.ts): `aboardOrder` hace del toque del conductor sentado un `nestFire`.
- [missionWorld.ts](../../src/engine/game/missionWorld.ts): `nestCraft` y `gunnerOf`.
- [gameSession.ts](../../src/engine/game/gameSession.ts): el toque del comando sentado en el arma.
