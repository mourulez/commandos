# La vista de los soldados y el ojo

Qué ve cada soldado (el órgano `.VISTA`), cómo se forma su cono y cómo lo enseña el botón del ojo del original. Solo el modelo y el dibujo: la detección (quién ve a quién, los obstáculos que tapan) queda para más adelante. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce de lo observado o de los datos y falta comprobarlo. Las direcciones son las de la función real, no las de su *thunk* `E9`.

## El ojo del original (observado)

El botón del ojo es el `0x28` de la interfaz (`FUN_005eb370`, eventos de botón con `param_1 == 5`).

1. **Clic izquierdo en el botón**: crea un `ClassPulsacionPendienteOjo` (vtable `0x6f959c`, cursor `0x22`) y lo deja como pulsación pendiente de la interfaz (`+0x1dc`, `FUN_005e5190`). Mientras está pendiente, el botón queda iluminado (`+0x328 → +0xe4 = 1`).
2. **El siguiente clic en el mapa** (`FUN_005eb880`) se lo pasa a la pulsación pendiente (método 0, `FUN_005e57d0`):
   - **Sobre un bicho**: manda `MSG_VISIONDINAMICA` con su id al motor. El motor (`FUN_00594d10`) se lo pasa a `ClassVisionVista` (`FUN_005f94d0`), que comprueba que el bicho responde a `MSGA_GETOBJVISTAQUESITOS` (que tiene vista) y **guarda su id en un único campo** (`*this = id`), sustituyendo al anterior.
   - **Sobre el suelo**: crea en ese punto un bicho `TESTIGO` (`TESTIGO.MAC`: neutral, en la lista `VISI`, acción `ACTESTIGO`) y le manda `MSGA_ACTIVAR_TESTIGO`.
   - Si el método 0 devuelve distinto de 0 (había bicho con vista o se creó el testigo), la pulsación pendiente se destruye: el cursor vuelve a ser el normal y el botón se apaga. Si devuelve 0 (un bicho sin vista), sigue armada.
3. **Clic derecho en el botón** (`MSG_BOTON2RELEASE` → `param_3 = 1`, desde `FUN_00608180`): cancela la pulsación pendiente y manda `MSG_VISIONDINAMICA` con `-1`, que **apaga el cono**.
4. Cada frame, `FUN_005f9a70` vuelve a preguntar al bicho por su cono y rehace los quesitos si ha cambiado. **Si el bicho ya no existe, el cono desaparece.**

Por tanto:

| | Original |
| --- | --- |
| Conos a la vez | **uno**: guardar otro sustituye al anterior |
| Encender | botón del ojo → clic en el soldado |
| Cambiar de soldado | botón del ojo → clic en otro soldado |
| Volver a pulsar el mismo soldado | lo vuelve a guardar: **no lo apaga** |
| Apagar | clic derecho en el botón del ojo, o que el soldado desaparezca |
| Seguimiento | el cono sigue al soldado mientras anda y gira |

## `Vista01` (observado)

Lectura del MIS/MAC: `FUN_005b6150`. Constructor con los valores por defecto: `FUN_005b6820`.

| Clave | Campo | Por defecto | Notas |
| --- | --- | --- | --- |
| `.MOD` | `+0x64` (actual), `+0x70` (base) | 800 (`.MOD 400`) | **el lector lo multiplica por 2**: es el rango en unidades de mundo |
| `.ANG` | `+0x68` (actual), `+0x74` (base) | 70 | apertura total en grados, centrada en la cabeza |
| `.CABEZA` | `+0x6c` | 0 | ángulo de la cabeza respecto al cuerpo; lo mueve el barrido de `AcVigilar` |
| `.ALT` | `+0x60` | 150 | apertura vertical: `±ALT/2` alrededor de los ojos (`FUN_005b6970`) |
| `.PASO` | `+0x84` | 90 | grados que gira la cabeza por tick, como mucho (`FUN_005b5b80`) |

