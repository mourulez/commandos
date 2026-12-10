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
- **Constructores**: `MotorVehiculo` (`FUN_00458100`) deja la tolerancia `+0x98` en **64** y `VELMAX` (`+0xb4`) en **5**; `MotorVehiculoLancha` (`FUN_00459020`) lo llama y pone la tolerancia en **256**.
- **Ir a un punto** (método 20, `FUN_004582e0`): compara el punto con el **objetivo** (`+0xa4`). Si tiene objetivo (`+0xa0`) y es el mismo (a menos de 1e−6, al cuadrado), no cambia nada: parado, sigue parado. Si no: objetivo `+0xa4` y punto al que va `+0x60` = el punto, velocidad `+0x58` = `VELMAX`, `+0x9c` (rendido) = 0, `+0xa0` = 1 y estado `+0xb8` = 2 (adelante) o 3 (atrás, si el método 36 lo dice).
- **Parar** (método 23, `FUN_00457e10`, `MSGO_MOTOR_PARAR`): `+0xa0` = 0 y, si se movía, se para. Después, el mismo punto lo vuelve a arrancar.
- **Atrás** (método 36 de la lancha, `FUN_00458d30`): el punto a más de **135°** del rumbo y a menos de **3 radios**.
- **Velocidad** (método 17, `FUN_00457db0`): `+0x58` = la que llega.
- **Tick** (método 16, `FUN_00458440`): sin objetivo (`+0xa0` = 0), si se movía, se para y no hace nada más. En los estados 2 y 3, si `d² < v² + motor+0x98` (con `v` = `+0x58`), manda **`MSGA_MOTOR_PUNTOALCANZADO`** con el punto (salvo rendido) y se para (`FUN_00457cb0(0)`). Si no, llama al método 37. La tolerancia `+0x98` es la del constructor (256 en la lancha: llega a menos de √(16 + 256) ≈ 16,5) o la que ponga `MSGO_MOTOR_SETPRECISION` (método 15, `0x457e40`, `r²`), que nadie le manda a la lancha.
- **Conducir** (método 37 de la lancha, `FUN_00458e10`): ángulo = `atan2(punto − posición)` − rumbo, a [−180, 180) (`FUN_00458c70`), y velocidad `+0x58`; marcha atrás, la velocidad en negativo y el ángulo + 180. Se lo da al simulador con `FUN_0045e960`.
- **Rendirse** (dentro del tick, con objetivo): si alguno de los dos bytes de vueltas atrás (`+0x4c`, `+0x50`) tiene más de 2 bits (`FUN_0045a510`), el punto al que va pasa a ser la posición del bicho y `+0x9c = 1`. Al pararse (`FUN_00457cb0`), con objetivo y rendido, manda **`MSGA_MOTOR_DESTINOINALCANZABLE`** con el objetivo, en lugar de `PUNTOALCANZADO`.
- **Vueltas atrás.** El método 28 (`FUN_0045b990`), al empezar el tick del simulador (`SimBichoBase` método 9, `FUN_00435980`), corre la historia: la pose de antes ← la última ← la de ahora, ángulos incluidos. El método 29 (`FUN_0045b9f0`), al acabarlo (método 10), mete un bit en cada byte: `+0x4c`, si el desplazamiento de este tick y el del anterior multiplican (producto escalar) menos de **−0,1** (`0x6df810`); `+0x50`, lo mismo con los giros. Los ángulos son los del bicho, ya en [0, 360) (`FUN_00616ef0` → `FUN_00616e70`): pasar por 0° cuenta como girar al revés. El aviso de atasco del motor (método 30) en los vehículos es `ret 4`.
- Ni `acPatrulla` (`FUN_00517cd0`) ni ninguna otra acción de la lancha atiende `DESTINOINALCANZABLE`: una lancha rendida se queda parada.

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
- **Paso** (método 15, `FUN_0045efd0` → `FUN_0045ea80`): una bicicleta de batalla `L`, con `δ` = timón y `v` = velocidad. Gira `ω = v·sin δ·cos δ / L` (grados) y avanza `v·cos² δ` en la dirección `rumbo + ω/2`. Con `δ` = 50°, gira 1,88° por tick con un radio de 51.
- **Inercia.** El constructor de la base (`FUN_00436130`) apunta `sim+0x8c` a las inercias (`sim+0x3c`, `ISimInercias`) y `sim+0x88` al paso (`sim+0x78`). El método 15 pone el paso a 0, deja el desplazamiento de la bicicleta en las inercias (`+0x2c…`, el giro en `+0x38`) y `FUN_00435110` → `FUN_00437d00` hace el paso de él: sin fuerzas, el mismo desplazamiento si mide más de 0,01, y si no, 0. Después, `FUN_00434fb0(paso, 0,1)`: si `sim+0xa0` = 0, el paso es **0,9 · el del tick anterior (`sim+0x90`, `+0x94`) + 0,1 · el nuevo**. El método 10 (`FUN_00435d80`) copia el paso que dejó la física en `+0x90…` y pone `+0xa0` = 0; `+0xa0` = 1 solo lo pone el método 21 (otro cuerpo lo empuja) y `0x434fa0`, que nadie llama. Así la lancha arranca y frena poco a poco (la mitad de la velocidad en 7 ticks) y sigue a la deriva sin nadie que pida.
- **Tocar tierra.** Con `sim+0xd4` puesto, el paso no recalcula el giro y vuelve a poner `+0xd4` a 0. El giro es entonces una variable local de `FUN_0045efd0` (`esp+0x10`) que la función nunca escribe; justo antes, el método 13 (`0x435100`) ha hecho `push 0xf` en esa misma casilla, así que el giro son los bits del entero 15 como float, unos 2·10⁻⁴⁴ grados: **no gira** (deducido de la pila).
- El simulador devuelve todas las fases de la física (`0xff`, método 4). El método 16 (`0x45ec80`) es `ret`: el paso no se recorta.

