# Pisadas en la nieve

Cómo deja `Commandos.exe` huellas en la nieve: quién las deja, qué datos guarda, cuánto duran y cómo se pintan. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce de lo observado o de los datos y falta comprobarlo. Las direcciones son las de la función real, no las de su *thunk* `E9`.

## Resumen

Hay **dos sistemas independientes**. Los dos solo actúan sobre sectores del SEC de tipo 2 (`SNOW`, nieve o arena):

1. **Marcas visibles** (`AcPisar` → gestor `GESTORMAPDRAW`). Es lo que ve el jugador: píxeles del suelo oscurecidos. No son entidades, sino entradas de un búfer circular que oscurece la superficie del polígono `BASE` del VOL.
2. **Rastro lógico** (`AcDejarRastro` → entidades con `AcPisada`). Es lo que pueden ver los enemigos: cada cierto trecho se crea un `ClassBicho` con el flag `FL_VIS_PISADA`, que se destruye solo.

| Qué | Marcas visibles | Rastro lógico |
| --- | --- | --- |
| Acción del bicho | `AcPisar` | `AcDejarRastro` |
| Quién la lleva (datos) | comandos, clase `BICHO`, perro, vehículos | solo comandos (`BICHOALIADO`) |
| Cuándo se deja una | distancia ≥ 5 u desde la anterior | distancia > 80 u, o > 40 u con giro > 10° |
| Dónde | sector actual de tipo `SNOW` y pies en el suelo | sector actual de tipo `SNOW` |
| Qué se guarda | `{x, y, dir, vida}` en píxeles del mapa | entidad en `(x, y, z)` + `{activa, vida, nº, ángulo, propietario}` |
| Vida | 500 ticks (25 s a 20 ticks/s, inferido) | 500 ticks y otro más para destruirse |
| Límite | `NPISADAS` (5000 por defecto) entre todas las `BASE`; pisa la más vieja | ninguno en el código visto |
| Aspecto | 6 píxeles oscurecidos al 50 % (frescas) o al 75 % (viejas) | sin gráfico propio (inferido) |

## 1. Quién lleva cada acción (datos)

Recuento de bloques `.CLASS` que declaran cada acción en todos los `.MIS` y `.MAC`:

| Acción | `BICHOALIADO` | `BICHO` | `MACRO` | `.MAC` |
| --- | --- | --- | --- | --- |
| `acPisar` | 53 | 27 | 8 | `PERRO` y todos los vehículos (con `.VEHICLE`) |
| `acDejarRastro` | 53 | 0 | 3 | ninguno |

Las dos aparecen siempre con `.CARISMA 1` en los aliados (`.CARISMA 100` o `200` en el perro y los vehículos). Que los enemigos (`BICHO`) no dejan rastro lógico es lo que dicen los datos, no una regla del código.

## 2. Marcas visibles: `AcPisar`

### 2.1 Estado (observado)

`ClassAcPisar` (vtable `0x6ee76c`, constructor `FUN_00520230`), sobre la base `ClassAccion`:

| Offset | Campo | Valor inicial |
| --- | --- | --- |
| `+0x1c` | bicho propietario | |
| `+0x08` | mundo; `mundo+0x1448` = gestor de pisadas | |
| `+0x24` | estado: 2 = activa, 0 = apagada | 2 |
| `+0x28` | semilla del RNG | ver abajo |
| `+0x2c` | contador de pasos (su paridad elige el pie) | el constructor no lo inicializa |
| `+0x30` | 1 = modo persona, 0 = modo vehículo | 1 |
| `+0x38` | número de puntos de contacto (vehículo, máx. 10) | 0 |
| `+0x3c` | 10 × 0x18 bytes: puntos de contacto del vehículo | 0 |
| `+0x12c..+0x134` | posición `(x, y, z)` de la última marca (persona) | 0 |