- **Quién la tiene.** En MAPA0000, los `BAP2` y `BANPE2` llevan `Vista01 [ ]` (valores por defecto) y el ametrallador `Vista01 [ .MOD 320 .ANG 40 ]` (rango 640). El camión lleva `Vista02`, otra clase. Los miembros de una patrulla no traen `.ORGANOS`: el juego les crea un `Vista01` sin claves (`FUN_004684d0` / `FUN_00468da0` → `FUN_004672f0` → `FUN_00466e20`), así que tienen los valores por defecto.
- **Zoom** (`FUN_005b7730`): `MSGO_VISTA_ZOOMIN` sin argumento dobla el rango y reduce la apertura a la mitad; con un rango, lo limita entre el base y el doble y recalcula la apertura a partir de la base (5° como mínimo). `MSGO_VISTA_ZOOMOUT` vuelve a los valores base. `MSGO_VISTA_SETANGCABEZA` fija la cabeza.

## El cono (observado)

`MSGA_GETOBJVISTAQUESITOS` (`FUN_005b71c0`) responde con 8 valores:

```
{ 1, x, y, z + bicho[0x58], orientación + CABEZA, rango (+0x64), apertura (+0x68), rango · 0,5 }
```

- El **vértice** es la posición del bicho a la altura de sus ojos: `bicho+0x58`. Un miembro de patrulla la crea con 29 (`FUN_00466e20`), que es la `.H` del `.VOLCOLISION` de `BAP2` y `BANPE2`. Que en los demás sea su `.VOLCOLISION .H` es inferido.
- **Mira** hacia la orientación del cuerpo (`FUN_00616ee0`, `bicho+0x44`) más la cabeza.
- **Quesitos** (`FUN_005f9600`): con una apertura menor de 90°, uno solo, centrado. Con 90° o más, quesitos de 90° desde el borde izquierdo (`centro − apertura/2 + 45`, `+90`…) y otro con lo que sobra. Como mucho 12. El último valor, la mitad del rango, se le pasa a cada uno (`FUN_005fda30`).

### Forma de un quesito: un triángulo (`FUN_005fdb30`)

- La apertura se limita a [1°, 160°]. Se guardan los ojos, `cos` y `sin` de la dirección y `tan(apertura / 2)`.
- **Espacio del quesito** (`FUN_005fa0a0`): `u = (p − ojos) · dirección` es la profundidad (como mínimo 0,001) y `v = lateral / (|u| · tan)`, que va de −1 a 1 dentro del quesito.
- El **perfil** de lo visible empieza con un solo tramo, de `v = −1` a `v = 1`, **a profundidad `u = rango`**. El borde lejano es **una recta perpendicular a la mirada**, no un arco: cada quesito es un triángulo, y un cono de más de 90° es un abanico de triángulos.
- Cada vértice del perfil vuelve al mundo como `ojos + u · dirección + v · u · tan · lateral`.

### Lo que tapa: el SEC (`FUN_005fd100`)

Un recorrido en anchura por los sectores, desde el de los ojos (`bicho+0xe4`). Para cada arista de cada sector:

1. Se proyectan sus extremos. Cuenta si cae en el quesito: `v` máximo > −1, `v` mínimo < 1, algún extremo con `u` < rango y alguno con `u` ≥ 1.
2. Si al otro lado no hay sector, o el vecino es **oclusor** (flag `0x10`), o la arista **tapa** (`FUN_005fc090`), la arista se mete en el perfil (`FUN_005fada0`) y lo que queda detrás deja de verse. Si no, el vecino entra en la cola, una vez por pasada.
3. **Tapa** si los dos sectores son planos y alguno está más alto que los ojos (`sector+0x10`, la z en el centroide). Si alguno está inclinado, tapa cuando los dos planos quedan por encima de los ojos en los dos extremos de la arista.
4. Un sector se pinta si alguna de sus aristas cae en el quesito y no tiene el flag interno `0x100`.

Los **flags del sector** que mira son los internos (`sector+0x50`, cargador del SEC `FUN_006143c0`): `1` si el plano tiene pendiente (`kx` o `ky` distintos de 0), más los del fichero `& 0x3dc`, y `0x100` solo si el sector tampoco es transitable (4). En MAPA0000, los 92 sectores con flags 276 (256 + 16 + 4) tapan y no se pintan. Los árboles no están en el SEC (son círculos del CHOQ), así que no tapan el cono.

El perfil guarda, para cada `v`, lo más cercano (`FUN_005fada0`, inserción `FUN_005fa800`). Antes, una arista se recorta a `u` ≥ 1 (`FUN_005fa2b0`) y se descarta si ocupa menos de 0,001 de `v`. La profundidad de un tramo en una `v` dada la da `FUN_005fa1c0`.

