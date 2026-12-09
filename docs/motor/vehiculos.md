# Vehículos (la lancha patrullera)

Cómo se mueven en el original los vehículos que conducen solos. De momento, la lancha alemana de MAPA0001 (`LANCHA`, gráfico `LANCHON`); las de MAPA0002 y MAPA0005 usan el mismo motor, la misma vista y las mismas acciones. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo.

## La lancha en el MIS

```
.VOLCOLISION [ POLY [ .H 4 .VERT [ [ 240 40 ] [ -60 40 ] [ -60 -40 ] [ 240 -40 ] ] ] ]
.ORGANOS [ .VISTA [ Vista01 [ .ALT 150 .MOD 300 .ANG 70 .CABEZA 0 .PASO 90 ] ]
           .MOTOR [ MotorLancha [ .VELMAX 4 .ACBASE 1 .SOBREAGUA 1 .WAV CAMN ] ] ]
.ACCIONES [ acLVigilar (500) · acclancha (400) · acPatrulla (300, LOOP, .VEL 4) · AcPSTail (200) · acTorreta ]
```

- El punto del bicho está cerca de la **popa**: el casco va de −60 a 240 por delante. Desde ahí sale el cono (lo confirma una captura del juego).
- Su ruta empieza y acaba fuera de pantalla, abajo (`.ESPERA 1200` en el primer punto), sube el río hasta su extremo, que también está fuera de pantalla por la izquierda (x negativa, en sectores `deepWater` del SEC), espera 1200 ticks y vuelve.
- `LANCHON.ANM` tiene una secuencia `LANCHA` de un frame con **dos direcciones**: `LNCH0002` (proa río abajo) y `LNCH0004` (proa río arriba). No hay rotación libre.

## El motor (`MotorVehiculo`, observado)

`MotorLancha` crea un `MotorVehiculoLancha` (vtable `0x6df24c`). Hereda casi todo de `MotorVehiculo` (vtable `0x6df0c4`), el motor común de los vehículos; solo redefine los métodos 0, 2, 8, 36 y 37.

- **Lector común** (método 1, `FUN_004587b0`): `VELMAX` → `motor+0xb4`; `WAV` → el sonido (`FUN_005d72c0`); `CLASE` → `+0x94` (`ETEREO` 0 … `CONSTRUCCION` 5). `ACBASE` y `SOBREAGUA` no los lee este lector.
- **Mensajes** (método 3, `0x45aa10`): `MSGO_MOTOR_GOTO` → método 20, `MSGO_MOTOR_SETVEL` → método 17, los dos solo si la prioridad del que los manda es ≥ `motor+0x54`.
- **Ir a un punto** (método 20, `FUN_004582e0`): si el punto es otro (a más de 1e−6, al cuadrado) o no tenía ninguno: punto en `+0x60`, velocidad `+0x58` = `VELMAX`, rumbo hacia él en `+0x5c` y estado `+0xb8` = 2 (adelante) o 3 (atrás, si el método 36 lo dice). El mismo punto otra vez no cambia nada: parado, sigue parado.
- **Atrás** (método 36 de la lancha, `FUN_00458d30`): el punto a más de **135°** del rumbo y a menos de **3 radios**.
- **Velocidad** (método 17, `FUN_00457db0`): `+0x58` = la que llega.
- **Tick** (método 16, `FUN_00458440`): en los estados 2 y 3, si `d² < v² + motor+0x98` (con `v` = `+0x58`) manda **`MSGA_MOTOR_PUNTOALCANZADO`** con el punto y se para (`FUN_00457cb0(0)`). Si no, llama al método 37. `motor+0x98` es una tolerancia que solo pone `MSGO_MOTOR_SETPRECISION` (método 15, `0x457e40`, `r²`); nadie se la manda a la lancha, así que vale 0 (constructor, `0x45562a`).
- **Conducir** (método 37 de la lancha, `FUN_00458e10`): ángulo = `atan2(punto − posición)` − rumbo, a [−180, 180) (`FUN_00458c70`), y velocidad `+0x58`; marcha atrás, la velocidad en negativo y el ángulo + 180. Se lo da al simulador con `FUN_0045e960`.
- **Rendirse** (dentro del tick): si alguno de los dos bytes de contactos (`+0x4c`, `+0x50`) tiene más de 2 bits (`FUN_0045a510`), el punto pasa a ser la posición del bicho y `+0x9c = 1`: al pararse manda `MSGA_MOTOR_DESTINOINALCANZABLE` en lugar de `PUNTOALCANZADO`.

