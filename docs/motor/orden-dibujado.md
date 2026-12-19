# Orden de dibujado de los volúmenes del mapa

Cómo decide `Commandos.exe` en qué orden se pintan los polígonos del VOL (y con ellos sus tiles). Método y herramientas en [ejecutable.md](../formatos/ejecutable.md); el formato, en [vol.md](../formatos/vol.md).

**Observado** = lo hace el código (se cita la dirección y se ha contrastado con el ensamblador, no solo con el pseudocódigo de Ghidra). **Inferido** = se deduce de lo observado o de los datos y falta comprobarlo.

## Resumen

- El orden de los volúmenes estáticos se calcula **una sola vez, al cargar el VOL** (`FUN_00623020`, llamada desde el cargador `FUN_0061a710`). No se recalcula por frame.
- Es un **orden topológico sobre una matriz N×N** de comparaciones entre pares. Cada par se compara solo si los rectángulos de pantalla de sus tiles se solapan.
- La comparación es geométrica, sobre la huella en planta (polígono de `POINT` o círculo) y el intervalo de alturas `[cz, cz + altura]`. **No usa el orden del fichero salvo para desempatar**, ni el nombre, ni una regla de "lo plano va debajo" para polígonos.
- La comparación **no es antisimétrica** en algunos pares, así que puede haber ciclos. El ordenador no los detecta: en cada paso coge el volumen con **menos** dependencias pendientes, aunque no sean cero, y así rompe el ciclo donde caiga.
- Las entidades se insertan aparte, cada frame, en otra lista (§5, sin terminar de analizar).
- El visor lo reproduce tal cual (§4).

## 1. Datos de cada volumen (`ClassVolumen`, observado)

`ClassVolMapa` (vtable `0x6fc330`, `0x100` bytes, constructor `FUN_00628bd0`) hereda de `ClassVolumen` (vtable `0x6fc320`). Campos que usa el orden:

| Offset | Campo | De dónde sale |
| --- | --- | --- |
| `+0x04` | flags | bit `0x1`: el nombre acaba en `EXP1` (`FUN_006180a0`); bit `0x4`: ningún tile tiene sprite (`FUN_00628620`) |
| `+0x08` | radio | `RADIO` (`0x617350`); **si hay `POINT`, se sobrescribe** con la distancia máxima del centro de la caja a los vértices (`FUN_0062df90`) |
| `+0x0c` | altura | `POLY`, `POLYRAMPA` |
| `+0x14`, `+0x18` | es rampa, altura final | `POLYRAMPA` con más de un vértice; la altura final se limita a `≥ −altura` (`FUN_00618240`) |
| `+0x1c` | nº de vértices | `nVert` |
| `+0x20`, `+0x24` | vértices y rectas de las aristas, relativos al centro | `POINT`, `FUN_0062df90` |
| `+0x34`, `+0x38` | centro de la caja de los vértices, relativo | `FUN_0062df90` (0 si no hay vértices) |
| `+0x3c`, `+0x40`, `+0x44` | `cx`, `cy`, `cz` | `FUN_0062d960`, al cerrar el polígono |
| `+0x48`, `+0x4c` | vértices y rectas en coordenadas de mundo | `FUN_0062d960` |
| `+0xd8`, `+0xdc` | nº de tiles y tabla de tiles (registros de `0x54` bytes) | `TILE` |
| `+0xe0`…`+0xec` | rectángulo de pantalla `x, y, ancho, alto` (enteros) | unión de **todos** los tiles, también los ocultos (`FUN_00628620`), con `x, y` tal como vienen en el fichero: un `y = −1` no se corrige a 0 (el constructor del tile, `FUN_00618a30`, lo copia sin tocar) |

Derivados (observado, `FUN_0062df90`):

- **Centro** de un volumen = `(cx, cy)` + centro de la caja de sus vértices. No es `(cx, cy)` salvo en los círculos.
- **Recta de cada arista** `i → i+1`: `a = Δy / L`, `b = −Δx / L`, `c = −(a·x₀ + b·y₀)`, con `L` la longitud. La normal `(a, b)` apunta **hacia fuera** si los vértices van en sentido horario en pantalla (y hacia abajo). Los 124 polígonos con 3 o más puntos de MAPA0000 van todos en ese sentido.
- **Vértices repetidos**: la arista mide 0 y su recta sale NaN. En el x87 una comparación con NaN no es ni mayor ni menor, y por cómo están escritos los saltos esa arista nunca separa ni deja el centro fuera. Pasa en algunos polígonos `*EXP1` de otros mapas.
- **Techo** = `cz + altura`, y en una rampa con altura final negativa, `cz + altura + alturaFinal` (`FUN_0062d510`, `FUN_0062d610`).

## 2. El ordenador: `FUN_00623020` (observado)