**Nada más tapa el cono.** El perfil solo lo rellena `FUN_005fd100` (es el único llamador de `FUN_005fada0`), y ese recorrido solo mira sectores del SEC: ni el CHOQ (árboles, `mapa+0x154`) ni los bichos (camión, barriles). Las otras dos funciones que construyen quesitos, `FUN_005f8740` (quesitos de 10° con rango elíptico, para otra vista) y `FUN_005fde00`, pasan por el mismo `FUN_005fdb30`. Las formas complicadas del cono salen de los sectores oclusores (flag `0x10`) y de las alturas del SEC.

**Fusión** (`FUN_005fa6a0`, después del recorrido): cada tramo se une al anterior si los dos tienen la misma marca `+0x2c` (abajo) y son casi una recta: en la junta, las profundidades difieren menos de 0,75, los laterales (`u·v`) también, y la recta del principio del anterior al final del tramo pasa a menos de 0,75 de la junta. El anterior se queda con el final del tramo, y se sigue comparando con él.

### Tramos enteros (`+0x2c`)

Cada tramo lleva una marca: **entero**, su triángulo ojos–tramo cae solo en el plano de los ojos.

- El primer tramo es entero si el sector de los ojos es plano y se pinta (`flags & 0x101 == 0`, `FUN_005fdb30`).
- Al encolar un vecino en el recorrido (`FUN_005fd100`), si está inclinado o no se pinta (`flags & 0x101`) o su z en el centroide (`+0x10`) no es la del sector de los ojos, `FUN_005fb030` desmarca los tramos de ese momento que lo tocan: todos si los ojos están dentro de él; si no, el tramo con un extremo dentro, con un vértice del sector estrictamente dentro del triángulo, o con una arista del sector que corta uno de sus dos lados.
- Al insertar algo más cercano (`FUN_005fa800`), los trozos nuevos copian la marca del tramo que tapan: la marca va con el intervalo de `v`. Un tramo desmarcado puede acabar siendo más corto de lo que era al desmarcarlo.

### Trozos por sector y zona (`FUN_005fda30` → `FUN_005fd550`, `FUN_005fc310`)

- **Tramos enteros**: cada uno es un trozo, el triángulo ojos–tramo, sobre el primer sector pintado (el de los ojos). No se recorta.
- Si todos son enteros, ya está. Si no, **los demás tramos se recortan con cada sector pintado** (`FUN_005fb890`): por sector, los tramos seguidos (sin uno entero ni uno que no lo toque entre medias) se juntan en un polígono (`FUN_005fcd40`) en el plano de ese sector.
- `FUN_005fc310` calcula la profundidad `u` de los vértices de cada trozo. Si todos quedan por debajo de `rango / 2`, el trozo es `'C'` (cerca); si todos quedan por encima, `'L'` (lejos). Si no, **se corta por la recta `u = rango / 2`** (`FUN_005fa5b0`) y salen los dos.
- El área es la misma que recortando todo sector a sector: un tramo entero solo cubre sectores a la altura de los ojos. Lo que cambia es cuántos trozos hay y, por tanto, contra qué se ordenan.

### Cómo se pinta (observado)

- Cada trozo es un `ClassVolDinamic` (el volumen dinámico de los personajes) con nombre `"C"` o `"L"` (`FUN_00628970`, `FUN_005fe380`). Se coloca a la z más baja de sus vértices menos 0,002 y con altura 0 (`FUN_006292f0`), y entra en el orden de dibujado (`FUN_006223d0`): **lo que el orden pone delante lo tapa**.
- Su función de dibujo (`+0x10c`, `FUN_005fe920`) trunca los vértices a píxeles enteros de pantalla y rellena el polígono (`FUN_00636460`, modo 0) con `FUN_006346d0`: **`píxel = ((píxel & 0xf7de) >> 1) + ((color565 >> 1) & 0x7bef)`**. Es la media del suelo y el color en RGB565: sólida, píxel a píxel y sin tramado.
- **Colores** (`FUN_00594380`, desde `FUN_005945d0` según `TIPOTERRENO`, `ClassEngineJuego+0x1498`; las misiones empiezan con 0, `FUN_005994c0`):

| `TIPOTERRENO` | Cerca (`'C'`, `COLORVISTACERCA`) | Lejos (`'L'`, `COLORVISTALEJOS`) |
| --- | --- | --- |
| 0 | RGB(2, 188, 111) | RGB(7, 103, 90) |
| 1 | RGB(210, 110, 2) | RGB(107, 76, 1) |