`acPatrulla` le manda cada tick el punto y la velocidad del tramo (`FUN_005163f0`), y solo acaba el tramo con `PUNTOALCANZADO` ([patrullas.md](patrullas.md)). Su tick (`FUN_00518960`) y sus mensajes (`FUN_00517cd0`) no tienen otra regla de llegada.

## El simulador (`SimLancha`, observado)

Lo crea el método 2 (`FUN_00458ba0` → constructor `FUN_0045edc0`, vtable `0x6dfc8c`) con el radio del cuerpo, `bicho+0x54`: la forma de `.VOLCOLISION` que lee `FUN_005aa7a0` en `bicho+0x50`. Para un polígono el radio es su vértice más lejano del punto (`FUN_0061df30`): **243,3** en la lancha. `.VOLCOLISION` se lee antes que `.ORGANOS` (`FUN_0055e280`).

| Campo | Valor | Qué es |
| --- | --- | --- |
| `sim+0xb4` | radio | velocidad máxima pedida (de hecho, sin límite) |
| `sim+0xc0` | **50** | timón máximo pedido, grados |
| `sim+0xc4` | **22,5** | lo más que gira el timón en un tick |
| `sim+0xc8` | radio / 4 | batalla `L` (60,8 en la lancha) |

- **Petición** (`FUN_0045e960`): timón pedido `+0xcc` = el ángulo, recortado a ±50; velocidad pedida `+0xd0`.
- **Tick** (método 9, `FUN_0045eba0`): la velocidad es la pedida **sin aceleración** (`+0xb8 = +0xd0`) y la pedida vuelve a 0: si nadie pide, se para. El timón (`+0xbc`) va hacia el pedido, **22,5° por tick** como mucho.
- **Paso** (método 15, `FUN_0045efd0` → `FUN_0045ea80`): una bicicleta de batalla `L`, con `δ` = timón y `v` = velocidad. Gira `ω = v·sin δ·cos δ / L` (grados) y avanza `v·cos² δ` en la dirección `rumbo + ω/2`. Con `δ` = 50°, gira 1,88° por tick con un radio de 51. A eso se suma una deriva (`sim+0x90`, `+0x94`, al 90 %, `FUN_00434fb0`) que en la lancha es 0.
- El simulador devuelve todas las fases de la física (`0xff`, método 4): el casco choca con las paredes del SEC, los obstáculos y los demás bichos, con su parachoques (`ParachoquesDuroLancha`).

## La vista: `acLVigilar` (observado)

`ClassAcLVigilar` (vtable `0x6edd6c`; tick `FUN_0050ebe0`; constructor `FUN_0050e8f0`, que deja el ángulo en 0) no lee nada del MIS salvo el carisma. En calma (`+0x28 = 0`, `FUN_0050e350`) suma **15°** cada tick (el double de `0x6de000`), lo lleva a [0, 360) y se lo manda a la vista con **`MSGO_VISTA_SETANGCABEZA`** (id `0x13ae`). La vista lo toma como objetivo de la cabeza y vuelve al rango base (`FUN_005b7730`); con `.PASO 90` la cabeza lo sigue sin retraso. **El cono da una vuelta entera cada 24 ticks (1,2 s)**, con rango 600 y apertura 70°. Con un enemigo a la vista (`+0x28 = 1`) lo sigue; eso es detección.

`acclancha` (`ClassAcCLancha`, vtable `0x6ec8c8`; tick `FUN_004f8050`, mensajes `FUN_004f81c0`) no hace nada en calma: con `MSGA_ENEMIGO_VISTO` se queda con el enemigo, y al perderlo manda `MSGA_VIGILAR_ON` y `MSGA_PATRULLA_UNPAUSE`. Es la reacción, para cuando haya detección.

## En el port