- **Semilla** (`FUN_005c08f0`, sobre el nombre del bicho en `bicho+0x14`): `s = 0x12345678`; por cada carácter `c` (con signo), `s = ((s << 8) + c) XOR 0x12345678`.
- **El nombre** (`bicho+0x14`, observado): el constructor base de las entidades (`FUN_006214c0`) copia el nombre con que se crean, `strncpy(+0x14, nombre, 0x20)`, y pone un 0 en `+0x33`, así que guarda **31 caracteres** como mucho. El cargador de la misión (`FUN_005acc30`) crea cada elemento con su `.TOKEN` (`FUN_0055ca10`). Los miembros de una patrulla (`FUN_0046aac0`) se llaman con el prefijo `TOKEN_` (`PATRULLA(A)_`, `(B)_`… si la patrulla no tiene token) y un contador de 4 cifras por prefijo (`FUN_00570b80`, `"%s%04ld"`), que sube antes de usarse (`FUN_00570910`): el cabo es `TOKEN_0001` y sus soldados `TOKEN_0002`, `TOKEN_0003`… El mundo vacía los contadores al empezar una misión (`FUN_00599bf0`, desde `FUN_0059a070` antes de cargarla).
- **RNG** (`FUN_005c0930`): `s = s·0x343FD + 0x269EC3; return (s >> 16) & 0x7FFF` (el `rand` de MSVC, con estado propio).
- **Inicialización desde el MIS** (`FUN_0051ff80`, vtbl 1): sin `.VEHICLE`, `+0x30 = 1` (persona). Con `.VEHICLE [ [ .POS [ x y ] ] … ]`, `+0x30 = 0`, y cada `.POS` (máx. 10) se guarda en polar: radio `sqrt` en `+0x10` y ángulo (`FUN_0046c580`) en `+0x14` del punto.
- **Mensajes** (`FUN_0051fcf0`, vtbl 4): `MSGA_ARGG` y `MSGA_VAS_A_SER_TRANSMIGRADO` ponen el estado a 0. `MSGA_TRANSMIGRATE` lo pone a 2 si estaba a 0 y el bicho no tiene `FL_MUERTO` (`bicho+0x228 & 0x1000`). La condición exacta del caso `VAS_A_SER_TRANSMIGRADO` mira también el estado y `FL_MUERTO`, y acaba igual a 0.

### 2.2 Tick (observado)

`FUN_00520580` (vtbl 3): con `+0x30 ≠ 0` llama al modo persona (`FUN_00520410`) y, si no, al modo vehículo (`FUN_005204c0`).

**Modo persona** (`FUN_00520410` → `FUN_0051f630`). Se deja una marca si se cumple todo esto:

1. `estado == 2`.
2. `bicho+0x138 == 0`. Ese campo vale ≠ 0 mientras el bicho está dentro de un habitáculo (lo escribe `AcUsaHabitaculo` al entrar y lo pone a 0 al salir).
3. Existe el gestor (`mundo+0x1448`).
4. El bicho tiene sector actual (`bicho+0xe4`) y ese sector tiene `BASE` (`sector+0x4c ≠ 0`). **Solo los sectores de tipo 2 tienen `BASE`** (§3.1), y esa es la única condición de nieve del modo persona.
5. **Pies en el suelo:** `z − 2,0 < kx·x + ky·y + bz`, con `(kx, ky, bz)` en `sector+0x20/+0x24/+0x28` (ver §6 sobre el orden de los coeficientes).
6. La posición ha cambiado desde la última marca (comparación exacta de `x`, `y` y `z`).
7. `|(x, y) − última.(x, y)| ≥ 5,0` (solo en el plano XY).

Si se cumple, en este orden:

1. `última = posición`; `pasos++` (`+0x2c`).
2. `(px, py)` = proyección de la posición con la cámara del mundo (`FUN_0051f4e0`, el objeto `[0x7b72f0]+0x140`). Son enteros en píxeles del mapa.
3. **Dirección:** `f` = ángulo del bicho en grados (`bicho+0x44`). `a = f + 22,5`; si `a > 360` → `a −= 360`; si no, y `a > 180` → `a −= 180`. `dir = trunc(a / 45)`, que da 0–3 (y 4 solo si `a` es exactamente 180). La orientación queda plegada a 180°: una huella y la del sentido contrario son iguales.
4. **Pie:** `r = (pasos impar ? −3 : +3) + ((rand() & 3) − 1)`, así que `r ∈ {−4…−1}` o `{2…5}`.
5. **Desplazamiento lateral:** `θ = (f + 90)°`; `dx = trunc(cos θ · r)`, `dy = trunc(sin θ · r)` (`__ftol2`, trunca hacia 0). El desplazamiento se calcula con el ángulo de mundo, pero **se suma en píxeles ya proyectados**.
6. Se añade `{px + dx, py + dy, dir}` al pool A de la `BASE` del sector (`FUN_00578f30` → `FUN_00578810`).

Inferido: a 2,5 u/tick (andar) sale una marca cada 2 ticks, a 5 u de distancia. Corriendo (6 u/tick) sale una por tick, separadas 6 u, porque el código no deja más de una marca por llamada.

**Modo vehículo** (`FUN_005204c0` → `FUN_0051f8c0`). Solo lo usan las acciones con `.VEHICLE`, que en los datos son los vehículos; el perro no lleva `.VEHICLE` y va en modo persona. Con las condiciones 1–4 (sin la del plano), para cada punto de contacto (si no se cumplen, todos los puntos se marcan inactivos):

- Ángulo: `bicho+0x44`. Si la animación actual tiene frames, se usa `frame · 360 / nFrames`.
- Punto = posición + `r·(cos, sin)(ángulo + offset del punto)`. El sector se busca en ese punto (`FUN_00612dd0`); si no tiene `BASE`, el punto se desactiva.
- Desde la última marca de ese punto se avanza en **pasos de 3 unidades** hacia el punto nuevo, con una marca por paso. `dir = round((a + 22,5, envuelto a 360) / 45)`, sin plegar a 180°. Va al pool B (`FUN_00578fa0` → `FUN_00578960`).

Las marcas de vehículo no son pisadas de personaje. Se resumen en §5 porque comparten gestor y porque son las que usan `SNOW`.

## 3. El gestor (`GESTORMAPDRAW`)

### 3.1 Qué sectores admiten marcas (observado)

El cargador del SEC (función que contiene `0x6148dd`, registros de sector de 0x74 bytes) copia el tipo en `sector+0`. **Solo si el tipo es 2** busca, en la lista del mundo `[0x7b72f0]+0x10c`, el primer objeto cuyo nombre empieza por `"BASE"` (`strncmp` de 4 letras) y que contiene el centroide del sector (`FUN_00622460`), y lo guarda en `sector+0x4c`. En cualquier otro tipo, `sector+0x4c = 0`.

Los objetos `BASE*` son los polígonos de suelo del VOL (`POLY "BASE",…`, ver [vol.md](../formatos/vol.md)).

### 3.2 Parámetros del MIS (observado)

`FUN_0057c6a0` lee el bloque `.GESTORMAPDRAW [ … ]` de la misión. Lo llama la carga de la misión si el gestor existe (`0x5adac0`); con el bloque ausente, la búsqueda da un nodo vacío y se usan los valores por defecto (inferido a partir de cómo se tratan las claves que faltan).

| Clave | Si falta | Uso |
| --- | --- | --- |
| `.SNOW n` | 1 | elige la paleta del pool B (§5). **No afecta a las pisadas de personaje** |
| `.NPISADAS n` | 5000 | capacidad total de los pools |

Datos: `.GESTORMAPDRAW [ .SNOW 0 ]` solo aparece en MAPA0004, 0008, 0009, 0013, 0015 y 0019. Ningún MIS pone `.NPISADAS`.

### 3.3 Pools (observado)

