# La vista de los soldados y el ojo

Qué ve cada soldado (el órgano `.VISTA`), cómo se forma su cono, cómo lo enseña el botón del ojo del original y qué elementos detecta cada tick. Lo que hace con lo que ve (el cerebro) está en [soldados.md](soldados.md). Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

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
- **Zoom** (`FUN_005b7730`): `MSGO_VISTA_ZOOMIN(r)` con `|r|` ≥ 0,001: rango = `r` entre el base y el doble, y apertura = la base · rango / (rango base + 0,1), 5° como mínimo (`0x5b7c96`: `fdivp` y `fmul` por `+0x74`); sin rango, el doble de rango y la mitad de apertura, salvo si ya tiene zoom. Pone `+0x7c` = 1. `MSGO_VISTA_ZOOMOUT` vuelve a los valores base y `+0x7c` = 0. `MSGO_VISTA_SETANGCABEZA(ángulo, prioridad)` fija la cabeza (con la regla de la prioridad, abajo) y, sin zoom, devuelve el rango base; `..._CHANGEMOD(rango·1000, ángulo, prioridad)` pone siempre su rango.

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

## La detección (observado)

La forma del cono (arriba) es solo lo que se dibuja. Lo que el soldado ve lo decide otro pase, cada tick, sobre los elementos del mundo.

### El pase de cada tick (`FUN_005b7440`)

1. `+0xa0` = rango². `FUN_005b5ed0` calcula la franja vertical (`z ± .ALT/2`, `+0x88` / `+0x8c`) y la caja del cono (`+0x90..+0x9c`); `FUN_005b5dc0` (no leída), inf.: las normales de los bordes (`+0xa4..+0xb8`).
2. `FUN_005fe0d0(caja, FUN_005b73a0)` recorre los elementos de la caja y guarda **como mucho 16** en `+0x8` (cuenta en `+0x48`).
3. Si alguno es `FL_OCLUSOR` (`0x800`), quita los que quedan detrás (`FUN_0061e300`).
4. Si su bando es 1 (alemán) y el elemento tiene `FL_VIS_ALIADO` (`8`), le pone **`FL_VISTOAUX`** (`0x2000`). El tick del bicho (`FUN_0055c0a0`) lo pasa a `bicho+0x230`: «visto en el tick anterior», lo que impide camuflarse ([verbos.md](verbos.md)).
5. A cada uno le manda `MSGA_VISTA_ELEMENTOVISIBLE` a su bicho (con el bit `0x400000`, inf. el testigo, `MSGA_HE_VISTO_EL_TESTIGO` al elemento).

### Qué acepta (`FUN_005b73a0`)

