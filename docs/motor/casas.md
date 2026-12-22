# Las casas: entrar y salir

Entrar en un edificio es lo mismo que subir a un vehículo: se toca, el comando va hasta la puerta, entra y desaparece; para salir, un verbo **nuestro** en su pila, como `BARCA` y `CAMION` ([vehiculos.md](vehiculos.md)). Lo que cae con la casa y mata a los de dentro está en [explosiones.md §1.15](explosiones.md#115-los-casos-sueltos-obs).

Método y herramientas en [docs/formatos/ejecutable.md](../formatos/ejecutable.md). Los mensajes se comparan por su nombre (`FUN_005b3c60`).

## 1. Lo que hace el original (obs.)

### 1.1 `ClassAcCasa` (vtable `0x6ebf84`)

- **Lector** (`FUN_004eed40`): `XYZENTRADA` → `+0x3c`; `XYZSALIDA` → `+0x48` (sin ella, la entrada); `RADIO` `+0x38`; `CARCEL` → `+0x54` (1 si > 0); `ANGULOABIERTA` `+0x70`; `ANGULOCERRADA` `+0x74`; `NUMREGENSOLDIERS` → `+0x78` (0 sin ella). Avisa si la entrada o la salida caen en un sector con la bandera 4.
- **El habitáculo** (`+0x7c`, el que devuelve `MSGA_GETINFO_HABITACULO`): `FUN_00537b60(0x14)`, **20 plazas**, cada una con su `ENTRADA` = `XYZENTRADA` y su `SALIDA` = `XYZSALIDA`. Su **tipo** (`+0x8c`) y la ayuda del ratón:
  - `0x80` con `CARCEL` (`"0CAR"`): la cárcel;
  - `0x100` sin `CARCEL` y con `NUMREGENSOLDIERS` (`"0GUA"`): el cuartel, de donde salen soldados;
  - `0x200` sin ninguno de los dos (`"0CAS"`): la casa.
- Al leer, el bicho suma `+0x23c |= 8` (se usa con el bit 8, el de `auUsarVehiculo`) y `+0x234 |= 4`.
- **Tick** (`FUN_004f07e0`): el cuartel (`0x100`) y la cárcel sin preso (`FUN_004ef470`: ningún ocupante con `+0x180 == 2`) **quitan** el bit 8: no se pueden usar. La casa (`0x200`) y la cárcel con preso, sí.
- **La puerta** es el ángulo del propio bicho: estado `+0x28` 0 se abre (gira (`ANGULOABIERTA` − `ANGULOCERRADA`)/6 por tick hacia la abierta y al llegar pasa a 1 con `+0x34` = 5), 1 abierta (cuenta `+0x34` hasta 0 y pasa a 2), 2 se cierra (gira hacia la cerrada; al llegar, 3), 3 cerrada. Solo se ve en los que tienen gráfico (el búnker `PBUNK01`, la cárcel `PCARC01`); la macro `CASA` no tiene.
- **Mensajes** (`FUN_004efd50`):
  - `MSG_ACTUASOBRE`: sin `CARCEL`, contesta `MSG_SOY_UNA_CASA` al que la toca;
  - `MSGA_CASA_GET_IN` / `FORCE_IN` / `EXEC_IN` (`FUN_004eeb70`): abierta, la mantiene 5 ticks más; cerrada o cerrándose, empieza a abrirla;
  - `MSGA_CASA_GET_OUT` / `FORCE_OUT` (`FUN_004ef690`): abierta (o forzada), pone al bicho en `XYZSALIDA`, para su motor y le manda `MSGA_PUEDO_SALIR`; cerrada, empieza a abrirla;
  - `MSGA_GET_ENTRADA_CASA`: `XYZENTRADA`.
- `ClassAcCarcelAbierta` (vtable `0x6ebea8`, mensajes `FUN_004ee550`) es otra clase: su habitáculo es el de tipo `0x40`, con `MSGA_GET_PUNTOESTANCIA`. Es en esos habitáculos, no en las casas, donde actúa `MSGA_PUEDO_SALIR` (`FUN_00538790`).

### 1.2 Quién entra: `ClassAcUsaHabitaculo` (mensajes `FUN_0053a4c0`, tick `FUN_0053a3b0`)

- `MSG_SOY_UNA_CASA` → `MSGA_ENTRAR_HABITACULO` (`ClassBichoAliado`, [objetos.md §1.2](objetos.md#12-el-comando-reparte-por-lo-que-dice-ser-el-objeto-obs)).
- La plaza (`FUN_00538b20`, la misma para comandos y soldados): con plazas libres, para el tipo `0x200`, la primera libre desde la 0 (`FUN_00536df0`), sin mirar habilidades.
- `MSGA_POS_SUBIDA` (`FUN_005392e0`) de un habitáculo que no es un vehículo: la `ENTRADA` de su plaza 0, es decir, `XYZENTRADA`.
- Al tocarla de camino (`MSGA_COLISION_DINAMICA`): a una casa le manda `MSGA_CASA_GET_IN`, pasa al estado 3 y cuenta `+0x64` = 5; en el estado 3 (`FUN_00538c00`) baja la cuenta cada tick y, al llegar a 0, **entra** (`FUN_00538530`, lo mismo que en un vehículo: `bicho+0x138` = la casa, fuera de las listas de colisión y de la vista, oculto).
- **Salir** (`MSGA_PUEDO_BAJAR` → `FUN_0053a470`): en una casa (`+0x6c`), `FUN_005377f0`: si encuentra el sector de la `SALIDA` de su plaza, pone allí al bicho, manda `MSGA_CASA_GET_OUT` a la casa y `PARAR` a su motor, y pasa al estado 4 con `+0x64` = 5; en el estado 4 (`FUN_00538c30`), al acabar la cuenta, **sale** (`FUN_005388a0`: libera la plaza, vuelve a las listas y se enseña). Si no hay sector, no sale.

Todos los comandos de `MAPA0000` y `MAPA0001` tienen `acUsaHab` y `auUsarVehiculo` (bit 8): todos pueden entrar en una casa.

### 1.3 Las casas de las dos misiones

| Misión | Casa | Tipo | `.LISTAS` | ¿Se entra? |
| --- | --- | --- | --- | --- |
| 1 | `ALBERGUE01`, `ALBERGUE02`, `ALBERGUE03` | `0x200` | con `SELE` | sí |
| 2 | `ALBERGUE01`, `03`, `04`, `06`, `ALBERGUE_CASETA` | `0x200` | con `SELE` | sí |
| 2 | `BUNKER` | `0x100` (6 soldados) | sin `SELE` | no |
| 2 | `CARCEL_INT`, `CARCEL_EXT` | `0x80` | con `SELE` | no (sin presos) |
| 2 | `CASA_CARCEL` | `0x200` | sin `SELE` | no se toca |

`SELE` es la lista de selección: lo que no está en ella no se toca con el ratón ([navegacion.md](navegacion.md#qué-hay-bajo-el-toque-observado)). Se toca en su `.BOXSELECCIONREL` alrededor de su punto, como el camión: la de `ALBERGUE03` es `[ -15 -45 31 50 ]`, la puerta de la casa de junto a la garita.

## 2. En el port

- **Entrar.** Un toque sin verbo sobre una casa en la que se puede entrar (tipo `0x200`, en pie y con plaza libre) es, para cada comando seleccionado que puede (vivo, a pie, sin verbo en marcha, con `acUsaHab` y el bit 8 de uso), la orden `use` sobre ella, la misma que con un vehículo: dice `MV`, anda hasta `XYZENTRADA`, se para **5 ticks** (la puerta) y entra. Si el camino acaba lejos de la entrada, dice `NM`. Los demás seleccionados van al punto.
- **La marca.** El toque deja la mano del cursor de usar (`USAR`, `C_USAR1`/`C_USAR2`) en lugar de la marca de destino hasta que han entrado o se cancela, como con la balsa, el camión y el barril.
- **Dentro**: no se pinta, no se le ve, no choca, no deja pisadas ni rastro, y no le llegan tiros ni explosiones; muere si cae su casa. Se selecciona por su retrato; los toques en el mapa no le hacen nada. Las 20 plazas valen para todos: tampoco entra el soldado de una patrulla en una casa llena.
- **Salir.** Su pila es solo el verbo **nuestro** `CASA` (id −3, rango 0, inmediato, de `auUsarVehiculo`), con el icono de la casa de junto a la garita de la misión 1 (**nuestro**: `CASA0000`–`CASA0003` de `BMPS/MAP/FASE0000.WAD`, compuestas como en el mapa). Con varios seleccionados, sale solo si están todos en la misma casa, y los saca a todos. Tocarlo: si la `XYZSALIDA` cae en un sector, se le pone allí, espera **5 ticks** (aún dentro) y sale; si no, dice `IM` y se queda. Es la política de `BARCA` y `CAMION`.
- **No está**: la puerta girando (ninguna casa en la que se entra tiene gráfico), los presos de la cárcel, los soldados que regenera el cuartel, `MSGA_ESCUPE_ALIADOS` ni la mano sobre la casa (en el original, `MSG_ACTUASOBRE` con la mano también entra; aquí se entra con el toque, como en los vehículos).

### En el código

- [houses.ts](../../src/sim/world/houses.ts): `HouseInit.type` (`HOUSE_TYPE`), `HOUSE_SEATS`, `HOUSE_DOOR`; `canUse` ([use.ts](../../src/sim/world/verbs/use.ts)) acepta una casa (`canEnter`); `startUse` y `stepHouse` llevan al comando a la entrada y lo meten (`enterHouse`, que comparte `linkEnter`, de [links.ts](../../src/sim/world/vehicles/links.ts), con las patrullas); el verbo `CASA` pasa por `stepExit` ([exits.ts](../../src/sim/world/vehicles/exits.ts)) → `stepHouseExit`, que lo saca (`leaveHouse`, que comparte `linkLeave`). `Kit.aboard.element` es el vehículo o la casa.
- [verbs.ts](../../src/sim/verbs.ts): el verbo `CASA` y la pila de quien está dentro.
- [missionWorld.ts](../../src/engine/game/missionWorld.ts): `missionHouses` y su tipo (`houseType`).
- [unitPick.ts](../../src/engine/game/unitPick.ts): `housePicks` (las que están en `SELE` y tienen caja), `houseBox` y `elementAt`, que con un objeto y una casa bajo el dedo toma el de más delante; [gameSession.ts](../../src/engine/game/gameSession.ts) da la orden `use` con la marca `USAR`.
- El icono: la receta `IT_CASA` de [verb-icons.json](../../tools/verb-icons.json), con sus `parts`, que [verbIcons.ts](../../tools/verbIcons.ts) compone (`compose`) antes de recortar.
- Pruebas: [worldHouse.spec.ts](../../src/sim/__tests__/worldHouse.spec.ts), [unitPick.spec.ts](../../src/engine/game/__tests__/unitPick.spec.ts) y [verbIcons.spec.ts](../../tools/__tests__/verbIcons.spec.ts).