`FUN_0057bee0(N)` recorre las entidades `BASE*` (máx. 10), y para cada una crea:

- **Pool A** (personas), 0x14 bytes: `{cap, tail, head, base, items}`, con `cap = N / nBASE` (división entera) e items de 16 bytes.
- **Pool B** (vehículos), 0x198 bytes: `{cap, paleta[64][3] u16, …, tail +0x188, head +0x18c, base +0x190, items +0x194}`, con la misma `cap`.
- Engancha el dibujo: `base+0xf0 = callback`, `base+0xf4 = gestor`.

Item (16 bytes): `{ int x, int y, int dir, int vida }`. `x` e `y` están en píxeles del mapa. El constructor de los items solo pone `x = y = 0`.

**Insertar** (`FUN_00578810`, pool A; `FUN_00578960`, pool B):

```
head = (head + 1) % cap
if head == tail: tail = (tail + 1) % cap   // pisa la más vieja
items[head] = { x, y, dir, vida: 500 }
```

**Tick** (`FUN_00578e40` → `FUN_00578890` por cada pool A, `FUN_00578a00` por cada pool B). Lo llama el frame de partida `FUN_0059bad0` (`0x59bb97`) **solo sin pausa**, una vez por tick:

```
for i = tail; i != head; i = (i + 1) % cap:
    items[i].vida -= 1
    if items[i].vida == 0: tail = (tail + 1) % cap
```

El recorrido y el dibujo cubren `[tail, head)`: **el item de `head`, el más nuevo, no se dibuja ni envejece** hasta que entra otro. Cuando un item llega a 0, `tail` avanza una posición, pero se queda apuntando a ese item ya caducado, que se sigue dibujando (con vida ≤ 0, al 75 %) hasta que caduque el siguiente. Esto es lo que hace el código. El efecto visible (la marca más reciente aparece con un paso de retraso y la última caducada dura un poco más) es inferido.

## 4. Dibujo de las marcas de personaje (observado)

El dibujo de cada `BASE` llama al callback (`FUN_0057be70` → `FUN_0057bd20`). Si la `BASE` está en el gestor y el flag global `[0x76aae0] & 2` está activo, se dibujan el pool A (`FUN_0057b2a0`) y el pool B (`FUN_0057b790`). El flag se inicializa a `0xFFFFFFFF`; no he encontrado escrituras directas, así que su origen (¿opción de detalle?) queda abierto.

`FUN_0057b2a0`:

1. Si `head == tail`, no hace nada.
2. Bloquea la superficie de la `BASE` (`superficie->vtbl[7]`). Son píxeles **RGB565** de 16 bits con `pitch` = `superficie+0x18` píxeles. Al final la desbloquea (`vtbl[8]`).
3. Para cada item de `[tail, head)` que cae dentro del rectángulo de recorte:
   - Sin zoom (`vista+0x48 == 0`): `sx = x − vista+0x30`, `sy = y − vista+0x34`.
   - Con zoom: `sx = trunc((x − vista+0x24) · vista+0x50)`, `sy = trunc((y − vista+0x28) · vista+0x50)`.
   - Índice del píxel ancla: `(base+0x18 + sy) · pitch + base+0x14 + sx`.
   - Solo si `dir < 5`, oscurece los píxeles del patrón:
     - `vida ≥ 251` (frescas, los primeros 250 ticks): `p = (p >> 1) & 0x7BEF`, cada canal al 50 %.
     - `vida < 251`: `p = p − ((p >> 2) & 0x39E7)`, cada canal al 75 %.
   - No hay fundido gradual: dos niveles y desaparición.

Variante según el zoom de la vista (`vista+0x2c`, solo si `vista+0x48 ≠ 0`): `< 0,75` usa el patrón pequeño (`FUN_00579440`, 2 píxeles); `> 2,0` usa el grande (`FUN_005796e0`, 18–20 píxeles); si no, el normal (6 píxeles).