## El casco contra las paredes (observado)

La física de cada bicho (`FUN_004406a0`) es la misma para todos ([obstaculos-choq.md](obstaculos-choq.md)): métodos 9, 13, 15 y 14 del simulador, y `FUN_00440430` lo mueve. Ahí prueba hasta 3 veces `pose + paso` (con el ángulo) con `FUN_00440270`, que corre las fases por bit: 1, el centro cruza sectores; 2, alturas; 4, paredes con el cuerpo (`FUN_0043d3d0`); 8, CHOQ; `0x10`, los demás bichos. Si un intento vale, se queda con la pose y el paso corregido; si ninguno, prueba la pose actual y, si vale, llama al método 12 (bloqueado). Lo propio de la lancha:

- **Fase 1, el centro.** `SimLancha` método 17 (`FUN_0045ef30`): el centro entra en cualquier sector sin flag 4.
- **Fase 4, el casco.** La misma búsqueda en anchura que para el peatón, con el contacto de `FUN_0043a460` para un polígono (forma 4). La arista se lleva al marco del casco (girada −ángulo, factor 0,017453292) y se corta con cada lado del casco por orden (el anterior es el último vértice, luego el 0…), con `FUN_00437540` (cruce estricto de segmentos). Si cruza un lado entre 0,2 y 0,8 de su largo, el contacto es ese **lado** (tipo 4, con sus dos vértices); antes de 0,2, el **vértice** de su principio, y después de 0,8, el de su final (tipo 3). Si no cruza ninguno y los dos extremos de la arista quedan estrictamente dentro de todos los lados, la arista está **dentro** del casco (tipo 1).
- **Parachoques** (`ParachoquesDuroLancha`, vtable `0x6dfc48`, método 3 `FUN_0045ed50`): frena (3) en toda arista salvo la que da a un vecino sin flag 4 y de tipo 1 o 3 (agua), sin mirar alturas. Sus métodos 4 y 5 devuelven 3, y el 6, 1. En la primera pasada avisa al método 19 de su simulador de cada arista tocada.
- **Método 19** (`FUN_0045ec90`): si el sector de la arista o el de detrás no es agua (tipos 1 y 3), pone `sim+0xd4` = 1 (tocar tierra) y sigue con el de la base (`0x435180`).
- **Corrección** (`FUN_0043c720`, `n` la normal de la arista hacia dentro, `p` su primer vértice):
  - dentro (1): el paso es 0;
  - vértice `V` (3), con el centro `C`: palanca = `n.x(V.y − C.y) − n.y(V.x − C.x)`. Si pasa de 0,01 y el paso entra en la pared (`n·paso` < 0): si no giraba (|giro| < 0,01), pierde la mitad de lo que entra; y si `|(n·paso) / palanca · 57,29578|` < 15, ese es el giro. Siempre, el paso suma `0,25·n`;
  - lado `A–B` (4): si el más adelantado de los dos queda a menos de 0,25 de la pared, el paso entra en ella lo que falta; después, la parte del paso a lo largo de `n` es como poco 1, el giro 0 y, si esa parte era menor de 0,15 en valor absoluto, suma otra vez la mitad de su parte a lo largo de la pared.

  La fase falla y se reintenta con el paso corregido.