Con los volúmenes en el orden del fichero (`FUN_00622370` los añade al final de una lista, `BASE` incluida):

1. Matriz `M[i][j]` (un byte): `0` en la diagonal y, para `i ≠ j`, `M[i][j] = comparar(this = vol_j, otro = vol_i)`.
2. N veces:
   - Para cada volumen `u` aún no elegido (`M[u][u] == 0`), cuenta cuántos `M[u][j]` valen `1`: los volúmenes que tienen que pintarse antes que `u` y aún no se han pintado.
   - Elige el de **menor cuenta**; si empatan, el primero en el orden del fichero (comparación estricta `<`).
   - Pone a `0` la columna del elegido (deja de contar como pendiente para los demás) y `M[elegido][elegido] = −1`.
   - Lo añade al final de la lista de dibujo (`this+0x1c`, nodos `ClassEnlace<ClassVolMapa>`).

Que la lista se pinta de la cabeza a la cola (la cabeza es lo de más atrás) es **inferido**: es lo único coherente con el significado de las comparaciones (§3), pero no he localizado aún el bucle que la recorre al pintar.

Con un grafo sin ciclos esto es el algoritmo de Kahn desempatando por orden del fichero. Si quedan ciclos, todos los pendientes tienen cuenta ≥ 1 y el elegido se salta alguna restricción.

## 3. La comparación (observado)

`comparar(A, B)` devuelve `1` si **A se pinta antes que B**, `−1` si después y `0` si no hay restricción.

### 3.1 Filtro de pantalla: `FUN_00628710`

Si los rectángulos de pantalla (`+0xe0`…) no se solapan, devuelve 0. El solape es estricto: rectángulos que solo se tocan no se comparan. Si se solapan, salta a `FUN_0062df50`.

### 3.2 Despacho por tipo de huella: `FUN_0062df50`

Un volumen con 0 o 1 vértices es un **círculo** (centro y radio); con 2 o más, un **polígono**.

- A círculo, B círculo → `círculos(A, B)` (`FUN_0062d510`).
- A círculo, B polígono → `−polígono(B, A, anidado = no)`.
- A polígono → `polígono(A, B, anidado = no)` (`FUN_0062d610`).

### 3.3 Dos círculos: `FUN_0062d510`

1. Si `techo(A) ≤ B.cz` → `1` (A queda entero por debajo).
2. Si no, si `A.cz < techo(B)`:
   - `d = centroY(B) − centroY(A)`. Si `d > 0` → `1`; si `d < 0` → `−1`.
   - Si `d == 0`: `1` si `radio(A) < radio(B)`, si no `−1`.
3. Si no → `−1` (A queda entero por encima).

Nunca devuelve 0. Las desigualdades de los pasos 1 y 2 hacen que, con la misma `cz`, un volumen plano (altura 0) vaya siempre antes: así quedan las sombras `ARBOLnnS` debajo de su árbol.

### 3.4 Polígono `P` contra `Q`: `FUN_0062d610`

Con `q` = centro de `Q` y `r` = radio de `Q`, recorre las aristas de `P` (recta `a, b, c`; `s = 1` si `b ≥ 0`, la arista mira al sur, y `−1` si mira al norte):

- **Lado del centro** (`lado`, empieza en 0): si `a·qx + b·qy + c > 0` (el centro está fuera por esa arista), `centroDentro = no` y `lado = s`. Cuando `lado` vale −1 ya no cambia: una arista que mira al norte manda.
- **Separación** (mientras no haya contradicción): `dist = a·qx + b·qy + c`.
  - Si `dist > r`, `Q` queda entera fuera de esa arista.
  - Si `dist ≤ −r`, o `Q` es un círculo, no separa.
  - Si no, separa solo si **todos** los vértices de `Q` dan `≥ 0`.
  - Cada arista que separa vota `s`. Si dos aristas votan distinto, el resultado es 0 y se deja de mirar (`res = 0`).
- **Vertical**: `vert = 1` si `Q.cz > techo(P)`, `−1` si `P.cz > techo(Q)`, y 0 si no. Las desigualdades son estrictas: un volumen plano con la misma `cz` no queda separado. Si `vert ≠ 0`, `centroDentro = no`.

Resultado:

1. Si alguna arista separó (`res ≠ 0`): `0` si `vert` lo contradice; si no, `res`.
2. Si no:
   - Si `vert ≠ 0` y (estamos anidados o `Q` es un círculo) → `vert`.
   - Si `centroDentro` → `−1` si `radio(Q) < radio(P)`, si no `1`: el volumen grande que contiene el centro del pequeño se pinta después.
   - Si estamos anidados → `0`.
   - Si `Q` es un polígono → `−polígono(Q, P, anidado = sí)`: se repite el análisis desde las aristas de `Q`.
   - Si eso da 0 → `lado`.

