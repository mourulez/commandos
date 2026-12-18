# ANM: animaciones de un elemento

`DATOS/RECURSOS/ELEM/<NOMBRE>.ANM`, con los sprites en `<NOMBRE>.WAD` (mismo formato que el [WAD de mapa](wad.md)). Texto con CRLF, una sentencia por línea.

Código: [src/formats/anm.ts](../../src/formats/anm.ts). Lee los 174 ANM de `ELEM` y los 170 WAD.

## Estructura — confirmado

```
{
NUM_SEQUENCES n
SEQUENCE "NOMBRE",nFrames,a,b                        en bucle (ANDAR, CORRE, FUMAR…)
NLSEQUENCE "NOMBRE",nFrames,a,b                      sin bucle (MUERTE1, DISPARAR, REPOSO…)
CHAINSEQUENCE "NOMBRE",nFrames,a,b,"DESDE","HASTA"   transición entre dos secuencias
NHOTSPOTS k                                          (opcional, antes del primer FRAME)
FRAME d                                              d sprites: uno por dirección
SPRITE "XXXX0000.RLE",dx,dy,flags
SIZESPRITE "XXXX0000.RLE",dx,dy,p,q,flags            variante con dos números más
HOTSPOT x,y,c                                        k líneas tras cada sprite
}
```

- **Contrastado con el ejecutable** ([ejecutable.md](ejecutable.md)): el juego lee cada línea con `sscanf` y estos formatos exactos, así que todos los números son enteros:
  `NUM_SEQUENCES %l` · `SEQUENCE %s,%l,%l,%l` · `NLSEQUENCE %s,%l,%l,%l` · `CHAINSEQUENCE %s,%l,%l,%l,%s,%s` · `FRAME %l` · `SPRITE %s,%l,%l,%l` · `SIZESPRITE %s,%l,%l,%l,%l,%l` · `NHOTSPOTS %l` · `HOTSPOT %l,%l,%l`.
- `d` vale 1 en objetos, 8 en personajes, 16 y 2 en algunas secuencias de los comandos, 24 en la ametralladora y en la pose `CANONERO` del cabo, y 48 en el camión.
- El parser comprueba los frames de cada secuencia y los sprites de cada frame. Hay dos incoherencias en los datos que solo se avisan:
  - En `METRALLA.ANM` (`DISPARA`), el segundo frame no trae los `HOTSPOT` que declara la secuencia.
  - `TPNZ3.ANM` declara 3 secuencias y trae 4 (`REPOSO` dos veces).