**Patrones** (`#` = píxel oscurecido; el ancla `(0, 0)` es la marca; x a la derecha, y hacia abajo):

| `dir` | Normal (6 px) | Pequeño (2 px) |
| --- | --- | --- |
| 0 | `(−1..1, −1)`, `(−1..1, 0)`: bloque 3×2 | `(−1, −1)`, `(0, −1)` |
| 1 | `(−1,−1) (0,−1) (0,0) (1,0) (1,1) (2,1)`: escalera ↘ | `(−1, −1)`, `(0, 0)` |
| 2 | `(−1..0, −1..1)`: bloque 2×3 | `(−1, −1)`, `(−1, 0)` |
| 3 | `(1,−1) (2,−1) (0,0) (1,0) (−1,1) (0,1)`: escalera ↗ | `(1, −1)`, `(0, 0)` |

```
dir 0    dir 1     dir 2   dir 3
###      ##..      ##      ..##
###      .##.      ##      .##.
         ..##      ##      ##..
```

- La tabla de desplazamientos solo tiene 4 entradas (24 enteros en el patrón normal), pero el código acepta `dir < 5`. Con `dir = 4`, que solo sale cuando `a` vale exactamente 180 (§2.2), lee fuera de la tabla.
- El patrón grande (de 18 a 20 píxeles por dirección) sale del decompilado de Ghidra y no lo he contrastado con el ensamblador.

## 5. Fuera de alcance: rodadas de vehículos (pool B)

Mismo gestor y mismo ciclo de vida (`vida = 500`, búfer circular). Lo alimentan `AcPisar` en modo vehículo y `ClassAcPSTail` (`0x5221d4`, `0x52295b`, `0x522227`…). Lo dibuja `FUN_0057b790` (→ `FUN_0057aa40`, `FUN_0057a210`), que no he analizado.

La paleta del pool B (`FUN_00578ac0`) tiene 64 niveles × 3 colores RGB565 y depende de `.SNOW`:

- `SNOW ≠ 0`, nivel `k = 0..63`, `v = 240 − k`: `c0 = gris(v − 20)`, `c1 = (210 − k, 220 − k, 200 − k)`, `c2 = gris(v)`.
- `SNOW = 0`, nivel `i = 0..63`, `t = i/64`, `s = 1 − t`: `c0 = 144s+104t, 120s+88t, 80s+64t`; `c1 = 152s+104t, 128s+96t, 96s+72t`; `c2 = 152s+128t, 128s+112t, 96s+80t`. Son tonos de arena.

## 6. Rastro lógico: `AcDejarRastro` y `AcPisada`

### 6.1 `AcDejarRastro` (observado)

`ClassAcDejarRastro` (vtable `0x6ecd08`, constructor `FUN_004fbb00`):

| Offset | Campo |
| --- | --- |
| `+0x1c` | bicho propietario |
| `+0x20` | parámetro del constructor que se pasa a cada `AcPisada` (origen abierto) |
| `+0x24` | estado: 2 = activa (inicial), 1 = desactivada, 0 = muerta |
| `+0x28..+0x30` | posición `(x, y, z)` de la última pisada |
| `+0x34` | ángulo del bicho (`bicho+0x44`) en la última pisada |
| `+0x38` | número de pisadas dejadas |

**Mensajes** (`FUN_004fb670`): `MSGA_ARGG` → 0. `MSGA_ACTIVA_PISADAS` → 2 y `MSGA_DESACTIVA_PISADAS` → 1, ambos solo si el estado no es 0. Los manda `AcSerEspia` (`FUN_0052b590`) al propio bicho: activa si `FUN_00559320(bicho) == 2` y desactiva en otro caso. Qué mide esa función queda abierto.

**Tick** (`FUN_004fbc80`). Se deja una pisada si se cumple todo esto:

1. `estado == 2`.
2. El sector actual existe y es de tipo 2: `*(bicho+0xe4) == 2`.
3. La posición ha cambiado desde la última pisada (comparación exacta de `x`, `y` y `z`).
4. Con `d² = Δx² + Δy²`, una de estas dos:
   - `d² > 6400` (más de 80 u), o
   - `|atan2°(Δy, Δx) − ángulo_última| > 10` **y** `d² > 1600` (más de 40 u). Aquí `atan2°` es `FUN_0041efc0`, en grados dentro de `[0, 360)`. La resta no se envuelve: 359° frente a 1° cuenta como 358°.
5. `bicho+0x138 == 0` (fuera de un habitáculo).
6. `*(bicho+0x180)` no vale ni 1 ni 2. Es una estructura `{estado, quién}` que tocan `AcDetenido`, `AcUsaHabitaculo` (que pone 2) e `Intendencia04`. El significado de 1 y 2 queda abierto.

**Crear la pisada** (`FUN_004fb8a0`):

1. `ángulo_última = bicho+0x44`; `última = posición`; `número++`.
2. Nombre: `sprintf("%s%04ld", …)` a partir de los 27 primeros caracteres del nombre del bicho (`FUN_00570b80`).
3. `new ClassBicho(mundo, nombre)` (0x240 bytes, sin plantilla gráfica): posición = la de la pisada. Se registra en el mundo (`FUN_006195e0`, `FUN_00619980`, `FUN_006199f0`) y lleva un volumen de colisión `+0x50 = 2`, `+0x54 = +0x58 = 2,0`.
4. `new ClassAcPisada(entidad, mundo, carisma 200, +0x20, vida 500, número, propietario)`, que se añade a la entidad.

Inferido: andando en línea recta sale una pisada cada 80 u (32 ticks, 1,6 s). Al girar, cada 40 u.

### 6.2 `AcPisada` (observado)

`ClassAcPisada` (vtable `0x6ee6f0`, constructor `FUN_0051f180`):

| Offset | Campo | Valor inicial | Clave al guardar |
| --- | --- | --- | --- |
| `+0x28` | activa | 1 | `.PISADA` |
| `+0x2c` | vida (ticks) | 500 | `.VIDA` |
| `+0x30` | número de pisada | `número` | `.SEQ` |
| `+0x34` | ángulo (grados) | `propietario+0x44` | `.ANGULO` |
| `+0x38` | propietario | | `PROPIETARIO` |

- **Sobre la entidad de la pisada:** `entidad+0xe4 = propietario+0xe4` (mismo sector), `entidad+0x218 = &acción+0x28` (puntero a estos 5 campos), `+0x108 = +0x10c = 0`, flags `+0x228 = (flags & 0xFFFFF801) | 2`. Así se borran todos los `FL_VIS_*` y se pone `FL_VIS_PISADA`. La tabla de flags sale de la depuración (`FUN_0055cf80`): `1 FL_NOSOLIDO`, `2 FL_VIS_PISADA`, `4 FL_VIS_SOLDADOALEMAN`, `8 FL_VIS_ALIADO`, `0x10 FL_VIS_OBJETO`, `0x20 FL_VIS_ALEMANMUERTO`, `0x40 FL_VIS_ALIADOMUERTO`, `0x80 FL_VIS_PERRO`, `0x100 FL_VIS_SENUELO`, `0x200 FL_VIS_CASA`, `0x400 FL_VIS_ALEMAN_ATACANDO`, `0x800 FL_OCLUSOR`, `0x1000 FL_MUERTO`, `0x2000 FL_VISTOAUX`.
- **Tick** (`FUN_0051f000`): si `vida ≥ 1`, `vida--`. Si no, y si `activa`: `activa = 0` y se manda `MSG_DESTRUIR` a la entidad. Vida total: 500 ticks y uno más para destruirla.
- **`MSGA_PISADA_GETINFO`** (`FUN_0051ed80`): copia los 5 campos.
- **Guardar y cargar:** `.PISADA %d .VIDA %d .SEQ %d .ANGULO %g` + `PROPIETARIO` (`FUN_0051e960` / `FUN_0051ead0`), en una lista `LISTAPISADAS` (`FUN_0051eea0` / `FUN_0051ec70`).
- Su destructor pone `entidad+0x218 = 0`.