## El sonido del motor (observado)

El lector común (método 1, `FUN_004587b0`) pasa el código de `.WAV` (`CAMN` en la lancha, y también en el camión y el coche de `CAMION.MAC` y `COCHE_V.MAC`) a `FUN_005d72c0`, que lo guarda en el objeto de sonido del motor (`motor+0x6c`, su código en `+0x18`). En la tabla de efectos (`0x770c00`), `CAMN` es `CAMION.WAV`, «vehicu: camión en marcha». El constructor de `MotorVehiculo` crea ese objeto a **0,75** y apagado.

- **Cada tick** (método 16, al final): pone el sonido en la posición del bicho (`FUN_005d7300`, que lo hace posicional) y llama al método 38. Antes, el estado deja en `motor+0x1c` el bit 2: puesto en los estados 2 y 3 (adelante y atrás), quitado en el 0, también en el tick en que llega al punto y se para. Si se para por no tener objetivo, el tick acaba ahí sin el método 38.
- **Método 38** (`FUN_00457f10`), común a todos los motores de vehículo salvo la balsa (`MotorVehiculoAuto`, `Ciclo`, `Lancha`, `Sub` y `Tanque` lo heredan):
  - con el bit 2: volumen **0,75** (el float de `0x6dc8b8`), o 0 si `motor+0x20` ≤ 2; se enciende (`FUN_005d8570(1)`) y `motor+0x8c` = 8;
  - sin él: `motor+0x8c` se queda en 8 como mucho. Si `motor+0x20` > 2 y queda al menos 1, le resta 1 y el volumen es `+0x8c · 0,75 · 0,125`: se apaga poco a poco en **8 ticks**. Si no, `+0x8c` = 0 y se apaga (`FUN_005d8570(0)`).
- `motor+0x20` es la cuenta de ticks del órgano: `OrganoMotor` método 4 (`FUN_0045b5a0`) le suma 1 después de cada tick del motor. Los tres primeros ticks suena a volumen 0.
- Sin `.WAV`, el objeto no tiene código y `FUN_005d8570(1)` no hace nada: no suena.