- `a,b` (p. ej. `ANDAR`,8,**33**,**0**; `FUMAR`,20,**0**,**80**) se guardan en `unknown` sin nombre. Ver [`a,b`](#ab--contrastado-en-parte).

### Lo que el juego hace al cargar — confirmado (ejecutable)

- **Bucle:** `SEQUENCE`, `NLSEQUENCE` y `CHAINSEQUENCE` llaman a la misma función, con bucle = 1 en `SEQUENCE` y 0 en las otras dos. `DESDE` y `HASTA` solo los rellena `CHAINSEQUENCE`.
- **Hotspots:** como mucho **5** por sprite (`NHOTSPOTS` ignora un valor ≥ 5). `HOTSPOT x,y,c` guarda las tres cifras tal cual en la ranura siguiente del sprite; `c` no se transforma.
- **`SIZESPRITE` frente a `SPRITE`:** los dos rellenan el mismo registro de sprite. `SIZESPRITE` guarda `p,q` en dos campos que `SPRITE` deja a 0. Qué hace el motor con ellos sigue [abierto](#abierto).
- **Sprite que falta en el WAD:** la búsqueda devuelve −1 y el juego llama a su rutina de error (no se ha comprobado si aborta o solo avisa).

### `flags` — confirmado (ejecutable)

Vale 0, 1, 2 o 3. El juego no guarda `flags` tal cual: lo traduce a los bits de dibujo que usa también el VOL.

| Bit en el ANM | Bit de dibujo | Equivale en el VOL a |
| --- | --- | --- |
| `flags & 1` | `0x10` | `X` del `TRANSF` (espejo horizontal) |
| `flags & 2` | `0x08` | `L` del `TRANSF` |

- **El bit 0 es el espejo horizontal**, el mismo que la `X` de los TILE.
- **El bit 1 es la misma marca que la `L` de los TILE.** Solo aparece en efectos (`DISPARO`, `EXPLOS1`, `FUEGO`, `CHAPOTEO`, `HELICE`, `LINTENNA`…). Qué hace al pintar (el visor supone mezcla aditiva) está [abierto](vol.md#abierto) en el VOL; la respuesta vale para los dos. El port pinta sumado todo sprite con ese bit, también los vivos (`LiveUnitView`: la explosión de la bomba y del barril, las llamas del camión).
- El ANM no tiene equivalente del volteo vertical (`Y` del VOL, bit `0x20`).

Se guarda tal cual en `flags`, y `mirror = flags & 1`.

### `a,b` — contrastado en parte

**En el ejecutable (confirmado):** se guardan en la secuencia **convertidos a `float`** (`a` en `+0x74`, `b` en `+0x70`). Al instanciar una animación se copian a una tabla propia de cada entidad, lo que deja que el juego los cambie en tiempo de ejecución (hay mensajes como `MSGA_PATRULLA_SETVELFACTOR`).

**En los datos (observado en las 825 secuencias de los 174 ANM):**

- **`a` y `b` no van juntos.** Solo 5 secuencias tienen los dos distintos de 0, con valores claramente basura (`MOTORISTA` −9791, `NEW(0)` −11823).
- **`a ≠ 0` solo en secuencias de desplazamiento**, y en ellas `b = 0`: `ANDAR` (15, 33, 40), `CORRE` (55, 75), `ARRASTRARSE` (30, 35), `LLEVABARRIL` (30, 33), `LLEVARMUERTO` (25, 33), `EMBARCADO` (40, 65), `MUEVE`, `AUTOGIRO`, `METRALLETA` (40). Encaja con una velocidad: la animación avanza con la distancia recorrida.
- **`b` en el resto se comporta como una duración en ticks:** `b = 2 × nFrames` en 336 secuencias, 10 por cada 3 frames en 212 y `b = nFrames` en 36. `b = 0` en 101.

**Unidades — confirmado (ejecutable):** `a` es la distancia en unidades de mundo que recorre un ciclo completo y `b` la duración del ciclo en ticks. El frame es `trunc(pos / a · nFrames)`, donde `pos` avanza con la distancia andada (proyectada sobre la dirección del personaje) o con el tiempo. `a` no es la velocidad del personaje: la fija el motor (2,5 u/tick andando, 6 corriendo el comando). Detalle en [ejecutable-gameplay.md](../motor/ejecutable-gameplay.md#3-velocidad-de-desplazamiento).

### Sprites de otro WAD — observado

`METRALLA.ANM` usa los fogonazos `DSPV*.RLE`, que no están en `METRALLA.WAD` sino en `DISPARO.WAD`. El conversor busca primero en el WAD del ANM y, si no lo encuentra, en el resto de WAD de `ELEM`, y avisa de dónde lo ha sacado.

## Anclaje — confirmado

`dx,dy` es la **esquina superior izquierda de la imagen ya volteada** respecto al punto de la entidad, en píxeles de pantalla. El punto de la entidad (su `.XYZ` proyectado) queda **a sus pies**. El espejo voltea la imagen dentro de ese mismo rectángulo.

Pruebas:

- Estadística sobre los 10.866 pares de direcciones simétricas con el mismo sprite (uno con espejo y otro sin él) en todos los ANM. Si `dx` es la esquina de la imagen ya volteada, `dx₀ + dx₁ + ancho` debería ser pequeño y casi constante (el pie no cae justo en el borde de un píxel): sale 1 o 2 en el 59 % de los pares y entre −1 y 4 en el 90 %. La otra hipótesis (voltear alrededor del punto, `dx₁ − dx₀` ≈ 0) da valores dispersos.
- En el visor, barriles, soldados y comandos apoyan los pies (y la sombra) sobre el marcador `.XYZ`. El buzo (`LANCHERO`) coincide con la captura del juego original: sobre las rocas, a unos píxeles de la orilla.

## Direcciones — confirmado

Con 8 direcciones: **0 = este y en sentido horario en pantalla**.

| Dir | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mira a | E | SE | S (cámara) | SO | O | NO | N (espaldas) | NE |
| Sprite | propio | propio | propio | espejo de 1 | espejo de 0 | espejo de 7 | propio | propio |

Con `d` direcciones vale lo mismo, en pasos de 360/d grados (en la ametralladora, 0 = E, 6 = S, 12 = O, 18 = N).

`.ANGULO` usa el mismo convenio: **0° = este y crece en sentido horario** (+y de mundo es el sur, hacia la cámara). Código: `angleToDir(angulo, d) = round(angulo / (360/d)) mod d`.

Pruebas:

1. Los sprites de `ALEMAN2` y `LANCHIST` (`ANDAR` y `REPOSO`): el de la dirección 0 mira a la derecha, el de la 1 abajo a la derecha, la 2 de frente, la 6 de espaldas y la 7 arriba a la derecha.
2. Los `HOTSPOT` de `METRALLA.ANM` (`DISPARA`, la boca del cañón): (26,−21) en la 0, (−1,5) en la 6, (−28,−21) en la 12. Es un cañón a 21 px de altura que apunta al este, al sur y al oeste.
3. En `CAMION.ANM` (48 direcciones), la 12 y la 36 no usan espejo (sur y norte) y la 0 y la 24 son el mismo sprite volteado (este y oeste).
4. El buzo tiene `.ANGULO 135` → dirección 3 (SO): en la captura del juego original mira abajo a la izquierda.

## Pose inicial — implementada así

Primer frame de `REPOSO`. Si no existe, el de la primera secuencia (`BARCA` → `ANDAR`, la balsa inflada; `BARRIL` → `BARRIL`). **Suposición:** el artillero del nido de ametralladora usa `CANONERO` (ver [entidades.md](entidades.md)).

## Abierto

- El tercer número de `HOTSPOT` (vale 2 en la ametralladora). El juego lo guarda sin transformar.
- Los dos números extra de `SIZESPRITE`: el primero coincide con el ancho de la imagen, el segundo suele ser menor que el alto (¿recorte?), pero no siempre. El juego los guarda en campos que `SPRITE` deja a 0.
- Qué hace al pintar el bit de dibujo `0x08` (bit 1 de `flags`, `L` del VOL).