Inferido: la entidad no se dibuja, porque se crea sin `.GRAPH`. La ven los soldados como un elemento más con `FL_VIS_PISADA`, solo en la zona cerca (la mitad del rango), y su vigía manda `MSGA_PISADA_VISTA` si tiene información y su tabla la deja pasar (`FUN_0050e230`, [vision.md](vision.md#la-detección-observado)); el cerebro va hasta ella y, una vez, sigue 50 más allá en la dirección en que miraba su dueño (`FUN_004e0e00`); escaneando en nieve, va tras una pisada pendiente del último enemigo que vio (`FUN_004df660`, [soldados.md](soldados.md#cadáveres-y-pisadas)). `.SIGUEHUELLAS` y `PERSIGUEPISADAS` no están analizados.

## 7. En el port

Las marcas visibles en modo persona y el rastro lógico (§6). Las rodadas (§5), no.

- **Simulación** ([footprints.ts](../../src/sim/footprints.ts)): `FootprintPool` es el búfer circular (§3.3), `leaveFootprint` es el tick de `AcPisar` (§2.2) y `footprintGround` crea los pools y enlaza los sectores (§3.1). `World` lo ejecuta al final de cada tick, después de mover a los personajes, y luego envejece los pools.
- **Dibujo** ([footprintLayer.ts](../../src/engine/game/footprintLayer.ts)): un `Graphics` en modo `multiply` con los rectángulos del patrón normal, gris 0x80 (marcas frescas) y 0xBF (viejas). Solo se regenera cuando cambia la `version` de un pool.
- **Capas:** el mapa se hornea en dos imágenes, el suelo (`BASE`) y los objetos, y las marcas van en medio. Así los objetos las tapan, como en el juego, donde oscurecen la superficie de la `BASE`.
- **Interruptor:** "Pisadas en la nieve" en el panel de depuración (encendido por defecto).
- **El rastro lógico** ([trail.ts](../../src/sim/trail.ts)): `leaveTrail` es el tick de `AcDejarRastro` (§6.1) y `ageTrail` el de `AcPisada` (§6.2); las pisadas (`TrailPrint`: nombre, propietario, posición, sector, ángulo, número y vida) van en `World.trail`. Cada tick, después de las marcas, envejecen las que hay y deja una nueva cada unidad viva, que no va a cuestas, con `AcDejarRastro` (`carriesAcDejarRastro` en [entities.ts](../../src/formats/entities.ts): los comandos). No se dibujan. Son elementos de bando 0 con `FL.FOOTPRINT`, radio y altura 2, para la vista de los soldados (`World.sightTargets`).

Supuestos del port:

- Un elemento sin `.TOKEN` se llama con la cadena vacía, y la letra de una patrulla sin token cuenta las patrullas anteriores (el `+0xd2c` del mundo, que sube `FUN_00465950`; no está comprobado que lo haga antes de nombrar la siguiente).
- **Quién deja marcas:** solo quien lleva `AcPisar` (`carriesAcPisar`, en [entities.ts](../../src/formats/entities.ts)): un elemento si sus acciones lo dicen, y todos los miembros de una patrulla, porque el juego se lo da al crearlos (`FUN_004684d0`, `FUN_00468da0`; ver [patrullas.md](patrullas.md#patrullas-de-grupo-patrullas-observado)). En MAPA0000 lo llevan el comando, los `BAP2`, los `BANPE2` y las dos patrullas; el artillero del nido no (y además no se simula). `World` lo recibe por unidad (`leavesFootprints`): sin él, `Unit.footprints` es `null`.
- **La semilla** sale del nombre del juego (`MissionEntity.name`, §2.1): el token para los elementos, `PATR_NORTE_0001`… para las patrullas.
- `pasos` empieza en 0.
- Las ranuras vacías tienen dirección −1 y vida 0, así que no se dibujan nunca.
- La proyección a píxeles trunca.
- Los polígonos `BASE*` se recorren en el orden del VOL.
- Capacidad 5000, porque MAPA0000 no trae `.GESTORMAPDRAW`. Para otros mapas habrá que llevar el bloque a los assets.
- Siempre se usa el patrón normal: la cámara solo escala la imagen ya compuesta y no hay zoom de juego.
- No se dibuja la dirección 4.
- Oscurecer multiplicando en 8 bits es lo mismo que las máscaras RGB565 salvo el redondeo de los bits bajos.
- **Rastro, nuestro:** la primera pisada se mide desde donde empieza el comando; el rastro siempre está activo (no hay `AcSerEspia` ni detenidos), y la vuelta 500 + 1 se hace quitándola de la lista.

## 8. Abierto

- Qué miden `*(bicho+0x180)` (1 y 2), `FUN_00559320` (el espía) y `[0x76aae0] & 2`.
- De dónde sale `AcDejarRastro+0x20` (el parámetro de `ctorAccionT`).
- `AcPisar+0x2c` no se inicializa en el constructor, así que el pie del primer paso depende de la memoria.
- **Orden de los coeficientes del plano.** `AcPisar` (`0x520458`) y el cargador del SEC (`0x6148cd`) calculan `x·[+0x20] + y·[+0x24] + [+0x28]`, mientras que la depuración `SECTOR: Z=` (`0x55d037`) calcula `x·[+0x24] + y·[+0x20] + [+0x28]`. [sec.md](../formatos/sec.md) fija el orden con estadística sobre los datos; habría que comprobar qué campo del fichero acaba en `+0x20`.
- El patrón de zoom grande (`FUN_005796e0`) y el dibujo del pool B (`FUN_0057b790`).
- `.SIGUEHUELLAS` y `PERSIGUEPISADAS`.

## Direcciones

| Qué | Dirección |
| --- | --- |
| `AcPisar`: constructor / init MIS / tick / mensajes | `FUN_00520230` / `FUN_0051ff80` / `FUN_00520580` / `FUN_0051fcf0` |
| `AcPisar` modo persona / colocar marca | `FUN_00520410` / `FUN_0051f630` |
| `AcPisar` modo vehículo / colocar marca | `FUN_005204c0` / `FUN_0051f8c0` |
| RNG: semilla por nombre / siguiente | `FUN_005c08f0` / `FUN_005c0930` |
| Nombre del bicho: copia en `+0x14` / nombres numerados / contador por prefijo / vaciar contadores | `FUN_006214c0` / `FUN_00570b80` / `FUN_00570910` / `FUN_00599bf0` |
| Gestor: leer `GESTORMAPDRAW` / crear pools / tick | `FUN_0057c6a0` / `FUN_0057bee0` / `FUN_00578e40` |
| Pool A: insertar / tick | `FUN_00578810` / `FUN_00578890` |
| Pool B: insertar / tick / paleta | `FUN_00578960` / `FUN_00578a00` / `FUN_00578ac0` |
| Dibujo: callback / pool A normal / pequeño / grande | `FUN_0057bd20` / `FUN_0057b2a0` / `FUN_00579440` / `FUN_005796e0` |
| SEC: enlace sector → `BASE` (tipo 2) / buscar `BASE*` | `0x61485d` / `FUN_00622460` |
| `AcDejarRastro`: constructor / tick / crear pisada / mensajes | `FUN_004fbb00` / `FUN_004fbc80` / `FUN_004fb8a0` / `FUN_004fb670` |
| `AcPisada`: constructor / tick / `GETINFO` / guardar / cargar | `FUN_0051f180` / `FUN_0051f000` / `FUN_0051ed80` / `FUN_0051e960` / `FUN_0051ead0` |
| `atan2` en grados | `FUN_0041efc0` |