Lo demás (la atenuación con la distancia y el panorama) es lo de todos los sonidos unidos ([voces.md](voces.md#efectos)). En MAPA0001 la lancha suena del tick 1203 al 2078 (sube y llega al punto 7, más los 8 ticks del final), calla mientras espera, y del 3272 al 4339.

## La estela: `AcPSTail` (observado)

```
AcPSTail [ .CARISMA 200 .NAMEVOL BASE .NPARTICLES 800
  .FIXEDANGLES [ [-15 15 40] [15 45 45] [45 75 50] [-75 105 110] [105 135 115] [135 165 120]
                 [165 195 240] [195 225 245] [225 255 250] [255 285 -70] [285 315 -65] [315 345 -60] ]
  .MANGUERAS [ [ .POS [-35 30] .WIDTH 3 .HEIGHT 3 .ANG 0 .FORCEMOD 1.0 .FORCEANG 135.0 .COLOR [0 127 127] ]
               [ .POS [-40 -15] .WIDTH 3 .HEIGHT 3 .ANG 0 .FORCEMOD 1.0 .FORCEANG -135.0 .COLOR [0 127 127] ] ] ]
```

La misma acción va en `ZODIAC*.MAC`, `BARMAD.MAC` y las lanchas de MAPA0002 y MAPA0005. `ClassAcPSTail` (vtable `0x6ee838`, constructor `FUN_005224b0`) es la acción; las partículas son un `ClassWaterTail` (vtable `0x6e25a8`, constructor `FUN_00485c40`, base `ClassPSystem`).

**Lectura** (método 1, `FUN_00521c00`). Cada clave que falta se lee del texto por defecto de `0x6ef138`: `.NPARTICLES 1000`, 24 `.FIXEDANGLES` de 15° y tres mangueras.

- `.NAMEVOL` (`BASE`) es el elemento del VOL que dibuja las partículas: el sistema se registra en él (`FUN_0057c110`, hasta 10 elementos con 10 sistemas cada uno) y su dibujo lo llama.
- `.PARTICLELIFE`, si está, va a `+0x48`; si no, la vida es **50** ticks.
- Cada entrada de `.FIXEDANGLES` es `[desde hasta ángulo]`, y los tres pasan por `FUN_004e5750`: a un negativo se le suma 360 una vez, y luego los grados enteros van módulo 360 (el `%` de C). `[-15 15 40]` queda `[345 15 40]` y `[-75 105 110]`, `[285 105 110]`.
- Cada manguera (`FUN_004807f0`, 0x58 bytes) guarda `.POS` en polar (radio en `+0xc`, ángulo en grados en `+0x10`), `.FORCEMOD` (`+0x1c`), `.FORCEANG` (`+0x20`) y una rampa de 16 colores RGB565 (`FUN_0047fe20`): del `.COLOR` hasta medio camino del blanco en 8 pasos de (255,9 − c)/16, truncando cada canal, y vuelta atrás (`rampa[16 − i] = rampa[i]`). `.WIDTH`, `.HEIGHT` y `.ANG` se leen pero estas partículas no los usan.
- El sistema (`FUN_00485c40`, `FUN_00485020`, `FUN_00485a80`) empieza con todas las partículas libres. La de índice par tiene una parte de la fuerza de 0,4 + 0,5·s, con s = (i/100)·1/(n·100) + (i % 100)/100; la de índice impar, 0,4. Su cuadro de color empieza en un contador global de partículas creadas (`0x77c8e4`) más 1.
- **La caja** (`FUN_00485350`) es ±(alcance de las mangueras + 150) alrededor del emisor. Los extremos de las mangueras empiezan en 0, pero la última manguera los sobrescribe todos (el código la trata como la primera). En la lancha la caja sale ±190 × ±165, cuando con los extremos reales sería ±190 × ±180.

**Cada tick** (método 3, `FUN_005225a0`), si está encendida (estado 2):

1. El sistema se actualiza (`FUN_00485180`). Si el emisor no se ha movido desde la última actualización, el sistema está quieto. Si se ha movido, la caja lo sigue y el sistema está en marcha. Si todas las partículas están libres y está en marcha, la 0 se marca viva sin salir: así el dibujo ve el sistema. Solo si se dibujó el frame anterior se recorren las partículas, en orden (`FUN_004860d0` → `FUN_00485bb0`):
   - **libre:** si está en marcha y en este tick han salido menos de **5**, sale;
   - **viva:** un tick más de edad (`FUN_00485810`). Muere si llega a su vida o si su posición (en 1/256 de píxel) sale de la caja. Al morir, sale otra vez si está en marcha y quedan salidas en el tick; si no, queda libre. Después se mueve (`FUN_0047c830`): la posición suma la velocidad, y su cuadro de color sube 1.
2. Si el bicho no está en un habitáculo (`bicho+0x138`) y su sector es de agua profunda (`*(bicho+0xe4)` = 3):
   - el emisor pasa a ser su punto proyectado a píxeles enteros del mapa (`FUN_0051f4e0`, como las pisadas);
   - el ángulo del sistema pasa a ser el de la primera entrada de `.FIXEDANGLES`, en el orden escrito, que contiene el del bicho (`bicho+0x44`, `FUN_00521a50`). Un rango `[a b)` con `a < b` y, si no, `≥ a` o `< b`. Si ninguna lo contiene, se queda el del bicho, plegado. En la lancha `[285 105 110]` va antes que `[285 315 -65]` y `[315 345 -60]`, que no se usan nunca: de 285° a 345° el ángulo es 110.
3. El empujón del gráfico (`graphic+4`, `+8`) pasa a ser la velocidad del sistema. Solo lo suman la corriente que arrastra la balsa (`0x45d9d0`) y `0x53b800`: en la lancha es 0.

**Al salir** (`FUN_00485510`) la partícula toma la manguera siguiente, en rueda. Cada vuelta de la rueda sube un paso del abanico, módulo **60**. Sale en el emisor más el `.POS` de la manguera girado por el ángulo del sistema, con la altura multiplicada por **0,64** (`0x6e21c8`). Su velocidad es su parte de la fuerza × `.FORCEMOD`, hacia el ángulo del sistema + `.FORCEANG` ± el paso del abanico (+ si es impar, − si es par), más la velocidad del sistema. Su edad vuelve a 0, pero el cuadro de color no.

**El dibujo** (método 2, `FUN_00485260`) solo pasa si hay alguna partícula viva y la caja se ve en pantalla. Si el frame anterior no se dibujó, primero libera todas las partículas, sin contarlas: el contador de libres se queda uno por debajo para siempre. Con el tipo de dibujo 4 (`FUN_004867b0`), cada partícula viva es un **cuadrado opaco de 2 × 2** píxeles desde su píxel, con el color de su manguera para su cuadro (`rampa[cuadro & 15]`, el RGB565 repetido en las dos mitades del dword).

**Los mensajes** (método 4, `FUN_005227a0`):

- `MSGA_BURBUJAS_OFF` o `MSGA_ENTRADAENCONTENEDOR` la apagan (estado 1), y el sistema deja de soltar. Apagada, manda `MSGA_BURBUJAS_REALEND` al bicho cuando ya no queda nada que dibujar.
- `MSGA_BURBUJAS_ON` o `MSGA_SALIDADECONTENEDOR` la vuelven a encender.
- `MSGA_ARGG` la termina.

Nadie manda `BURBUJAS_ON`.

En MAPA0001 la lancha no suelta nada mientras espera. Se mueve en el tick 1203; la estela lo ve en el 1204 y desde ahí salen 5 por tick, 250 vivas como mucho. Quedan detrás, en dos regueros que se abren desde la popa.

## La vista: `acLVigilar` (observado)

`ClassAcLVigilar` (vtable `0x6edd6c`; tick `FUN_0050ebe0`; constructor `FUN_0050e8f0`, que deja el ángulo en 0) no lee nada del MIS salvo el carisma. En calma (`+0x28 = 0`, `FUN_0050e350`) suma **15°** cada tick (el double de `0x6de000`), lo lleva a [0, 360) y se lo manda a la vista con **`MSGO_VISTA_SETANGCABEZA`** (id `0x13ae`). La vista lo toma como objetivo de la cabeza y vuelve al rango base (`FUN_005b7730`); con `.PASO 90` la cabeza lo sigue sin retraso. **El cono da una vuelta entera cada 24 ticks (1,2 s)**, con rango 600 y apertura 70°. Con un enemigo a la vista (`+0x28 = 1`) lo sigue; eso es detección.

`acclancha` (`ClassAcCLancha`, vtable `0x6ec8c8`; tick `FUN_004f8050`, mensajes `FUN_004f81c0`) no hace nada en calma: con `MSGA_ENEMIGO_VISTO` se queda con el enemigo, y al perderlo manda `MSGA_VIGILAR_ON` y `MSGA_PATRULLA_UNPAUSE`. Es la reacción, para cuando haya detección.

## En el port

- [vehicle.ts](../../src/sim/vehicle.ts): el motor común y `SimLancha` (`vehicleGoTo`, `vehicleSetSpeed`, `vehicleStop`, `stepVehicle` y `settleVehicle`, el final del tick: el paso que queda y las vueltas atrás). El sonido del motor es `vehicleSound`, que el mundo pone en `Unit.sound` cada tick. `vehicleKind` dice qué `.MOTOR` está modelado: solo `MotorLancha`. Lo de cada tipo de vehículo con las paredes (métodos 17 y 19 del simulador, método 3 del parachoques y la tolerancia del motor) va en sus `VehicleRules` (`vehicleRules`); otro vehículo es otra entrada de esa tabla.
- [hull.ts](../../src/sim/nav/hull.ts): el casco contra una arista (`hullEdgeContact`, `FUN_0043a460` con un polígono) y la corrección del paso (`hullWallStep`, `FUN_0043c720`).
- [navMesh.ts](../../src/sim/nav/navMesh.ts): `traceCentre` (fase 1 con la regla del simulador) y `bodyWallContact` (fase 4 para cualquier forma, con el parachoques y el aviso como funciones); `walkerWall` es esa fase con el cuerpo y el parachoques del peatón.
- [world.ts](../../src/sim/world.ts): `World.move` es la física de cualquier cuerpo, con sus piezas en `BodyPhysics` (`walkerPhysics`, `vehiclePhysics`). Un `Unit` con `vehicle` conduce con su motor en lugar de andar, con su casco (el polígono de `.VOLCOLISION`, girado por su ángulo), con su propia secuencia (`LANCHA`). Las órdenes `moveTo` son `GOTO` + `SETVEL`; `stop` y `face`, `PARAR`. `World.arrivedAt` es el `PUNTOALCANZADO` de cada motor: el de la lancha y el de los que andan, que [patrol.ts](../../src/sim/patrol.ts) usa para acabar el tramo.
- [watch.ts](../../src/sim/watch.ts): `stepLookout`, `acLVigilar`.
- [wake.ts](../../src/sim/wake.ts): la estela de cualquier bicho con `AcPSTail`. `createWake` monta el sistema, `stepWake` es el tick de la acción y `forEachWakeDot` da los cuadrados que se dibujan. El mundo la avanza al final del tick, con las pisadas, con el emisor que le da `WorldOptions.project` (la proyección del motor) solo sobre agua profunda. [wakeLayer.ts](../../src/engine/game/wakeLayer.ts) los pinta en el suelo, sobre las pisadas y bajo los objetos cocidos, con un sprite blanco teñido por partícula.
- [missionWorld.ts](../../src/engine/game/missionWorld.ts): `isVehicle` (un elemento con un `.MOTOR` modelado) lo mete con los personajes. Se simula y se dibuja en vivo, ordenado con su polígono girado por su rumbo (`LiveUnitView`, `footprint`).
- Lectura del MIS en [entities.ts](../../src/formats/entities.ts): `entityMotor`, `shapeRadius`, `hasLookout` y `entityWake`, que lee los números como `atof` (el lector del MIS deja `1.0` como texto).

Supuestos:

- El tick del simulador va después del del motor, en el mismo tick del juego.
- Una orden de girar (`face`) solo lo para: no se ha leído qué hace este motor con `MSGO_MOTOR_SETANG`.
- La estela va después del movimiento, como `AcPisar`; no se ha comprobado el orden de las acciones respecto al motor.
- La estela toma las claves que faltan una a una del texto por defecto, y una clave que falta en una manguera vale 0.
- El contador global de partículas empieza en 0 en cada misión y solo lo suben las estelas: en el juego lo suben todos los sistemas de partículas desde que arranca, así que el color con que empieza cada partícula puede ser otro.

Lo que no es igual:

- Con un casco no se corren las fases 8 (CHOQ) ni `0x10` (los demás bichos): no se han leído el contacto de un polígono con un círculo o un polígono (`FUN_0043db30`, `FUN_0043ac60`) ni la corrección para un cuerpo poligonal (`FUN_0043e9d0`). En la ruta de MAPA0001 el casco no pasa a menos de 54 de ningún CHOQ.
- El empujón de otro cuerpo (método 21, `sim+0xa0`) y las fuerzas del integrador (`FUN_00437d00`) no están: el paso es siempre la mezcla 0,9 / 0,1.
- La estela se simula como si siempre se viera en pantalla. En el juego, fuera de pantalla las partículas se congelan, y al volver a verse se liberan todas. La pantalla es cosa del render, y la simulación no la conoce.
- La estela está siempre encendida, porque nadie entra en un habitáculo ni manda `BURBUJAS_OFF`. No están los mensajes, ni el empujón del gráfico.
- Las partículas se dibujan en el tick, sin interpolar entre ticks como el barco.

Con todo ello, en MAPA0001 la lancha espera 1200 ticks, sube el río (puntos 1 a 7, del tick 1348 al 2070), espera otros 1200 en el extremo y baja hasta volver al punto 0 en el tick 4331, y vuelve a empezar. No se rinde nunca. Roza la orilla una vez por vuelta, subiendo, hacia (430, 1520). Lo que antes la dejaba dando vueltas en el punto 6 era la tolerancia, que el documento daba por 0: pasa a unos 10 del punto, dentro de los 16,5.

## Pendiente

1. **Tocar la lancha no enseña su cono.** El toque se lleva siempre al suelo. Antes de llevarlo al suelo hay que mirar si en el punto tocado hay algo sobre lo que actuar (un bicho, un objeto) y solo si no, derivarlo al suelo. Hoy `unitAt` ([unitPick.ts](../../src/engine/game/unitPick.ts)) solo acepta un rectángulo de ±12 px y 44 px de alto alrededor del punto del bicho, que en la lancha está en la popa, mientras su sprite mide 231 px: tocando el casco no se la encuentra. Habría que buscar por lo que se dibuja (el sprite o el volumen de cada bicho) antes de mapear al suelo.
2. Lo demás de la lancha: la torreta (`acTorreta`, ataque), la reacción de `acclancha`, `.TILES 2` del gráfico (el sprite partido en dos para el orden de dibujado) y la clave `.PUERTA` de los puntos de su ruta.
3. El casco contra los CHOQ y los demás bichos (fases 8 y `0x10` con un polígono; arriba).
4. Los otros motores de vehículo (`MotorAuto`, `MotorTanque`…) y los vehículos con piloto: el camión de MAPA0001 (`.PILOTO COND_CAMION`), que empieza fuera del mapa, se queda cocido y su conductor se pinta de pie en su sitio.