En resumen: va delante el volumen al que una arista del otro deja **entero al sur**, si todas las aristas que separan están de acuerdo y la altura no lo contradice. Si no hay arista que separe, decide la altura, luego la contención por radio y, en último caso, a qué lado de las aristas cae el centro.

## 4. En el visor

[sortPolys.ts](../../src/engine/map/sortPolys.ts) reproduce §2 y §3 tal cual: misma matriz, mismo desempate, mismos ciclos, coeficientes de las rectas redondeados a `float` y aristas NaN tratadas como en el x87. `toVolume` calcula los datos de §1 y `compareVolumes` es `FUN_0062df50`. En los 23 `MAPAxxxx.VOL` da el mismo orden que un port independiente escrito durante el análisis, salvo en los polígonos con vértices repetidos, donde ese port no imitaba al x87.

Lo que no es del juego:

- **Entidades**: `insertVolumes` las mete en el orden ya calculado, cada una justo detrás del último elemento que se solapa con ella y va antes, sin mover los polígonos. Lo que hace el juego está en §5, sin terminar de analizar.
- **Personaje en movimiento** ([occlusion.ts](../../src/engine/map/occlusion.ts)): usa `compareVolumes` y, cuando no da orden, un criterio propio por la sección de la huella.
- **`BASE`** va siempre en su capa, debajo de todo, aunque el orden la ponga en otro sitio.

### Diferencias con la versión anterior del visor (v2, por huellas)

En MAPA0000, de los 424 pares con rectángulos solapados (sin `BASE`), la v2 coincidía en 297, no ponía restricción en 114 y contradecía al juego en 13:

- **Las contradicciones venían de una regla de la v2** ("un volumen plano nunca tapa a uno con altura"). El juego **no la tiene para polígonos**: la sombra plana de una casa (`NONAME` de altura 0) que queda al sur de la casa se pinta después que la casa (`CASA01A`/`#137`, `CASA01B`/`#66` y `#138`, `CASA02B`/`#69` y `#141`). Con círculos sí sale el mismo efecto (§3.3).
- **10 pares no antisimétricos** (`comparar(A, B) == comparar(B, A)`), casi todos con volúmenes de explosión `*EXP1` o con `NONAME`. Producen ciclos: en MAPA0000 el ordenador elige 35 veces con dependencias pendientes. Por eso, por ejemplo, `ARBOL19` se pinta antes que su sombra `ARBOL19S` aunque la comparación del par diga lo contrario.
- **En el orden final**, 19 pares cuyos tiles visibles se solapan quedaban en distinto orden.

## 5. Entidades (observado en parte)

Hay dos variantes del filtro de pantalla con el rectángulo de la entidad en `+0xf4`…`+0x100`: mapa contra entidad (`FUN_00628780`) y entidad contra entidad (`FUN_00628ac0`, que antes compara `+0xdc` y devuelve la diferencia si no son iguales). Las dos acaban en la misma `FUN_0062df50`.

`FUN_00622790` inserta un nodo en una lista global (cabeza `0x7b7554`, cola `0x7b7550`; nodos con nivel en `+0x88`, siguiente en `+0x8c` y anterior en `+0x90`). Usa `FUN_006222f0`, que filtra con `FUN_00621fe0` y guarda hasta 15 resultados de comparación por nodo.

Esa lista se rehace en cada fotograma (`FUN_00622c50`): primero los volúmenes del mapa, en el orden de `FUN_00623020`, y luego los bichos, todos los que se ven, insertados uno a uno con `FUN_00622b00` → `FUN_00622790` (hasta 600). Los que tienen el bit `0x1` en sus flags (los `*EXP1` y los trozos de una casa) se guardan aparte (`FUN_006220a0`, hasta 100; no los del bit `0x4`) y se insertan al final, en su orden. Después, `FUN_006224e0` la pinta. El volumen de un bicho es el de su gráfico (`gráfico+0x4c`), que `FUN_00558d40(alto, radio)` deja en un círculo ([explosiones.md §1.13](explosiones.md#113-la-lista-de-dibujo-y-el-volumen-de-cada-bicho-obs)).

**Abierto**: cómo usa los niveles (`+0x88`) la inserción.

## Abierto

- El bucle de dibujo que recorre la lista ordenada: confirmar que va de la cabeza a la cola y que `BASE` no se pinta ahí (la `BASE` es una superficie aparte, ver [pisadas.md](pisadas.md)).
- Si los volúmenes `*EXP1` (flag `0x1`) se pintan o se saltan; en todo caso sí participan en el orden, insertados al final (§5).
- `POLYZOOM` (`FUN_00618390`) y `FUN_0062db10` (ajustes de rampa).
- Los niveles de la inserción de las entidades (§5).