El motor los guarda en `+0x6e…+0x72` (cerca) y `+0x68…+0x6c` (lejos), los copia al objeto del cono (`+8…+0xc`, `+0xe…+0x12`) y la partida guardada los escribe (`FUN_0059a1d0`).

`MSGA_GETOBJVISTAAMPLITUDQUESITOS` (`FUN_005b7270`) es lo mismo con el rango base y sin la cabeza: es la que usa `ClassVisionVista` para decidir si un bicho tiene vista que enseñar.

## El barrido de la cabeza: `AcVigilar` (observado)

Lo que mueve el cono de lado a lado mientras el cuerpo está quieto. Solo gira la cabeza de la vista: el sprite no cambia.

- **Claves** (lector `FUN_0053ca20`, enteros truncados): `ANGBARRIDO` (`+0x28`, `+0x2c`), `DEMORA` (`+0x30`) y `VISTAELIPTICA` (`+0x78`). **Por defecto** (constructor `FUN_0053cb90`): 50, 100 y 1.
- **Cada tick en calma** (`FUN_0053da10`, con `+0x34 == 0`): el reloj `+0x18` sube 1 y `FUN_0053d8b0`, solo si `DEMORA > 0` y `ANGBARRIDO > 0`, calcula

  ```
  ángulo = sin(2π · (reloj mod DEMORA) / DEMORA) · ANGBARRIDO        (+0x84)
  ```

  y se lo manda a la vista con `MSGO_VISTA_SETANGCABEZA_CHANGEMOD`, junto con el rango para ese ángulo (×1000, en entero) y su carisma como prioridad. `DEMORA` es el periodo en ticks (ida y vuelta) y `ANGBARRIDO` la amplitud en grados a cada lado.
- **Fase inicial**: el reloj empieza en `(T[s & 15] + 20) · 5`, con `s` la suma de las letras del nombre del bicho y `T = 0 4 3 0 2 1 1 4 2 0 2 4 2 0 3 1` (`0x76a330`). Cada soldado empieza el barrido en un punto distinto.
- **La vista** (`FUN_005b7730`): con prioridad mayor o igual que la que ya tiene en el tick (`+0x78`), guarda el ángulo como objetivo de la cabeza (`+0x80`). El rango (`+0x64`) lo cambia siempre.
- **El giro** (método 4 de `Vista01`, `0x5b7700` → `FUN_005b5b80`, que además devuelve la prioridad a −1): la cabeza (`+0x6c`) va hacia el objetivo por el lado corto, **`.PASO` grados por tick como mucho** (90 por defecto). Un barrido de 50° en 50 ticks gira como mucho 6,3° por tick, así que la cabeza sigue al objetivo sin retraso.
- **Vista elíptica** (`FUN_0053cd60`): con `VISTAELIPTICA` distinto de 0 y `SKILL` distinto de 2, el rango depende del ángulo de la cabeza: `r = a·b / √(b²·cos²θ + a²·sin²θ)`, con `a` = rango base y `b = a / 3`. Con `SKILL` 0, además ×0,75. Con 800 de base: 800 de frente, 335 a 50°. **El cono se acorta al girar la cabeza.**
- **`SKILL`** es `ClassEngineJuego+0x54`: su constructor lo pone a 1 (`0x599233`) y pasa de misión en misión (`FUN_0059a070`). Con 1, elipse sí, sin el ×0,75.
- **Un hueco de macro vacío** (`.ANGBARRIDO $AngBarrido` sin valor): el lector (`FUN_005af720`) cuenta los elementos del valor antes de sustituir la variable, y `FUN_005aeb10` lo vacía porque la variable no tiene valor. La clave "existe" y `strtod("")` da 0, así que **`ANGBARRIDO` = 0 y no barre**.

En MAPA0000:

| Quién | `ANGBARRIDO` | `DEMORA` | Elíptica | Barre |
| --- | --- | --- | --- | --- |
| `BAP2` y `BANPE2` (7 centinelas) | `$AngBarrido` vacío → 0 | 100 | sí | **no** |
| Las dos patrullas (`.VIGILARDEF`, que lee `FUN_005bec90` y reciben todos los miembros) | 50 | 50 | sí | sí: ±50° cada 2,5 s |
| Ametrallador del nido (`ART_AMETRALLADORA`) | 60 | 100 | no | sí: ±60° cada 5 s |