- [vehicle.ts](../../src/sim/vehicle.ts): el motor común y `SimLancha` (`vehicleGoTo`, `vehicleSetSpeed`, `vehicleStop`, `stepVehicle`). `vehicleKind` dice qué `.MOTOR` está modelado: solo `MotorLancha`.
- [world.ts](../../src/sim/world.ts): un `Unit` con `vehicle` conduce con su motor en lugar de andar, en cualquier sector (no se le lleva a tierra), con su propia secuencia (`LANCHA`). Las órdenes `moveTo` son `GOTO` + `SETVEL`; `stop` y `face`, parar. `World.arrivedAt` es el `PUNTOALCANZADO` de cada motor: el de la lancha y el de los que andan, que [patrol.ts](../../src/sim/patrol.ts) usa para acabar el tramo.
- [watch.ts](../../src/sim/watch.ts): `stepLookout`, `acLVigilar`.
- [missionWorld.ts](../../src/engine/game/missionWorld.ts): `isVehicle` (un elemento con un `.MOTOR` modelado) lo mete con los personajes. Se simula y se dibuja en vivo, ordenado con su polígono girado por su rumbo (`LiveUnitView`, `footprint`).
- Lectura del MIS en [entities.ts](../../src/formats/entities.ts): `entityMotor`, `shapeRadius` y `hasLookout`.

Supuestos:

- El tick del simulador va después del del motor, en el mismo tick del juego.
- Sin `.VELMAX`, la velocidad de un punto nuevo es 0: no se ha leído el valor del constructor.
- Una orden de girar (`face`) solo lo para: no se ha leído qué hace este motor con `MSGO_MOTOR_SETANG`.

## Pendiente

1. **Choques del casco (la vuelta de la lancha).** En el port el casco no choca con nada. Con el motor y el simulador tal cual, la lancha llega en su tick a los puntos 0 a 5 (1, 1342, 1704, 1808, 1858 y 1907). Pero el giro del 5 (−609, 712) al 6 (−443, 846) es de unos 125°: pasa a unos 10 del punto (tiene que estar a menos de 4) y, con su radio de giro de 51, se queda dando vueltas a su alrededor sin llegar. En el juego vuelve río abajo (comprobado con una captura). En la primera vuelta, en el tick 2052, las esquinas del casco salen de la malla: el casco choca con el final del río. Ese choque es lo que en el juego la saca del bucle; en el port lo atraviesa. Hay que leer y portar la física del casco:
   - el parachoques `ParachoquesDuroLancha` (vtable `0x6dfc48`) y los métodos 17 y 19 de `SimLancha` (`FUN_0045ef30`, `FUN_0045ec90`, que pone `sim+0xd4` en un contacto, y entonces el paso no recalcula el giro);
   - las fases de la física para un polígono contra las paredes del SEC ([obstaculos-choq.md](obstaculos-choq.md) cubre las del peatón);
   - los bytes de contactos del motor (`+0x4c`, `+0x50`) y la rendición.

   Sirve también para los demás vehículos. Hasta entonces la lancha sube, gira en el extremo de arriba (fuera de pantalla) y no vuelve, y los tests de rutas la dejan fuera.
2. **El sonido de la lancha.** `.WAV CAMN` del motor, que el lector común manda a `FUN_005d72c0`. Falta leer cómo suena: si en bucle mientras se mueve, si por distancia, y su código en la tabla de efectos (`0x770c00`), y copiarlo con `pnpm convert:audio` ([voces.md](voces.md) y [effects.ts](../../src/audio/effects.ts) tienen los del buzo y el señuelo).
3. **Tocar la lancha no enseña su cono.** El toque se lleva siempre al suelo. Antes de llevarlo al suelo hay que mirar si en el punto tocado hay algo sobre lo que actuar (un bicho, un objeto) y solo si no, derivarlo al suelo. Hoy `unitAt` ([unitPick.ts](../../src/engine/game/unitPick.ts)) solo acepta un rectángulo de ±12 px y 44 px de alto alrededor del punto del bicho, que en la lancha está en la popa, mientras su sprite mide 231 px: tocando el casco no se la encuentra. Habría que buscar por lo que se dibuja (el sprite o el volumen de cada bicho) antes de mapear al suelo.
4. Lo demás de la lancha: la estela (`AcPSTail`, partículas con `.FIXEDANGLES` por rumbo), la torreta (`acTorreta`, ataque), la reacción de `acclancha`, `.TILES 2` del gráfico (el sprite partido en dos para el orden de dibujado) y la clave `.PUERTA` de los puntos de su ruta.
5. Los otros motores de vehículo (`MotorAuto`, `MotorTanque`…) y los vehículos con piloto: el camión de MAPA0001 (`.PILOTO COND_CAMION`), que empieza fuera del mapa, se queda cocido y su conductor se pinta de pie en su sitio.