- No es su vehículo (`bicho+0x138`).
- **El elemento apuntado en `vista+0x54` se salta la máscara** (lo pone `FUN_005f9d40`, con prioridad, y lo quita `FUN_005f9d60`): se ve sean cuales sean sus flags, si cumple lo demás. El soldado de una patrulla apunta ahí a su referencia en la formación ([patrullas-reaccion.md §1.4](patrullas-reaccion.md#14-los-modos-del-soldado)).
- `flags & vista+0x5c` (la **máscara de visibles**) ≠ 0, o es oclusor. La de los soldados (`FUN_004da390`) es **`0x7fa`**: pisada, aliado, objeto, alemán muerto, aliado muerto, perro, señuelo, casa y alemán atacando. **No ve a los alemanes vivos que no atacan.**
- **Alcance** (`FUN_005b6480`): distancia² horizontal < rango². **Agachado o buceando** (`flags & 0x810000`) o **pisada** (`flags & 2`): rango² × 0,25, solo la zona cerca (la mitad del rango).
- **Ángulo** (`FUN_005b6530`): dentro de los dos bordes con un margen del radio del elemento (`+0x54`), y por delante.
- **Línea** (`FUN_005b6620`), de los ojos a `z + bicho+0x58` del elemento: el SEC (`FUN_006149e0`, **la misma traza que el disparo**, [disparo.md §1.6](disparo.md#16-la-línea-del-disparo-obs)) y, libre, el CHOQ (`FUN_006201c0`). **Los troncos tapan la detección**, aunque no recorten el cono que se dibuja.

Los flags del elemento (`bicho+0x228`): `2` pisada, `8` aliado, `0x10` objeto, `0x20` alemán muerto, `0x40` aliado muerto, `0x100` señuelo, `0x200` casa, `0x400` alemán atacando, `0x800` oclusor, `0x1000` muerto, `0x10000` agachado, `0x800000` buceando.

**La lista que miran los ojos** es `[0x7b72f0]+0x260` (bit `0x10` de `entidad+0x38`): `FUN_005fe0d0` llama a `FUN_005fdff0`, que una vez por tick rehace la rejilla de la caja (`0x7b6a48`) con los elementos de esa lista. Quien sale de ella (`FUN_006199d0`) no se ve a ninguna distancia. Salen el comando **camuflado** (también de `+0x218`, bit 2) y el que **bucea sin que nadie lo vea**: `AuBucear` lo saca al empezar (`FUN_00422b10`) si nadie lo vio en el tick anterior (`bicho+0x230`, `FL_VISTOAUX`) y, mientras bucea y no lo ha hecho, lo intenta cada tick (método 3, `FUN_00422e30` → `FUN_00422840`); al salir del agua vuelve a la lista (`FUN_00422d50`). Un buzo que ya estaban viendo al sumergirse sigue a la vista, a la mitad del rango (`0x800000`), hasta el primer tick en que nadie lo ve. No depende de dónde esté el soldado.

### El vigía (`ClassAcVigilar`, `FUN_0053c350`)

Clasifica cada elemento visto por su bando (`FUN_00559320`: `bicho+0x108`, o `+0x10c` si es 0) y lo reenvía al cerebro:

| Bando | Condición | Mensaje |
| --- | --- | --- |
| 0 | flag `2`, la pisada tiene información activa y su tabla la deja pasar (`FUN_0050e230`) | `MSGA_PISADA_VISTA` |
| 0 | flag `0x200` con ocupantes de bando 2 | `MSGA_CASA_VISTA` |
| 0 | flag `0x100` | `MSGA_SENUELO_VISTO` |
| 1 | flag `0x400` / si no | `MSGA_ALEMANATACANDO_VISTO` / `MSGA_ALEMAN_VISTO` |
| 2 | flag `0x10` con habitáculo / si no | `MSGA_VEHICENEMIGO_VISTO` / `MSGA_ENEMIGO_VISTO` |

El cadáver de un alemán no pasa por el vigía: lo mira el cerebro en `ELEMENTOVISIBLE` ([soldados.md](soldados.md)).

**La tabla de pisadas** (`AcVigilar+0x88`, `FUN_0050e230`): un contador y 15 entradas de 5 `dword` (activa, vida, número entre las de su dueño, ángulo y dueño, lo que la pisada lleva en `AcPisada+0x28..`), a 0 desde el constructor. Vacía, la pisada va a la entrada 0 y pasa. Si no, busca entre las ocupadas una con el mismo dueño; con una en `i`, **compara y escribe la entrada `i + 1`**, no la `i`: pasa solo si su número es mayor que el de esa entrada, y entonces la escribe allí, sin cambiar el contador. Sin ninguna, la añade (si no hay ya 15) y pasa. El efecto: de un comando solo pasan sus pisadas más nuevas que la última que pasó, y la entrada siguiente es compartida, así que con dos comandos se pisan.

### El zoom

El cerebro manda `MSGO_VISTA_ZOOMIN(distancia en el suelo + 30, prioridad 1000)` al ver un cadáver y `MSGO_VISTA_ZOOMOUT` al volver a la calma (§`Vista01`); con la vista fija, `AcVigilar` manda `ZOOMIN(distancia en el suelo + 40)` cada 10 ticks (`FUN_0053c020`). Como el rango queda entre el base y el doble, de cerca el zoom solo deja el rango base. El barrido no usa el rango con zoom: pide el base (`MSGA_GETOBJVISTAAMPLITUDQUESITOS`) y lo pone con `CHANGEMOD`, así que un soldado que barre pierde el rango del zoom en el siguiente tick (la apertura y `+0x7c` se quedan).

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
- **Los mensajes** (`FUN_0053d010`): `SET_ANGULO_BARRIDO(n)` pone `+0x28` = n y `RESTAURAR_ANGULO_BARRIDO` lo devuelve al leído (`+0x2c`). `FIJAR_VISTA` fija la vista en un elemento (`+0x24` = 2, su nombre, su punto en `+0x58`, `+0x34` = 1): cada tick (`FUN_0053c1d0`) la cabeza mira al punto (el ángulo al punto menos el del cuerpo, en ±180, que guarda en `+0x84`). `VIGILAR_ON`, si está activo y con la vista fija, `+0x28` > 0 y `DEMORA` > 0, pone el reloj donde el barrido da el ángulo que tiene la cabeza: `reloj = trunc(DEMORA · asin(clamp(+0x84 / +0x28, −1, 1)) / 2π)`; luego `+0x24` = 2 y `+0x34` = 0. **No vuelve a empezar el barrido.** `VIGILAR_OFF`: de 2 a 1.
- **El vigía** (`FUN_0053c350`) manda como `ENEMIGO_VISTO` cualquier elemento del bando 2, vivo o muerto; con la vista fija, si ve el elemento fijado, actualiza su punto (`+0x58`). Es el cerebro el que distingue al comando muerto ([soldados.md](soldados.md#la-alerta)).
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
- [watch.ts](../../src/sim/watch.ts): `AcVigilar` (`Unit.watch`: barrido, periodo, elíptica, carisma y reloj, que empieza según el nombre). Cada tick (`stepWatch`), libre, apunta la cabeza con el rango elíptico desde el base (`sweepRange`, `setHeadRange`); fija (`fixWatch`, `fixed`, `fixedOn`), mira al punto donde el vigía vio al fijado en el tick (`watchSaw` en `see`, `point`), con un zoom cada 10 ticks, o a (0, 0, 0) hasta que al 4.º tick sin verlo se suelta (`watchOn`, `VIGILAR_ON`). La vista gira la cabeza `.PASO` grados como mucho y devuelve la prioridad a −1 (`turnHead`). `watch.head` es `+0x84`, lo que usa `VIGILAR_ON` para no cortar el barrido. La tabla de pisadas es `footprintNews` (`prints`, con una entrada de más para el desliz del `i + 1`). `entityWatch` ([entities.ts](../../src/formats/entities.ts)) lee las claves de la acción (también `.CARISMA`, 400 si falta) o el `.VIGILARDEF` de la patrulla.
- [visionCone.ts](../../src/sim/visionCone.ts): la forma del cono sobre el mapa. Por quesito: el recorrido por el SEC y el perfil con la marca de tramo entero, la fusión de tramos, y los trozos (`conePieces`): los tramos enteros como triángulos sobre el sector de los ojos, los demás recortados con cada sector pintado y juntados por tramos seguidos, todos partidos en cerca y lejos. Los flags internos de un sector están en `sectorVisionFlags`.
- [visionLayer.ts](../../src/engine/game/visionLayer.ts): pinta los trozos, con los vértices truncados a píxeles del mapa, en una textura a 1:1, con los colores pasados por RGB565 y al 50 % sobre el mapa. Encima vuelve a pintar, recortados a la forma del cono, los objetos del mapa que el orden de dibujado pone delante de algún trozo.

Coste (MAPA0000, los 13 alemanes mirando en 120 direcciones): de media entre 8 y 33 trozos por cono, como mucho 85, y menos de 1 ms por cono. Recortando cada triángulo con cada sector salían hasta 242.
- [unitPick.ts](../../src/engine/game/unitPick.ts): qué personaje hay bajo un toque (su cuerpo en pantalla, no solo los pies).
- [sight.ts](../../src/sim/sight.ts): la detección. `canSee(cono, viewer, elemento, mesh, obstáculos, { mask, height })` → `ok`, `mask`, `range`, `angle` o `line`, con las reglas de arriba: la máscara `VISIBLE_MASK_SOLDIER` (`0x7fa`), el alcance (× 0,25 con `FL.CROUCHED`, `FL.DIVING` o `FL.FOOTPRINT`), la franja `±ALT/2`, los bordes con el radio de margen y la línea con `shotLine` ([shot.ts](../../src/sim/shot.ts), SEC + CHOQ). `sightPass` da los vistos de un tick, 16 como mucho; `classify` es el vigía (`enemy`, también un comando muerto, `footprint`, `decoy`, `german`, `germanAttacking`, `deadGerman`, `enemyVehicle`).
- `see` ([seeing.ts](../../src/sim/world/soldiers/seeing.ts)), cada tick después de mover a todos: cada soldado vivo con vista y `AcVigilar` hace su pase (`Unit.sight`); el cerebro y el arma van después ([soldados.md](soldados.md)). Los elementos (`World.sightTargets`): los personajes que no van en un contenedor ni están fuera de la lista (`Unit.unlisted`: camuflados, o buceando sin que nadie los viera; comandos `FL.ALLY`, agachados o buceando; soldados solo atacando; los que mueren y los muertos con `FL.DEAD` y el flag de alemán o aliado muerto), los señuelos encendidos y en el suelo, y las pisadas lógicas ([pisadas.md](pisadas.md)). Un comando al que ve un alemán tiene `Unit.seen` desde el tick siguiente (`FL_VISTOAUX`): ya no puede camuflarse a la vista de un soldado.
- **La cabeza y el zoom** ([vision.ts](../../src/sim/vision.ts)): `setHead` y `setHeadRange` son `SETANGCABEZA` y `SETANGCABEZA_CHANGEMOD` con su prioridad (`headPriority`, `+0x78`); `zoomIn(vision, rango)` y `zoomOut`, los del original. El orden del port (vigía, giro de la cabeza, y el cerebro al final del tick) da el mismo resultado que el del original (cerebro, vigía, vista): lo que manda el cerebro sigue valiendo cuando el vigía habla en el tick siguiente.
- **El panel** y el ojo: con un soldado tocado, el panel dice su estado, su evento, la alerta frente a NERV, qué ve y, por cada comando, por qué no lo ve (`range`, `angle`, `line`, `hidden` si está camuflado o lo llevan); su cono se pinta con los colores de alerta (`VISION_COLORS[1]`) mientras ve a un comando vivo (**nuestro**). El informe del soldado va en su propio evento (`engine:watched`), aparte del estado del comando seleccionado: se refresca haya o no un comando seleccionado y sigue con el soldado muerto (su cuerpo sigue ahí). Es lo que hace el original con `DialogDebugInfo` (vtable `0x6faedc`, constructor `FUN_005ff5c0`), una ventana de desarrollo atada a un elemento por su id (`+0x28`) que se abre desde la lista de `DialogBichos` (`0x6fae84`, `FUN_005ff9a0`): le pide su estado con `MSG_GETDEBUGINFO` (`FUN_005ffd90`, sola con la casilla `0x3ed` marcada; `FUN_005ffee0`, con el botón `0x3e9`) sea cual sea la selección, y solo se cierra cuando el elemento desaparece del mundo (notificación `0x50`, `FUN_005ffca0`). El original no enseña en ninguna ventana el tick ni el último tiro (el informe de un bicho, `FUN_0055cf80`, da el sector, la energía, el nerviosismo, la posición y los flags): son del mundo, no de un personaje, así que el panel los recibe aparte, en `engine:sim-status`, también sin ningún comando seleccionado; y `engine:unit-status` es `null` cuando no queda ninguno (los muertos salen de la selección), para no enseñar un estado congelado.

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
- **Detección, nuestro:** los 16 que se quedan son los más cercanos (el original, los primeros de la caja, en su orden); un cono de 180° o más es la unión de los dos semiplanos; los oclusores no se hacen (ningún elemento de las dos misiones lo es); el pase va después de que se muevan todos, en el orden de las unidades.

No se hace: los sectores superpuestos (flag 2, puentes), el dibujo de la vista vertical (`.ALT`: la detección sí la usa), el ametrallador (es parte del nido y no se simula), el `TESTIGO`, `Vista02` y `Vista03`, las casas y los perros como elementos visibles.

## Abierto

- Qué hace el `TESTIGO` (`ACTESTIGO`, `FUN_005328a0`) y para qué sirve el ojo sobre el suelo.
- Para qué sirven los argumentos 40 y 10 de `FUN_005fdf80` (`+0x24` y `+0x28` del quesito): no intervienen en la forma.
- En qué orden corren en el tick las acciones y los órganos (la cabeza podría ir un tick por detrás del objetivo).
- Cuándo cambia `TIPOTERRENO` a 1.
- `FUN_005b5dc0` (las normales del cono) y el orden de la caja de `FUN_005fe0d0`, que decide qué 16 se quedan.
- El bit `0x400000` y `MSGA_HE_VISTO_EL_TESTIGO`.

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
| Depuración de un elemento: `DialogDebugInfo` / lista `DialogBichos` | `FUN_005ff5c0` (refresco `FUN_005ffd90`, `FUN_005ffee0`; borrado `FUN_005ffca0`) / `FUN_005ff9a0` |
| Pase de la vista / franja y caja / normales (no leída) | `FUN_005b7440` / `FUN_005b5ed0` / `FUN_005b5dc0` |
| Qué acepta / alcance / ángulo / línea | `FUN_005b73a0` / `FUN_005b6480` / `FUN_005b6530` / `FUN_005b6620` (SEC `FUN_006149e0`, CHOQ `FUN_006201c0`) |
| Recorrer la caja / quitar lo de detrás de un oclusor | `FUN_005fe0d0` / `FUN_0061e300` |
| `FL_VISTOAUX` → visto el tick anterior | `FUN_0055c0a0` (`bicho+0x230`) |
| El vigía / bando de un elemento | `FUN_0053c350` / `FUN_00559320` |
| Máscara de visibles de los soldados | `FUN_004da390` (`0x480 \| 0x37a`) |