## En el port

**El ojo, en táctil.** No hay botón: se toca directamente al soldado.

- Tocar a un soldado con vista enciende su cono. Tocar a otro lo cambia: **solo hay uno**, como en el original.
- **Volver a tocar al mismo lo apaga.** En el original eso no lo apaga (hay que hacer clic derecho en el botón del ojo); aquí no hay botón, así que el segundo toque hace de clic derecho. Es la única diferencia de comportamiento.
- Tocar a un soldado no da orden de moverse al boina verde ni cuenta como medio doble toque.
- En una patrulla, el cono es el del miembro tocado: cada soldado tiene su propia vista, como en el original.
- El cono se rehace con cada tick, desde la posición del tick (no la interpolada), y se ve también en pausa. Barre y se acorta al girar la cabeza como en el original: en MAPA0000, los soldados de las patrullas. Con la capa "Entidades" apagada no se ve ni se puede tocar.

Código:

- [entities.ts](../../src/formats/entities.ts): `entityVision` lee el `Vista01` de una entidad (o los valores por defecto para una patrulla), con `VISION_DEFAULTS`.
- [vision.ts](../../src/sim/vision.ts): el estado de la vista de cada unidad (`Unit.vision`: rango y apertura actuales y base, cabeza, altura de los ojos), el cono de un tick (`visionCone`), sus quesitos (`coneWedges`), en qué zona cae un punto del suelo sin nada en medio (`coneZone`) y los colores (`VISION_COLORS`).
- [watch.ts](../../src/sim/watch.ts): `AcVigilar` en calma (`Unit.watch`: barrido, periodo, elíptica y reloj, que empieza según el nombre). Cada tick apunta la cabeza (`stepWatch`), con el rango elíptico (`sweepRange`), y la vista la gira `.PASO` grados como mucho (`turnHead`). `entityWatch` ([entities.ts](../../src/formats/entities.ts)) lee las claves de la acción o el `.VIGILARDEF` de la patrulla.
- [visionCone.ts](../../src/sim/visionCone.ts): la forma del cono sobre el mapa. Por quesito: el recorrido por el SEC y el perfil con la marca de tramo entero, la fusión de tramos, y los trozos (`conePieces`): los tramos enteros como triángulos sobre el sector de los ojos, los demás recortados con cada sector pintado y juntados por tramos seguidos, todos partidos en cerca y lejos. Los flags internos de un sector están en `sectorVisionFlags`.
- [visionLayer.ts](../../src/engine/game/visionLayer.ts): pinta los trozos, con los vértices truncados a píxeles del mapa, en una textura a 1:1, con los colores pasados por RGB565 y al 50 % sobre el mapa. Encima vuelve a pintar, recortados a la forma del cono, los objetos del mapa que el orden de dibujado pone delante de algún trozo.

Coste (MAPA0000, los 13 alemanes mirando en 120 direcciones): de media entre 8 y 33 trozos por cono, como mucho 85, y menos de 1 ms por cono. Recortando cada triángulo con cada sector salían hasta 242.
- [unitPick.ts](../../src/engine/game/unitPick.ts): qué personaje hay bajo un toque (su cuerpo en pantalla, no solo los pies).

Supuestos y diferencias:

- El perfil se calcula como la envolvente exacta de las aristas en `(v, 1/u)`, donde una arista es una recta, y no con la inserción tramo a tramo del juego. El resultado es el mismo salvo redondeos.
- Para el orden de dibujado, cada trozo es la envolvente convexa de sus puntos.
- Los tramos que se juntan en un sector se recortan como un solo polígono (ojos y extremos de los tramos), que cubre lo mismo que la unión de sus triángulos recortados. Cómo los une `FUN_005fcd40` no se ha leído.
- "Dentro del sector" (`FUN_00610870`, en `FUN_005fb030`) incluye el borde.
- La mezcla al 50 % se hace en 8 bits (`alpha 0,5`) sobre el color pasado por RGB565: difiere del juego en el bit bajo de cada canal.
- Los vértices se truncan como en el juego, pero el relleno lo hace la GPU por centro de píxel. Con vértices enteros cubre los mismos píxeles que los tramos `[x0, x1)` del juego, salvo en los bordes inclinados.
- `bicho+0x58` es la `.H` del `.VOLCOLISION` (29 sin ella).
- En cada tick, `AcVigilar` va después de los comportamientos y la vista gira la cabeza justo después.
- `AcVigilar` barre también mientras el soldado anda (la patrulla), porque no se ha visto nada que lo pare en calma.
- Solo se usa `TIPOTERRENO` 0 (MAPA0000 no lo cambia).
- Una clave del `Vista01` que queda como `$Nombre` sin valor cuenta como ausente.

