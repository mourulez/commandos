# Vehículos (la lancha patrullera, la balsa y el camión)

Cómo se mueven en el original los vehículos: la lancha alemana de MAPA0001 (`LANCHA`, gráfico `LANCHON`), que conduce sola (las de MAPA0002 y MAPA0005 usan el mismo motor, la misma vista y las mismas acciones), la balsa de los comandos (`BALSA`, macro `ZODIAC`, gráfico `BARCA`), a la que se suben, que el marine rema y de la que se bajan ([abajo](#la-balsa-subir-remar-y-bajar)), y el camión (`CAMION`), que conduce el conductor en MAPA0000 y un alemán en MAPA0001 ([abajo](#el-camión)). El nido de ametralladora es también un habitáculo, de una plaza y sin motor que ande: está en [nido.md](nido.md). Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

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

**Fijada en un elemento** (`MSGA_FIJAR_VISTA(nombre, punto)`, mensajes `FUN_0050eda0`: `+0x28 = 1`): cada `MSGA_VISTA_ELEMENTOVISIBLE` (`FUN_0050e4c0`) mira el bando del elemento (`FUN_0040893b`): 0, una pisada; 1, un alemán (`ALEMAN_VISTO`); **2, un enemigo: `MSGA_ENEMIGO_VISTO(elemento, posición)` a las acciones del bicho** y, si es el que sigue, guarda dónde lo ha visto (`+0x4c`). En su tick, si lo vio, guarda ese punto como el último (`+0x58`) y gira la cabeza hacia él (`FUN_0050e3d0`: el ángulo desde el rumbo del cuerpo, en [−180, 180), con `SETANGCABEZA`, que vuelve al rango base); si no, manda **`MSGA_ENEMIGO_PERDIDODEVISTA(nombre, último punto)`** y **`MSGA_VIGILAR_ON`**: vuelve a la calma, desde donde tenía la cabeza. Lo visto se vacía para el tick siguiente.

## El ataque de la lancha: `acclancha` (observado)

`ClassAcCLancha` (vtable `0x6ec8c8`; lector `FUN_004f7830`, que lee `.CARISMA`, 400, en `+0x20`; tick `FUN_004f8050`; mensajes `FUN_004f81c0`) es la reacción de la lancha a lo que ve su `acLVigilar`. Su estado (`+0x4c`): 0 en calma, 2 atacando, 3 lo ha perdido.

- **`MSGA_ENEMIGO_VISTO(elemento, posición)`** guarda el elemento (`+0x50`) y la posición (`+0x28`) y llama a `FUN_004f7f80`:
  - si está muriéndose o muerto (`+0x228 & 0x1000`, `FL_MUERTO`) y es su blanco, lo da por perdido (estado 3); muerto, nunca lo toma;
  - si está detenido (`*(bicho+0x180) == 2`, [detencion.md](detencion.md)), no lo toma. No tiene que ver con ir en la balsa: de esos ni se entera (abajo, [lo que ve de una balsa](#lo-que-se-ve-de-una-balsa-observado));
  - si no tiene blanco, lo toma; si es otro, solo si está más cerca, en el plano, que su blanco cuando lo tomó (`+0x40`); si es el suyo, lo vuelve a tomar si la posición no es la de la mira (`+0x28` ≠ `+0x34`), y como la mira lleva el alto sumado, **cada vez que lo ve**.
- **Tomarlo** (`FUN_004f7d30`): lo guarda como blanco (`+0x54`), **suma a la z el alto de su volumen** (`+0x58` del bicho: apunta a lo alto de él), copia el punto a la mira (`+0x34..+0x3c`), guarda la distancia al cuadrado en el plano (`+0x40`), manda **`MSGA_FIJAR_VISTA(nombre, mira)`** a su `acLVigilar` y pasa al estado 2.
- **`MSGA_ENEMIGO_PERDIDODEVISTA`**: ya no le interesa, sin blanco, estado 3.
- **Tick**: atacando (`FUN_004f7950`), manda **`MSGA_TORRETA_APUNTA(mira)`** a su torreta y, si la lancha se ha movido en el último tick (`FUN_0055af50`, el paso de su simulador, > 0), **`MSGO_MOTOR_PARAR`** a su motor, con su carisma, y **`MSGA_PATRULLA_PAUSE`** a su `acPatrulla`. Perdido: **`MSGA_VIGILAR_ON`** y **`MSGA_PATRULLA_UNPAUSE`**, sin blanco, y a la calma.

## La torreta: `acTorreta` (observado)

`ClassAcTorreta` (vtable `0x6ef89c`; constructor `FUN_00534160`, lector `FUN_005343b0`, tick `FUN_005354f0`, mensajes `FUN_00534ce0`) es un arma con su propio gráfico y su propio rumbo, sobre el vehículo. Lo que lee, con lo que deja sin la clave:

| Clave | Campo | Sin ella | LANCHA |
|---|---|---|---|
| `.TORRETA [ .ANIM … .POSICION … ]` | el gráfico | — | `TLANC`, `[0 0 12]` |
| `.LIMITEIZ`, `.LIMITEDE` | `+0x9c`, `+0xa0` (cruzados se cambian y se apunta en `+0x98`) | 360, 0 | — |
| `.TIPODISPARO` | `+0x4c`: `METRALLETA` 0, `CANON` 1 | 0 | — |
| `.SONIDOMETRALLETA` | el de la ráfaga (`FUN_005cf7d0`, volumen 0,75): `LANCHA` → `METL`, `TANQUE` → `METT`, `NORMAL` → `MET0`, `PESADA` → `MET1` | `MET0` | `METL` |
| `.IMPACTO` | `+0x54` | — | — |
| `.RANGOSEGURIDAD` | `+0x40` | 0 | — |
| `.ALCANCEMINIMO` | `+0xa4` | 100 | — |
| `.ARCO` | `+0x30`, la abertura de la ráfaga | 15 | — |
| `.RAFAGA` | `+0x44`, las balas | 10 | — |
| `.RECARGA` | `+0x50`, los ticks entre ráfagas | 20 | 5 |

`.ALCANCE` no lo lee. `TLANC.ANM` tiene `REPOSO` y `METRALLETA`, de un frame y 24 direcciones; `METRALLETA` lleva dos puntos calientes por dirección, los dos cañones.

- **`MSGA_TORRETA_APUNTA(punto)`**: solo en reposo (estado 0): guarda el punto (`+0x80`) y pasa al 2. `MSGA_PUEDO_DISPARAR` contesta 1.
- **Tick**: baja la recarga (`+0x58`), deja el rumbo (`+0x28`) en [0, 360) y, en reposo, como el del vehículo más el relativo (`+0x3c`, `FUN_00535180`). Por estados:
  - **0** reposo, secuencia `REPOSO`;
  - **2** (`FUN_00534f10`): el rumbo al punto (`atan2`, [0, 360)) y el giro, el corto si su arco es la vuelta entera; fuera de su arco (o dentro de uno cruzado), se queda en reposo; si el giro no cae en el punto (el ángulo menos el giro, normalizado y truncado), da un `LIMITEIZ` entero hacia el otro lado (las dos ramas miran el signo al revés, `jnp` en `0x535039` y `jp` en `0x53508d`); pasos = giro / 5, de −5 o +5, y al 1;
  - **1** (`FUN_005353b0`): **5° por tick** mientras quedan pasos; acabados, el rumbo es el del punto, estado 3, la distancia en el plano (al menos `RANGOSEGURIDAD`) y dispara: la ametralladora, su ráfaga (`FUN_005351e0`, «METRALLETA»); el cañón, el obús (`FUN_00533f80`) más allá de `ALCANCEMINIMO` y la ráfaga «CERCANIA» más cerca; guarda el rumbo relativo al vehículo;
  - **3** vuelve al 0;
  - **4** la ráfaga (`FUN_00533f30` → `FUN_005d4100`): acabada, reposo y `REPOSO`.
- **Disparar** (`FUN_005351e0`): solo con la recarga a 0. El punto, a 1000 como mucho (en 3D) del vehículo; la ráfaga (`FUN_005cfdf0(punto, ARCO, RAFAGA, 0)`, la de la metralleta del comando, [disparo.md](disparo.md)), estado 4, la recarga (el cañón, la mitad) y la secuencia.
- **La ráfaga**: `RAFAGA & ~2 | 1` balas (10 → **9**), una por tick, abiertas `ARCO` grados (15 / 8 = 1,875° entre bala y bala), a la altura del punto. Quien dispara es alemán, así que cada bala es la del soldado (`FUN_005d4080`, tipo 0 → `FUN_005d2850`, con alto 0): **acaba en el punto, a lo alto del blanco**, sin elemento, y su polvo hiere con 30 al primero del bando 2 que lo toque ([disparo.md](disparo.md)). Ese polvo nace en lo alto del cilindro del blanco y lo toca porque en la pasada de contactos el cuerpo es el primero del par y la prueba de alturas lo deja tocar por arriba ([disparo.md](disparo.md#a-quién-llega-el-polvo-obs-salvo-donde-se-dice)).
- **Los fogonazos**: los puntos calientes del gráfico disparan su animación por defecto, `DISPARO`, secuencia `DISPAROVEHICULOS` (`FUN_005ec970`, cadena en `0x6fa774`).

## En el port: la lancha

- [vehicle.ts](../../src/sim/vehicle.ts): el motor común y `SimLancha` (`vehicleGoTo`, `vehicleSetSpeed`, `vehicleStop`, `stepVehicle` y `settleVehicle`, el final del tick: el paso que queda y las vueltas atrás). El sonido del motor es `vehicleSound`, que el mundo pone en `Unit.sound` cada tick. `vehicleKind` dice qué `.MOTOR` está modelado: `MotorLancha` y `MotorBalsa` (la balsa, [abajo](#en-el-port-la-balsa)). Lo de cada tipo de vehículo con las paredes (métodos 17 y 19 del simulador, método 3 del parachoques y la tolerancia del motor) va en sus `VehicleRules` (`vehicleRules`); otro vehículo es otra entrada de esa tabla.
- [hull.ts](../../src/sim/nav/hull.ts): el casco contra una arista (`hullEdgeContact`, `FUN_0043a460` con un polígono) y la corrección del paso (`hullWallStep`, `FUN_0043c720`).
- [navMesh.ts](../../src/sim/nav/navMesh.ts): `traceCentre` (fase 1 con la regla del simulador) y `bodyWallContact` (fase 4 para cualquier forma, con el parachoques y el aviso como funciones); `walkerWall` es esa fase con el cuerpo y el parachoques del peatón.
- [physics.ts](../../src/sim/world/walking/physics.ts): `move` es la física de cualquier cuerpo, con sus piezas en `BodyPhysics` (`walkerPhysics`; `vehiclePhysics`, en [driving.ts](../../src/sim/world/vehicles/driving.ts)). Un `Unit` con `vehicle` conduce con su motor en lugar de andar, con su casco (el polígono de `.VOLCOLISION`, girado por su ángulo), con su propia secuencia (`LANCHA`). Las órdenes `moveTo` son `GOTO` + `SETVEL`; `stop` y `face`, `PARAR`. `World.arrivedAt` es el `PUNTOALCANZADO` de cada motor: el de la lancha y el de los que andan, que [patrol.ts](../../src/sim/patrol.ts) usa para acabar el tramo.
- [watch.ts](../../src/sim/watch.ts): `stepLookout`, `acLVigilar`, con el elemento fijado (`fixLookout`, `lookoutSaw`, `lookoutOn`; `LookoutHost.lost` es `MSGA_ENEMIGO_PERDIDODEVISTA`).
- [patrolBoat.ts](../../src/sim/patrolBoat.ts): `acclancha` (`CrewState`): `crewSees` (`MSGA_ENEMIGO_VISTO`), `crewLost` y `stepCrew`, con lo que manda en un `CrewHost`. El mundo (`stepCrewOf`, en la pasada de la vista, después de los nidos) le pasa cada elemento de bando 2 que ha visto la lancha, en su orden, con `dead` (`FL.DEAD`) y `aboard` (va en un vehículo); parar el motor es la orden `stop`, y mientras `paused` el `acPatrulla` no avanza.
- [turret.ts](../../src/sim/turret.ts): `acTorreta` (`TurretState`, `createTurret`, `turretAim`, `stepTurret`, `turretFacing`). [burst.ts](../../src/sim/burst.ts): la ráfaga (`armBurst`, `burstBullet`), la misma de la metralleta del comando. El mundo (`stepTurretOf`) arma la ráfaga, pone `Unit.gunSound` (`METL`, 0,75) mientras dura y suelta cada bala con `bulletShot` (la del soldado) desde el punto de tiro de la lancha, con dos fogonazos `DISPAROVEHICULOS` en los puntos calientes de `METRALLETA` (`Flash.muzzleAnim`, `Flash.hotspot`).
- Se pinta con [liveUnitView.ts](../../src/engine/game/liveUnitView.ts) (`setTurret`): el gráfico de la torreta, con su secuencia y su rumbo, en `.POSICION` desde el punto de la lancha. `tools/elements.ts` mete en el atlas de la misión `TLANC` y la secuencia `DISPAROVEHICULOS`; `METL` es `METRLANC.WAV` ([effects.ts](../../src/audio/effects.ts)).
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

- Con un casco no se corren las fases 8 (CHOQ) ni `0x10` (los demás bichos): no se han leído el contacto entre dos polígonos (`FUN_0043ac60`) ni la corrección para un cuerpo poligonal (`FUN_0043e9d0`). En la ruta de MAPA0001 el casco no pasa a menos de 54 de ningún CHOQ.
- El empujón de otro cuerpo (método 21, `sim+0xa0`) y las fuerzas del integrador (`FUN_00437d00`) no están: el paso es siempre la mezcla 0,9 / 0,1.
- La torreta: **nuestro**, la `.POSICION` se gira con el rumbo de la lancha (es `[0 0 12]`, así que solo cuenta la altura), la torreta se pinta encima del sprite de la lancha (no se ordena aparte) y cada bala suelta dos fogonazos de 2 ticks, como `RAFAGANIDO` en el nido (no se ha leído cuándo disparan los puntos calientes, `FUN_005ed110`, `FUN_005eca40`). No están el obús del cañón (`FUN_00533f80`), `MSGA_MI_VISTA_ES_INTERESANTE` y `…YANO_ES_INTERESANTE`, los `MSGO_VISTA_SETVIS` del constructor de la torreta y del lector de `acclancha`, ni el estado 1 de `acclancha`.
- La estela se simula como si siempre se viera en pantalla. En el juego, fuera de pantalla las partículas se congelan, y al volver a verse se liberan todas. La pantalla es cosa del render, y la simulación no la conoce.
- La estela está siempre encendida, porque nadie entra en un habitáculo ni manda `BURBUJAS_OFF`. No están los mensajes, ni el empujón del gráfico.
- Las partículas se dibujan en el tick, sin interpolar entre ticks como el barco.

Con todo ello, en MAPA0001 la lancha espera 1200 ticks, sube el río (puntos 1 a 7, del tick 1348 al 2070), espera otros 1200 en el extremo y baja hasta volver al punto 0 en el tick 4331, y vuelve a empezar. No se rinde nunca. Roza la orilla una vez por vuelta, subiendo, hacia (430, 1520). Lo que antes la dejaba dando vueltas en el punto 6 era la tolerancia, que el documento daba por 0: pasa a unos 10 del punto, dentro de los 16,5.

Si ve a un comando a pie (en la orilla o en el agua somera; los de la balsa no), lo toma, para el motor si iba en marcha y pausa la ruta; la torreta gira 5° por tick hacia él (de 235° a 0°, 26 ticks) y suelta ráfagas de 9 balas con `METL` cada 5 ticks de recarga: dos ráfagas matan a un comando de 200 de energía. Muerto o perdido de vista, vuelve a la calma, retoma la ruta y la torreta descansa donde quedó girada.

## La balsa: subir, remar y bajar

### En el MIS

`ZODIAC.MAC` (la balsa de MAPA0000 está en el mapa en (968, 1339), ángulo 135; en MAPA0001 la lleva el marine en su contenedor):

```
.VOLCOLISION [ CILINDRO [ .R 30 .H 40 ] ]    .GRAPH [ .ANIM BARCA .RENDERVOL [ CILINDRO [ .R 30 .H 0.01 ] ] ]
.ACCIONES [ acZodiac (999) · acvehdescubierto (200) · acPilotaje (300) · AcPSTail (100, cuatro mangueras) ]
acPilotaje [ .FTCANSHOOT 1 .REPARTEIMPACTO 1 .TIPOVEH BALSA .CHIVABANDO 1 .ATROPELLA 0
             .INFO [ [ .ENTRADA [ 15 0 0 ]  .PINTABLE 1 .ANIMACION EMBARCADO .ANGULO 180 .ANGULOSALIDA 30 ]
                     [ .ENTRADA [ -15 6 0 ] .PINTABLE 1 .ANIMACION EMBARCADO .ANGULOSALIDA -60 ]
                     [ .ENTRADA [ -15 -6 0 ] .PINTABLE 1 .ANIMACION EMBARCADO .ANGULOSALIDA 130 ] ] ]
.ORGANOS [ .MOTOR [ MotorBalsa [ .VELMAX 4 .ACBASE 1 .GIROMAX 3 .WAV REMA .SOBREAGUA 1 ] ] ]
```

Los comandos: el marine (`LANCHERO`) tiene `acUsaHab [ .HABILIDAD BALSA ]`, `auUsarVehiculo [ .VEHICULOS BALSA ]` y `auManejaBalsa`; el conductor, `[ TIERRA ARMA_ESTATICA ]` en los dos; el boina verde, los dos sin parámetros. `EMBARCADO` está en las ANM de los comandos: en `LANCHIST` son dos frames que avanzan con la distancia (`a` = 65: rema con los remos, sprites `LREM`); en `COMANDO`, `MECANIC`, `FRANCO` y `ARTIFIC`, uno (sentado).

### El habitáculo: `ClassAcPilotaje` (observado)

Vtable `0x6ee4d8`; lector `FUN_0051cb60`, tick `FUN_0051dd60`, mensajes `FUN_0051de00`.

- Claves: `REPARTEIMPACTO` `+0x3c`, `ATROPELLA` `+0x40`, `ATENUAIMPACTO` `+0x44`, `FUERZA` `+0x4c`, `BOCINA` `+0x30`, `TIEMPOBOCINA` `+0x60` (50), `CHIVABANDO` `+0x28`, `NOSIGUECHIVANDO` (`+0x2c` = !v), `SALIDAATIERRA` `+0x6c`, `NORMALVEL` `+0x80` (5 por defecto), `FASTVEL` `+0x84` (10), banderas `+0x7c` (`PARAYDISPARA` 2, `FTCANSHOOT` 8, otra clave 1). `TIPOVEH` da el tipo `+0x78` (`TIERRA` 1, `AGUA` 2, `AIRE` 4, `BALSA` 8, `CABINA` 0x20) y el bit de uso `+0x64` (4 para `AGUA` y `BALSA`, 2 para los demás).
- El habitáculo (lo que devuelve `MSGA_GETINFO_HABITACULO`, en `+0x68`): tipo (0, vehículo), `SALIDAATIERRA`, número de asientos (`+0x70`), ocupantes (`+0x74`), tipo de vehículo, banderas, las dos velocidades, los asientos (`+0x88`, registros de `0x50`: `+0` `PINTABLE`, `+4` `ANIMACION`, `+0x2c` `ANGULO`, `+0x30` `ANGULOSALIDA` (−1 si no hay), `+0x34` `SALIDA`, `+0x40` `ENTRADA`, `+0x4c` ocupante) y el piloto (`+0x8c`).
- Tick: si no está bloqueado (`+0x48`), con el asiento 0 libre pone el bit `+0x64` en su máscara de uso (`elemento+0x23c`) y lo quita si no; con algún asiento libre (y más de uno), el bit 8. Así, la balsa vacía se usa con 4 | 8; con el marine al remo, solo con 8; llena, con nada.
- Mensajes: a `MSG_ACTUASOBRE` contesta `MSG_SOY_UN_VEHICULO` (con su tipo) a quien lo toca; `MSGA_NODEJARSUBIR` y `MSGA_ESTOY_PINCHADA` lo bloquean; con `CHIVABANDO`, `MSGA_ENTRA_EN_HABITACULO` le da el bando del pasajero y, vacío, `MSGA_SALIDA_DE_HABITACULO` le devuelve el suyo; `MSGA_PARADA_VEHICULO` es `SETVEL 0` + `PARAR`.

### Quién sube y dónde se sienta (observado)

- `ClassAUUsarVehiculo` (vtable `0x6ddacc`, lector `0x433280`): `VEHICULOS` añade a la máscara de uso del comando 2 (`TIERRA`), 4 (`AGUA`, `BALSA`) y 0x10 (`ARMA_ESTATICA`); la acción ya trae el 8. El marine usa 4 | 8; el boina verde y el conductor, 8 (el conductor, también 2 y 0x10). Un toque en el vehículo es usarlo si las dos máscaras comparten un bit (`FUN_005de3f0`).
- `ClassAcUsaHabitaculo` (vtable `0x6efb88`, lector `0x537100`): `HABILIDAD` da `+0x54` con los mismos bits que `TIPOVEH`. Su tick (`0x53a3b0`) va por estados: 0 dentro (`FUN_00538c60`: su punto, ángulo y sector son los del vehículo, está oculto y pide la `ANIMACION` de su asiento; si muere, `FUN_0053a240` lo saca), 1 acaba de salir (pide `ANDAR`, pasa a 2), 2 fuera, 5 sale (`FUN_005388a0`).
- El asiento (`FUN_00537670`): con la habilidad para el tipo del vehículo, el primero libre desde el 0; en el 0, conduce (`+0x28` = 1 y el piloto del habitáculo); si nadie conduce y el 0 lo ocupa uno sin la habilidad, se cambian de sitio (`MSGA_INTERCAMBIA_POS`). Sin ella, el primero libre desde el 1, y si no, el 0 (sin conducir).
- Dónde se sube (`MSGA_POS_SUBIDA`, `FUN_005392e0`): en los vehículos que no son `BALSA`, su centro. En una balsa, **siempre contesta un punto, nunca se niega**, y prueba por este orden:
  1. la orilla (`FUN_00538de0(punto, 0, 0)`): para cada arista del sector de la balsa que da a un sector de tierra (tipos 0 y 2), barre de 3 en 3° entre los ángulos de sus extremos, a un radio de la balsa de su centro, y toma el primer punto que cae **dentro de ese sector** (`FUN_00610870`), a menos de 35 de altura (`FUN_00537d70`), sin mirar si cabe;
  2. lo mismo (`FUN_00538de0(punto, 0, 1)`) con las aristas que dan a agua poco profunda (tipo 1) también;
  3. el centro de la balsa.

  Los ángulos de los extremos son `atan2(y, x)` en [0, 360) (`FUN_0041efc0`), pero el punto es (sen a, cos a)·d (`FUN_00651d90`, el seno, va a la x): los puntos salen en espejo respecto de la arista, así que pocas orillas dan uno y casi siempre queda el centro. Al bajar (`FUN_00539400`, con `SALIDAATIERRA`), el mismo `FUN_00538de0` solo mira la tierra, a 2 radios del comando más, y exige que quepa (`FUN_00440d90`).
- El camino (`FUN_00432c60`, estado 2): cada tick vuelve a pedir `MSGA_POS_SUBIDA` y, si ha cambiado (`FUN_00432210`), va al punto nuevo: sigue a la balsa que se mueve. A un centro en agua profunda, el «ir a» lo lleva a la orilla más cercana (`FUN_00570ea0`, [navegacion.md](navegacion.md)). Si acaba el camino sin haberla tocado, la usa si la tiene a mano (`FUN_0055aca0`, los volúmenes a 2 o menos) y, si no, se rinde. Así, en el original también se queda a veces en la orilla un comando que ha bajado: se baja a 2 radios más el de la balsa (50) y solo se sube a 42.
- **Se sube al tocarlo** (obs.): el que va a usar un vehículo atiende `MSGA_COLISION_DINAMICA` si el otro es el suyo (`0x53adb0`), elige plaza (`FUN_005393c0`) y entra en el acto (`FUN_00538530`), vaya a donde vaya su camino.
- Al subir (`FUN_00538530`): `bicho+0x138` = el vehículo y `+0x13c` = si conduce; sale de la lista de colisiones (2) y, salvo que la clase del vehículo sea `ARMA_ESTATICA` (`0x10`, el nido), de las de la vista (8 y 0x10) (`FUN_005375c0`); `MOTOR_BORRAFISICA`; `MSGA_ENTRADA_HABITACULO` a sí mismo, `MSGA_ENTRA_EN_HABITACULO` al vehículo y `MSGO_ENTRAOSALE_DE_HABITACULO` a su motor; se oculta (`FUN_00559340(0)`).
- `ClassAcVehDescubierto` (vtable `0x6efe68`, lector `0x53b410`, tick `0x53bcc0` → `FUN_0053b800`): añade un sprite al gráfico del vehículo por asiento y, en cada tick, pinta en cada asiento ocupado el gráfico del pasajero en su `ENTRADA` girada por el ángulo del vehículo, mirando a ese ángulo + `ANGULO`, con su animación (`EMBARCADO`: el marine rema según lo que avanza). Un vehículo cerrado (el camión) no pinta a nadie.

### Remar: `MotorVehiculoBalsa` y `SimBalsa` (observado)

`MotorVehiculoBalsa` (vtable `0x6dee9c`, constructor `0x457250`) hereda el motor común (arriba), con la tolerancia de `MotorVehiculo` (64), y redefine:

- **Conducir** (método 37, `0x456d10`): el giro al punto, `a` = `atan2` − rumbo (0 a menos de 2 del punto), y siempre `VELMAX` (4), no la velocidad pedida, que solo cuenta para dar el punto por alcanzado; marcha atrás, la velocidad negativa y el giro desde la popa. Pide dos palas: con `k` = radio · `a` (en radianes), `L = v − k` y `R = v + k`; `FUN_0045d1b0` las reduce juntas para que ninguna pase de 5 (`sim+0xb4`).
- **Atrás** (método 36, `0x456bf0`): a más de 135° y a menos de 4 radios (`d² < 16·r²`).
- **Sonido** (método 38, `0x456e60`): `REMA` (`REMADA.WAV`, «aliado: remada balsa en agua») solo con alguien al remo (`+0xec`, que pone `MSGO_ENTRAOSALE_DE_HABITACULO`) y con `SimBalsa` de simulador; apagado si se movió menos de 1 en el último tick (al cuadrado), a 0,75 · (d − 1)/9 por debajo de 10 y a 0,75 desde ahí.
- Método 14 (`0x456b20`): `SimBalsa` sobre el agua (tipos 1 y 3), `SimObjeto` fuera.

`SimBalsa` (vtable `0x6df9ec`, constructor `0x45d820`, radio `+0xc0` = 30):

- Tick (`0x45d440`): toma las palas pedidas y las borra.
- Paso (método 15, `0x45dc90`): el paso del último tick sigue: nada si chocó contra una pared (`+0xd0`), la mitad si tocaba la orilla (`+0xcc`), 0,8 si no, y nada por debajo de 0,01. Las palas (`FUN_0045d330`) lo giran ω = (R − L)/(2r) radianes (0,75 de eso en la orilla) y lo empujan (L + R)/2 hacia delante; `FUN_00437d00` suma el empujón solo en lo que el paso no va ya hacia allí: con `p` el empujón y `g` el paso, si `g·p < |p|²`, `g + (1 − g·p/|p|²)·p`. **No** mezcla 0,9 / 0,1 como la lancha.
- Método 16 (`0x45d540`): el paso, como mucho medio radio.
- Método 17 (`0x45d990`): el centro, solo en agua (tipos 1 y 3) sin la bandera 4. Su parachoques (`ParachoquesDuroBalsa`, método 3 `0x45d770`) solo para en una arista sin sector detrás o con la bandera 4: el casco pasa por encima de la orilla. Método 19 (`0x45db40`): tocar un sector que no es agua es la orilla (`+0xcc`); una arista que lo para, una pared (`+0xd0`).
- Método 11 (`0x45d4c0`): la balsa sin piloto rebota fuera del agua profunda (no modelado). Las corrientes (sectores con la bandera 0x20 y una línea `%g %g` en el SEC) no están en ningún SEC del juego.

El piloto conduce con `ClassAUUsarVehiculo`: un toque en el mapa (`MSGA_ACTUASOBREPUNTO`; doble, `DBLCLK`) le da el punto y `NORMALVEL` (o `FASTVEL`), y su tick (`0x4349e0`) manda `GOTO` + `SETVEL` cada tick mientras el vehículo esté a más de 17 (`0x6ddc44`) y luego `PARAR`. Los toques de un pasajero no hacen nada.

### Bajar: lo que hace el original y el verbo BARCA

En el original, un comando en un vehículo no tiene su pila de verbos: el vehículo enseña en su contenedor (la «mochila») la foto de cada comando que lleva (`IT_CARA_LANCHERO`, `IT_CARA_CONDUCTOR`…, iconos `FOTO00`–`FOTO07`), y tocar la foto lo baja. El manejador del toque no se ha encontrado, pero lo que pasa después sí (observado):

1. La acción del comando (`auUsarVehiculo`) deja paso (método 10, `0x4334c0`): si conduce, para el vehículo (`PARAR`).
2. Su método 11 (`0x433f60`, ¿ha acabado?) espera a que el vehículo vaya a menos de 0,01 (`MSGO_MOTOR_GETVEL`) y entonces (`FUN_004336c0`) manda `MSGA_PUEDO_BAJAR` y `MSGA_PUEDO_SALIR` a su `acUsaHab`.
3. `MSGA_PUEDO_BAJAR` (`FUN_0053a0d0`) busca dónde (`FUN_00539400`); si lo encuentra, lo pone allí, estado 5 y `PARAR`; el tick siguiente sale (`FUN_005388a0`: libera el asiento, `MSGA_SALIDA_HABITACULO`, `MSGA_SALIDA_DE_HABITACULO` al vehículo, `ENTRAOSALE` a su motor, vuelve a las listas y se enseña). `MSGA_PUEDO_SALIR` (`FUN_00538790`) solo actúa en los habitáculos de tipo 0x40, los de `ClassAcCarcelAbierta`; las casas son de tipo `0x80`, `0x100` y `0x200` y se sale de ellas de otro modo ([casas.md](casas.md#12-quién-entra-classacusahabitaculo-mensajes-fun_0053a4c0-tick-fun_0053a3b0)).
4. Dónde (`FUN_00539400`): a 2 radios del comando + el del vehículo del centro; primero en `ANGULOSALIDA` desde el rumbo del vehículo, si lo tiene; si no vale y hay `SALIDAATIERRA`, la orilla (`FUN_00538de0`); si no, para a = 0, 3, 6… por debajo de 45° (θ = rumbo + a), ocho puntos: (cos θ, sen θ), (cos θ, −sen θ), (−cos θ, sen θ), (−cos θ, −sen θ), (sen θ, cos θ), (sen θ, −cos θ) y dos más (los operandos de los dos últimos se perdieron al descompilar: **deducidos**, (−sen θ, ±cos θ)), por `d`. Vale un punto en un sector a menos de 35 de altura donde el comando quepa entre los demás bichos (fase `0x10` de la física, `FUN_00440d90`).
5. Con el traje de buzo (método 17 `0x434c70`: si el uso del vehículo tiene `0x2000`, el de `acZodiac`), `FUN_00433800` para el vehículo, sale y le manda `MSG_PON_A_BUCEAR`. El rifle con mira se deja si el vehículo tiene `FTCANSHOOT`. Son los dos únicos verbos con `BPERMITIDOENVEHICULOS` (`+0x90` de la tabla de verbos, `FUN_005dcf70`).

**¿Es equivalente el verbo BARCA?** Sí. La foto en la mochila es solo la forma de elegir **a quién** bajar; lo que la foto pone en marcha es el cambio de acción del comando (pasos 1 a 4). El port pone ese mismo arranque en un verbo propio, `BARCA` (icono: el sprite `BARC0009` de `BARCA.WAD`), que la pila de cada comando subido enseña abajo del todo, con el traje de buzo (y la mira, si el vehículo la deja) encima: elegir a quién es elegirlo por su retrato, como para cualquier otro verbo. Con varios seleccionados, `BARCA` sale solo si todos van en la misma balsa, y tocarlo baja a cada uno con su propia búsqueda de sitio. Las diferencias son de interfaz: en el original se baja a uno sin seleccionarlo (tocando su foto en la mochila del vehículo seleccionado), y el port no enseña la mochila del vehículo. Para otro vehículo, otro verbo con su sprite: el camión tiene `CAMION` ([abajo](#el-camión)).

### Lo que se ve de una balsa (observado)

`bicho+0x138` es el vehículo en el que va el personaje; el `+0x218` de ese vehículo apunta a su habitáculo, cuyo `+0x10` es la clase (tierra 1, agua 2, aire 4, balsa 8, arma estática `0x10`, cabina `0x20`). Al subir (`FUN_00538530`), `FUN_005375c0` **lo saca de las listas 8 y `0x10`, las que mira la vista, salvo si la clase es `0x10`**: solo sigue a la vista quien se sienta en un nido de ametralladora. A los de la balsa no los ve nadie, ni los soldados ni la lancha.

Lo que se ve es **la balsa**, un objeto que con un comando dentro es del bando 2: el soldado suelto recibe `MSGA_VEHICENEMIGO_VISTO`. **Inf.:** la lancha la toma también como blanco, porque la máscara de su `acLVigilar` es `0x18` (aliado u objeto).

En el port aún no es así: ver una balsa ocupada como vehículo enemigo está sin hacer. Los soldados de tierra ven a los pasajeros y la lancha no los toma (`aboard` en [patrolBoat.ts](../../src/sim/patrolBoat.ts), **nuestro**).

### La balsa pinchada (obs.)

Un `MSGA_IMPACTO` a la balsa llega a sus acciones `acZodiac` y `acPilotaje`.

**`acZodiac`** (mensajes `FUN_0053e110`, tick `FUN_0053e790`):

- `MSGA_IMPACTO`, de cualquier tipo, pone `+0x2c` = 1. `MSGA_ULTIMO_PASAJERO_MUERTO` pone `+0x30` = 1. Las dos marcas se borran al final de cada tick.
- A flote (3), el tick se pincha (`FUN_0053e540(8)`) si `+0x30`, o si `+0x2c` y **va vacía** (`FUN_0053de20`: ningún asiento con un ocupante cuyo `+0x138` no sea 0). **Con alguien dentro, el impacto no la pincha.**

**El pinchazo** (`FUN_0053e540(8)`):

- estado 8, `+0x28` = 0, `+0x34` = 1;
- sale de la lista `+0x260` del mundo (`FUN_006199d0`, si tiene el bit `0x10` de `+0x38`);
- **`PINCHAR`** hacia delante (`FUN_0053e410("PINCHAR", 1)`; en `BARCA.ANM`, de una vez, 10 ticks);
- se manda `MSGA_ESTOY_PINCHADA`, que **bloquea** su `acPilotaje` (`+0x48` = 1, `FUN_0051de00`).

**Pinchada** (estado 8, `FUN_0053e6e0`), cada tick:

- **Si está en agua profunda** (sector de tipo 3), su parámetro de dibujo (`bicho+0x21c`, el del camuflado, [verbos.md](verbos.md)) pasa a 20 la primera vez y baja 1 por tick hasta 1. El blitter pinta a medias las filas de la figura desde ese número hacia abajo, así que **se hunde**: la parte de abajo se vuelve translúcida, y en 19 ticks lo es la figura entera, y así se queda.
  - Solo cuenta mientras `+0x34`. La quita `+0x28` ≥ `min(+0x7c, 40)`, pero en el estado 8 nadie sube `+0x28` (solo `FUN_0053e6b0`, en los estados 4 y 6).
  - **Inf.**: `+0x7c` es la duración de `PINCHAR`, así que sigue hasta 1.
- **Si está en agua poco profunda o en tierra**, se queda opaca, en el último fotograma de `PINCHAR`.
- Con `+0x38` (`MSG_ACTUASOBRE` o `MSGA_SALIDADECONTENEDOR`) vuelve a flote: estado 3 y `ANDAR`.

**Bloqueada**, el `acPilotaje` no contesta `MSG_SOY_UN_VEHICULO` a `MSG_ACTUASOBRE`: **no sube nadie**. Solo `MSGA_ENTRADAENCONTENEDOR` le quita el bloqueo.

- **Recogerla** (`MSGA_OBJETO_RECOGER`, `FUN_0053de80`): pinchada, pasa a plegada (7) y dice que sí, **sin la animación de plegarse**. Entra en el contenedor del marine y queda desbloqueada.
- Al soltarla otra vez se infla y es una balsa normal.

**`acPilotaje`** con `MSGA_IMPACTO` (`FUN_0051d9d0`; la balsa tiene `.REPARTEIMPACTO 1` y no `.ATENUAIMPACTO`):

1. Cuenta los que van dentro (`n`: asientos con ocupante cuyo `+0x138` no es 0) y suma su energía (`+0x1f0`).
2. Cada uno recibe `potencia / n` (división entera) del mismo tipo, de la balsa como emisor, **salvo el que conduce** (`+0x13c`), que solo lo recibe si va solo.
3. Les manda `MSGA_VEHICULO_EN_APUROS`, que nadie atiende.
4. Si la energía que tenían era > 0 y ahora suman menos de 1, `MSGA_ULTIMO_PASAJERO_MUERTO` a la balsa: se pincha en su tick.

Así, una bala de 100 a la balsa con el marine al remo y el boina verde sentado da 50 al boina verde y nada al marine. Con el marine solo, 100 al marine.

**Inf.**: los mensajes de `FUN_00587990` se entregan en el acto, como el de `ULTIMO_PASAJERO_MUERTO` (una llamada directa al método `+0x4c` del bicho), así que la suma de energía ya ve los impactos.

**Un toque en la balsa pinchada.** `MSGA_ESTOY_PINCHADA` le quita también a su máscara de uso los bits de su tipo y de los asientos (`+0x64` y 8), y el tick de `acPilotaje` no los vuelve a poner mientras está bloqueada. Así que un toque sobre ella no es usar: es un punto al que ir. Solo `MSG_ACTUASOBRE` o `MSGA_SALIDADECONTENEDOR` (`+0x38`) la devuelven a flote (estado 3, `ANDAR` quieta), sin desbloquearla y sin dejar de pintarla como estaba de hundida (el estado 3 no toca `bicho+0x21c`).

### El bando del vehículo: `CHIVABANDO` (obs.)

`acPilotaje`:

| Qué | Dónde | Qué hace |
| --- | --- | --- |
| Constructor | `FUN_0051c840` | `+0x28` = 0, `+0x2c` = 1; `+0x58` y `+0x5c` = el bando del bicho (`FUN_0040893b` → `FUN_00559320`) |
| Lector (`FUN_0051cb60`) | `.CHIVABANDO` | `+0x28` = el valor |
| Lector (`FUN_0051cb60`) | `.NOSIGUECHIVANDO` | `+0x2c` = (valor == 0) |
| `MSGA_ENTRA_EN_HABITACULO` (`FUN_0051de00`) | con `+0x28` | el bando del pasajero que entra pasa a `+0x58` y a `bicho+0x108` y `+0x10c` |
| `MSGA_SALIDA_DE_HABITACULO` | sin nadie dentro (`+0x74` = 0) y con `+0x2c` = 0 | el vehículo vuelve a su bando (`+0x5c`) |
| `MSGA_PREGUNTA_BANDO` | | contesta `+0x58` |

Así:

- **la balsa** (`CHIVABANDO 1`) y **el camión de la 1** se quedan con el bando del último que subió, aunque se baje;
- **el camión de la 2** (`NOSIGUECHIVANDO 1`) vuelve al suyo cuando se vacía. Llega con el conductor alemán (bando 1).

Con el polvo, la bala de un soldado (bando 2) hiere a la balsa o al camión de los comandos, y la del comando hiere a cualquiera. Los soldados no miran a los vehículos con la vista, así que en el port el bando del vehículo solo cuenta para el polvo.

## En el port: la balsa

- [craft.ts](../../src/sim/craft.ts): el habitáculo (`CraftState`: asientos, ocupantes, piloto, orden del piloto y su `VehicleState`), `craftUse` (el tick de `acPilotaje`), `chooseSeat`, `seatPose` (dónde se pinta cada asiento), `exitCandidates` (`FUN_00539400`) y `shoreCandidates` (`FUN_00538de0`).
- [vehicle.ts](../../src/sim/vehicle.ts): `vehicleKind('MotorBalsa')` es `'raft'`, con sus `VehicleRules`; `askPaddles` (método 37), `raftStep` (`SimBalsa`) y `rowingSound` (método 38).
- [objects.ts](../../src/sim/objects.ts): la balsa sigue siendo un objeto (`WorldObject.craft`, `WorldObject.wake`); con alguien dentro no se pliega; al plegarse, su motor vuelve a empezar quieto (`parkCraft`).
- **El pinchazo** (objects.ts y `impactRaft` en [objectImpacts.ts](../../src/sim/world/impacts/objectImpacts.ts)): `impacted` y `lastPassengerDead` son las dos marcas de `acZodiac`, que se borran tras su tick. A flote, se pincha con la segunda, o con la primera e ir vacía: estado `RAFT.punctured` (8), `PINCHAR` hacia delante y `craft.blocked`, con el que `canBoard` la rechaza y `craftUse` da 0 (un toque sobre ella es un punto al que ir). En agua profunda, `sinkRow` (`bicho+0x21c`) pasa a 20 y baja hasta 1; el motor la pinta en dos trozos de la misma textura, opaca hasta esa fila y al 50 % desde ella ([liveUnitView.ts](../../src/engine/game/liveUnitView.ts)). Tocada (`freed`), vuelve a flote sin desbloquearse y tal como estaba de hundida. Recogida, se pliega sin animación; al entrar en el contenedor se desbloquea y vuelve a estar entera (**nuestro**: el original no borra `bicho+0x21c` ahí; al soltarla se infla nueva).
- **El reparto** (`shareImpact` en craft.ts, `.REPARTEIMPACTO`): `potencia / n` a cada uno de los de dentro, de la balsa, salvo al piloto si no va solo; si la energía de todos pasa de más de 0 a menos de 1, el último pasajero ha muerto. El camión no reparte. Le llega el polvo de las balas (por su círculo) y la explosión ([explosiones.md](explosiones.md)); a los de dentro, solo su parte.
- **El bando** (`CraftState.side`, `sideOnEntry`, `sideOnExit`; `takesSide` y `givesSideBack` de `.CHIVABANDO` y `.NOSIGUECHIVANDO`): `board` le da el del pasajero; `leaveCraft`, vacío y con `NOSIGUECHIVANDO`, el suyo (el `.BANDO` del objeto). Solo cuenta para el polvo.
- [boarding.ts](../../src/sim/world/vehicles/boarding.ts), [driving.ts](../../src/sim/world/vehicles/driving.ts) y [exits.ts](../../src/sim/world/vehicles/exits.ts): un toque en la balsa (`canUse` → `canBoard`) lleva al comando al punto de subida (`boardingPoint`, con `shorePoint`; `walkToBoard`, `stepBoard`) y lo sube (`board`); `Unit.aboard` dice dónde va. Cada tick, tras los personajes, `driveCraft` mueve la balsa flotando (la orden del piloto, su motor y `move`, que vale para cualquier cuerpo) y `followCraft` lleva a los pasajeros con ella. Las órdenes de un comando subido van a `aboardOrder`. `BARCA` y el traje de buzo arrancan `startExit` y acaban en `stepExit` / `exitPoint` / `leaveCraft`.
- [verbs.ts](../../src/sim/verbs.ts): el verbo `BARCA` (nuestro, id −1) y `Kit.aboard`, con el que `verbShown` y `verbStack` enseñan solo `BARCA` y los verbos permitidos.
- [gameSession.ts](../../src/engine/game/gameSession.ts): los pasajeros se pintan en su asiento (`seated`), un poco por encima del volumen plano de la balsa (`.RENDERVOL` de 0,01) para que vayan delante; un comando subido se selecciona por su retrato (tocar la balsa es para el seleccionado). La estela de la balsa es la de su `AcPSTail`.
- Lectura del MIS en [entities.ts](../../src/formats/entities.ts): `entityPilotage` y `entityRider`.

Supuestos y diferencias:

- La balsa se mueve después de los personajes, en el mismo tick.
- Los pasajeros de la balsa siguen a la vista de los soldados de tierra. **Es una diferencia por corregir:** en el original se ve la balsa, no a ellos ([lo que se ve de una balsa](#lo-que-se-ve-de-una-balsa-observado)).
- **La marca de la mano.** Con el ratón, el original enseña sobre el vehículo el cursor de usar (`CUR_USAR`, id `0x15`, `FUN_005e0f10`): una mano que tira de una palanca, animada. Con el dedo no hay cursor, así que el toque que sube a un vehículo (como el que coge un barril: la orden `use`) deja ese cursor donde ha caído, con sus dos fotogramas (`C_USAR1.RLE` y `C_USAR2.RLE`, cada uno con su punto caliente, 150 ms cada uno, como el juego), hasta que todos los comandos a los que iba han subido (su `auUsar` ha acabado), se cancela (otra orden) o mueren: la misma marca que el piolet ([escalar.md §7](escalar.md#7-lo-que-el-port-hace-distinto-nuestro)). Así se sabe que el toque no es un punto al que ir; mientras está, esos comandos no enseñan la marca de destino. La pila de verbos no cambia. En el original, mientras `auUsar` va de camino, su método 15 (`0x432100`) solo vuelve a poner la mano si el ratón pasa sobre algo que se usa: no hay marca que se quede.
- **Varios a la vez.** Con varios seleccionados, el toque en el vehículo sube a todos los que pueden (cada uno con su `use`); los demás van al punto. El original solo lo hace con uno: con varios manda a cada uno el mismo punto (`MSGA_MULTIPLEACTUASOBREPUNTO`, que `FUN_005e0570` no mira si cae en un elemento), así que no suben (**nuestro**, decidido). Lo mismo con el barril: lo coge quien puede y los demás van a su pie.
- **Donde un comando ha bajado de la balsa, puede volver a subir** (**nuestro**, decidido por el usuario). Va a donde manda el original, y además:
  - sube sin tocarla si está a la distancia a la que se baja (2 radios suyos más el de la balsa, con un radio de margen y a 35 de altura como mucho: `besideCraft`), en cuanto acaba el camino o deja de acercarlo;
  - si el camino del original no existe (la orilla más cercana a la balsa está al otro lado del agua) o acaba más lejos que eso, va al punto más cercano donde podría bajar de ella y al que llega andando (`walkToExit`); lo prueba otra vez si se queda atascado por el camino.

  Si no hay ninguno (la balsa flota lejos de la orilla), va a la orilla como en el original y dice NM; el marine llega buceando. Medido en las misiones 1 y 2 con la balsa cada 24 unidades en todo el agua y cada comando bajando con `BARCA`: antes no podía volver a subir en 720 de 1296 sitios de la 1 y en 437 de 712 de la 2 (siempre que la balsa estaba en agua profunda); ahora, en ninguno. Alejándose antes unas 200 unidades, quedan 3 sitios de la 2 en los que se atasca con un tronco por el camino, como en cualquier otro paseo.
- A los demás vehículos, `auUsar` va al punto de subida (`besideHull`) en vez de a su centro, y sube también al llegar cerca de él. Si el camino acaba lejos, dice NM.
- **Buceando** (obs.), el marine sube tocando la balsa: va buceando hasta ella, al tocarla sale del agua y sube desde allí, sin ir a la orilla; el toque deja la misma mano de la palanca, que es el cursor del original sobre la balsa con el traje de buzo en marcha ([verbos.md §1.8](verbos.md#18-camuflarse-y-bucear-obs) y §2.1).
- Bajar sin sitio: se queda dentro y dice IM. Al morir dentro sale donde encuentre sitio, o donde está la balsa.
- La salida exige un sector en el que se pueda estar de pie (el agua profunda no vale) o, con el traje de buzo, uno de agua; el juego solo mira la altura y si cabe.
- La mano sobre la balsa (`MSG_ACTUASOBRE` → `MSG_SOY_UN_VEHICULO`) no sube a nadie: se sube tocándola. El rebote de la balsa sin piloto no está.

## El camión

### En el MIS

`CAMION_V.MAC` en MAPA0000 (en (1140, 3005), ángulo 220, vacío: el conductor y los demás pueden subir) y `CAMION` en MAPA0001 (con `.PILOTO COND_CAMION`, un alemán que lo trae por la carretera):

```
.VOLCOLISION [ POLY [ .H 41 .VERT [ [70 30] [-90 30] [-90 -30] [70 -30] ] ] ]
.ACCIONES [ acExplotaVeh (900) · acPilotaje (200) · $AcPatrulla (300) · acPisar (100, cuatro ruedas) ]
acPilotaje [ .TIPOVEH TIERRA .FUERZA 150 .CHIVABANDO 1 (en la 2, también .NOSIGUECHIVANDO 1)
             .INFO [ [ .ENTRADA [ 35 -30 0 ] .SALIDA [ 35 -30 0 ] ]   (en la 2, .ANGULOSALIDA 270)
                     [ .ENTRADA [ 35 30 0 ]  .SALIDA [ 35 30 0 ] ]
                     [ .ENTRADA [ -55 0 0 ] .SALIDA [ -55 0 0 ] ] × 4 ] ]
.ORGANOS [ .VISTA [ Vista02 … ] .MOTOR [ MotorAuto [ .VELMAX 5 .ACBASE 1 .WAV CAMN .ANGREV 110 ] ] ]
```

Sin `acvehdescubierto`: es un vehículo cerrado. Seis plazas: las dos de la cabina en sus lados y cuatro detrás. `.CAPGIRO` no está en ningún camión; `.ANGREV 110` sí.

### Conducir: `MotorVehiculoAuto` y `SimAutoOrg` (observado)

`MotorVehiculoAuto` (vtable `0x6deda4`, constructor `0x456160`) hereda el motor común y redefine:

- **Lector** (método 1, `0x455ce0`): `CAPGIRO [ a b c ]` → `+0xc4`, `+0xc8`, `+0xc0`; `ANGREV` → `+0xcc`. Sin ellas, el constructor deja 1, 0, 10 y 150. La tolerancia sigue siendo la de `MotorVehiculo` (64).
- **Simulador** (método 2, `0x455890`): un `SimAutoOrg` (`0xd0` bytes, constructor `0x45c870`) al que `FUN_0045c2e0` pasa `CAPGIRO`: `sim+0xb8` = `a` (ganancia), `+0xbc` = `b` (mínimo), `+0xc0` = `c` (máximo).
- **Atrás** (método 36, `0x455f10`): si el punto queda a más de `ANGREV` del rumbo (`|wrap(rumbo al punto − rumbo)|`) y a más de medio radio (`d² > 0,25·r²`). Con `ANGREV 110`, el camión va marcha atrás a cualquier punto que le quede detrás.
- **Conducir** (método 37, `0x455a00`): pide al simulador un desplazamiento de la velocidad hacia el punto (`cos b·v`, `sen b·v`, con `b` el `atan2` al punto desde donde está) y el giro de su rumbo al de `motor+0x5c`, que es el ángulo hacia el punto **cuando se dio** (`MSGO_MOTOR_GOTO`, `FUN_004582e0`; también `SETANG`); marcha atrás, el giro + 180.
- **Tick** (método 16, `0x455e90`): si chocó con otro cuerpo (`+0xd0`, que pone el método 34, `0x455b80`, contra un bicho de clase > 1), borra las inercias del simulador; luego, el tick común (`0x458440`).

`SimAutoOrg` (vtable `0x6df91c`): radio `+0xb4`; `+0xc8` = 0,3·`.H` y `+0xcc` = 0,5·`.H` para el parachoques. Su paso (método 15, `0x45cb40`):

1. Lo pedido (`FUN_0045ca00` → `FUN_004354e0`, en las inercias) da el paso (`FUN_00435110`/`FUN_00437d00`; nada por debajo de 0,01).
2. `FUN_00434fb0` con 0,3: siete décimas del paso del tick anterior y tres de este (solo x e y).
3. El giro se limita por lo que avanza: `s` = |paso|; por debajo del mínimo, 0; `s·ganancia`, como mucho el máximo; el giro pedido, a ±`s`. Con los valores por defecto, un grado por unidad de paso y 10° por tick como mucho.
4. El paso se proyecta sobre el rumbo nuevo (rumbo + giro): lo de delante entero, lo de lado a ±1 como mucho.

Así, el camión no gira parado, y a un punto a un lado avanza poco (el paso va hacia el punto, pero solo cuenta lo que cae hacia delante) mientras gira despacio.

El método 17 (`0x45cb00`) deja entrar el centro en sectores sin la bandera 4 que no sean agua (tipos 1 y 3). **El parachoques** (`ParachoquesDuroAuto`, vtable `0x6df820`, constructor `0x45bbf0`, método 3 `0x45c3e0`) para el casco en una arista sin sector detrás, con la bandera 4 o con agua, o si el suelo de detrás sube más de 0,3·`.H` o baja más de 0,5·`.H` (salvo bajando a una cinta, tipo 4, que no hay en nuestros mapas). `SimAuto` (vtable `0x6df864`, constructor `0x45c4e0`) existe pero `MotorAuto` no lo usa.

### Subir y bajar de un vehículo cerrado (observado)

- Subir es lo de la balsa ([arriba](#quién-sube-y-dónde-se-sienta-observado)) con otro tipo: `TIERRA` (bit de uso 2). El conductor (`HABILIDAD TIERRA`) se sienta al volante, en la plaza 0; los demás, desde la 1. Al subir, sale de las listas de la vista (su clase no es `ARMA_ESTATICA`, `0x10`) y se oculta, y como el camión no tiene `acvehdescubierto`, nadie lo pinta.
- Dónde bajar (`FUN_00539400`): para un vehículo de forma polígono (`bicho+0x50` = 4), `FUN_00537fc0` saca cada desplazamiento fuera del casco: donde el segmento del centro al desplazamiento corta una arista del casco, el desplazamiento pasa a esa distancia más dos radios del comando, por esa dirección. Si no corta ninguna, (0, 0). `SALIDA` no se usa ahí.

### El verbo CAMION

Como `BARCA` en la balsa: `CAMION` (**nuestro**, id −2, rango 0), con el sprite `CAMR0006.RLE` de `CAMION.WAD` de icono, sale en la pila de quien va en el camión y lo baja por el mismo camino (parar el camión si conduce, esperar a que vaya a menos de 0,01, `MSGA_PUEDO_BAJAR`). Con varios seleccionados, solo si todos van en el mismo vehículo. Es igual de equivalente que `BARCA` ([arriba](#bajar-lo-que-hace-el-original-y-el-verbo-barca)): el original lo hace con la foto en la mochila del camión.

### El camión de MAPA0001: piloto, ruta, `.CONT` y `.CASA` (observado)

`COND_CAMION` empieza dentro (`parent` CAMION: su `.PILOTO`) y su `acPatrulla` lleva el camión: los mensajes de la patrulla van al motor del vehículo cuando `bicho+0x138` está puesto ([patrullas.md](patrullas.md)). Su ruta (`EXIT`) espera 300 ticks en (2050, 1950), sigue la carretera hasta (730, 900), que tiene `.CONT CAMION` (enlace de salida: para el camión, se baja), anda a (889, 908) y a (755, 703), que tiene `.CONT BUNKER .CASA 1`: se mete en el búnker (`acCasa`, con `XYZENTRADA`/`XYZSALIDA`).

## En el port: el camión

- [vehicle.ts](../../src/sim/vehicle.ts): `vehicleKind('MotorAuto')` es `'car'`, con sus `VehicleRules` (`CAR_RULES`, con la subida y la bajada por la altura); `askWheels` (método 37), `carStep` (`SimAutoOrg`), `.ANGREV` y `.CAPGIRO` (`reverseAngle`, `turnCap`), y `bearing` (`motor+0x5c`).
- [craft.ts](../../src/sim/craft.ts): `CraftParams.open` (`acvehdescubierto`) y `pastHull` (`FUN_00537fc0`).
- [objects.ts](../../src/sim/objects.ts): el camión es un objeto de tipo `vehicle` (acción `ACPILOTAJE`).
- [boarding.ts](../../src/sim/world/vehicles/boarding.ts), [exits.ts](../../src/sim/world/vehicles/exits.ts) y [links.ts](../../src/sim/world/vehicles/links.ts): al subir a un vehículo cerrado, el comando queda fuera de la vista (`unlisted`) y no se pinta; el verbo de bajar es `CAMION` o `BARCA` según el vehículo (`EXIT`); la salida pasa por `pastHull`; el piloto de un vehículo empieza dentro (`UnitInit.inside`); los enlaces de las patrullas (`linkEntry`, `linkEnter`, `linkStop`, `linkLeave`) y las casas (`HouseInit`, `Unit.house`).
- [patrol.ts](../../src/sim/patrol.ts): los subestados 4 a 7 de `FUN_005177e0` y el estado 11.
- [missionWorld.ts](../../src/engine/game/missionWorld.ts): el piloto como personaje dentro de su vehículo, las casas (`missionHouses`) y el radio de un objeto de forma polígono.
- [gameSession.ts](../../src/engine/game/gameSession.ts): el camión se ordena para el dibujo por su casco girado; quien está en una casa no se pinta. [unitPick.ts](../../src/engine/game/unitPick.ts): el camión se toca en su `.BOXSELECCIONREL [ -35 -35 70 60 ]` alrededor de su punto, como en el original ([navegacion.md](navegacion.md#qué-hay-bajo-el-toque-observado)).
- Lectura del MIS en [entities.ts](../../src/formats/entities.ts): `ANGREV`, `CAPGIRO`, y `.CONT`/`.CASA` de los puntos de ruta.

Con todo ello, en MAPA0001 el camión espera 300 ticks, recorre la carretera, aparca hacia (725, 903) mirando a 158° y `COND_CAMION` se baja, anda y entra en el búnker hacia el tick 780. En MAPA0000 el conductor sube tocándolo y lo lleva; a un destino a su espalda va marcha atrás (`ANGREV 110`) y, si da contra una pared del SEC, se queda empujando: ni el original ni el port cuentan como vuelta atrás un paso nulo.

Supuestos y diferencias:

- **El casco contra los CHOQ**: si el casco girado se solapa con un polígono o un círculo del CHOQ (separación de ejes, **nuestro**), el paso y el giro quedan a 0 y se reintenta, como en el original: el parachoques del camión responde 2 (`0x45bca0`; `FUN_0043ec10` en `0x43f062`, `FUN_004356b0`). Al tick siguiente el motor arranca de ese 0. El original busca el contacto en la fase 8 con un polígono (`FUN_0043db30`; `FUN_0043ac60`, sin leer).
- **El casco para los que andan**: como en el original, el camión (también sus restos, **nuestro**), la lancha y la balsa desplegada son cuerpos de la segunda pasada de contactos (`vehicleBodies` en [hulls.ts](../../src/sim/world/vehicles/hulls.ts)): quien los toca se corrige, los soldados con una orden directa rodean al que está parado, si no pueden, lo rodean con el buscador o dan la vuelta a su ruta ([salidas de un atasco](obstaculos-choq.md#salidas-de-un-atasco-observado)), el seguidor de ruta busca por dónde pasar y todos reciben el empujón ([obstaculos-choq.md](obstaculos-choq.md#un-personaje-contra-un-vehículo-un-barril-o-un-nido-observado)). No tapan la vista ni los tiros. Uno en marcha pide el paso de lado al que está quieto: si va antes que él en la lista de la física, resbala y sale; si va después, se lo lleva por delante mientras siga recto, como el original ([atropellos.md §3.3](atropellos.md#33-el-orden-de-la-lista-decide-observado)). Corriendo (doble toque) lo atropella: le quita 150 ([atropellos.md §7.1](atropellos.md#71-cómo-está)).
- **Dónde subir** (nuestro): va al punto del borde del casco más cercano, a un radio del comando + 1 por fuera; el original va al centro del vehículo. Como en el original, sube en cuanto lo toca (`touchesCraft` en `stepBoard`, para el camión, la balsa y el nido, y en los enlaces de `acPatrulla`), aunque el camino lo lleve a rodearlo; además, **nuestro**, al acabar el camino junto a ese punto.
- Una casa oculta a quien entra, que no choca ni deja pisadas; los comandos entran tocándola y salen con el verbo **nuestro** `CASA`, como en un vehículo ([casas.md](casas.md)). Cuando cae la casa a la que la une su `acCasaLogica`, mueren los de dentro y ya no entra nadie ([explosiones.md §1.15](explosiones.md#115-los-casos-sueltos-obs)).
- **Revienta** con 30 tiros, una bomba o una explosión menor (`acExplotaVeh`): se para, arde y queda en sus restos ([explosiones.md §1.10](explosiones.md#110-los-vehículos-que-revientan-acexplotaveh-obs)). La lancha no lo tiene. Los de dentro no están en la física: ni su explosión ni otra les llega, y siguen dentro.
- **El bando**, como la balsa: con `CHIVABANDO`, el del último que subió; el de la 2 (`NOSIGUECHIVANDO 1`) vuelve al suyo al vaciarse.
- No están: atropellar barriles, bombas, nidos y la balsa, chocar con otros cuerpos (el método 34 y el borrado de inercias), las rodadas en la nieve (`acPisar .VEHICLE`, el grupo B de huellas, `FUN_0057b790`), el claxon (`MSGA_ESPERA_OBSTACULO`) y la vista del camión (`Vista02`).

## Pendiente

1. Lo demás de la lancha: el oído (su MAC no declara `.OIDO`), `.TILES 2` del gráfico (el sprite partido en dos para el orden de dibujado) y la clave `.PUERTA` de los puntos de su ruta.
2. El casco contra los CHOQ y los demás bichos (fases 8 y `0x10` con un polígono): la lancha no lo hace; el camión, con nuestra aproximación (arriba).
3. Los otros motores de vehículo (`MotorTanque`…). Del camión, lo que falta está [arriba](#en-el-port-el-camión).
4. La balsa: la mochila del vehículo, la mano sobre ella y el rebote sin piloto.