No se hace: los sectores superpuestos (flag 2, puentes), la vista vertical (`.ALT`), el zoom, el `AcVigilar` en alerta (seguir a un enemigo), el ametrallador (es parte del nido y no se simula), el `TESTIGO`, `Vista02` y `Vista03`, ni nada de la detección.

## Abierto

- Qué hace el `TESTIGO` (`ACTESTIGO`, `FUN_005328a0`) y para qué sirve el ojo sobre el suelo.
- Para qué sirven los argumentos 40 y 10 de `FUN_005fdf80` (`+0x24` y `+0x28` del quesito): no intervienen en la forma.
- En qué orden corren en el tick las acciones y los órganos (la cabeza podría ir un tick por detrás del objetivo).
- Cuándo cambia `TIPOTERRENO` a 1.

## Direcciones

| Qué | Dirección |
| --- | --- |
| Botones de la interfaz (ojo `0x28`, cámara `0x29`, info `0x2a`) | `FUN_005eb370` |
| Pulsación pendiente: fijar / ejecutar con el clic | `FUN_005e5190` / `FUN_005eb880` |
| `ClassPulsacionPendienteOjo`: clic / iluminar botón / destructor | `FUN_005e57d0` / `FUN_005e5780` / `FUN_005e69b0` (vtable `0x6f959c`) |
| `MSG_VISIONDINAMICA` en el motor / guardar el bicho | `FUN_00594d10` / `FUN_005f94d0` |
| `ClassVisionVista`: constructor / mensajes / redibujar cada frame / quesitos | `FUN_005f9a00` / `FUN_005f8ea0` (vtable `0x6fadc0`) / `FUN_005f9a70` / `FUN_005f9600` |
| Un quesito: construir / espacio del quesito / recorrido por el SEC / ¿tapa? | `FUN_005fdf80` → `FUN_005fdb30` / `FUN_005fa0a0` / `FUN_005fd100` / `FUN_005fc090` |
| Perfil: insertar / fusionar / profundidad en una `v` | `FUN_005fada0` → `FUN_005fa800` / `FUN_005fa6a0` / `FUN_005fa1c0` |
| Desmarcar tramos enteros | `FUN_005fb030` (desde `FUN_005fd100`) |
| Otros constructores de quesitos | `FUN_005f8740` (de 10°, elíptico), `FUN_005fde00` |
| Trozos por sector / cerca y lejos | `FUN_005fda30` → `FUN_005fd550` (`FUN_005fb890`, `FUN_005fcd40`) / `FUN_005fc310` (corte `FUN_005fa5b0`) |
| Trozo como volumen / su dibujo / relleno / tramo al 50 % | `FUN_005fed50` → `FUN_005fe380` / `FUN_005fe920` / `FUN_00636460` / `FUN_006346d0` |
| Colores: fijar / por `TIPOTERRENO` / guardar | `FUN_00594380` / `FUN_005945d0` / `FUN_0059a1d0` |
| Flags internos del sector | `FUN_006143c0` (`0x61466b`) |
| `ClassVista01`: constructor / lectura / mensajes | `FUN_005b6820` / `FUN_005b6150` / `FUN_005b7730` (vtable `0x6f5c84`) |
| Cono (`QUESITOS`) / con el rango base (`AMPLITUDQUESITOS`) | `FUN_005b71c0` / `FUN_005b7270` |
| Vista de los miembros de una patrulla | `FUN_004672f0` → `FUN_00466e20` |
| `AcVigilar`: constructor / lectura / tick / barrido / rango elíptico | `FUN_0053cb90` / `FUN_0053ca20` / `FUN_0053da10` / `FUN_0053d8b0` / `FUN_0053cd60` |
| Vista: girar la cabeza | `Vista01` método 4 (`0x5b7700`) → `FUN_005b5b80` |
| Hueco de macro: leer el valor / sustituir la variable | `FUN_005af720` / `FUN_005aeb10` |
| `SKILL` | `ClassEngineJuego+0x54`, 1 en el constructor (`0x599233`) |
