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

- `d` vale 1 en objetos, 8 en personajes, 16 y 2 en algunas secuencias de los comandos, 24 en la ametralladora y en la pose `CANONERO` del cabo, y 48 en el camión.
- El parser comprueba los frames de cada secuencia y los sprites de cada frame. Hay dos incoherencias en los datos que solo se avisan:
  - En `METRALLA.ANM` (`DISPARA`), el segundo frame no trae los `HOTSPOT` que declara la secuencia.
  - `TPNZ3.ANM` declara 3 secuencias y trae 4 (`REPOSO` dos veces).
- `a,b` (p. ej. `ANDAR`,8,**33**,**0**; `FUMAR`,20,**0**,**80**) se guardan en `unknown` sin nombre.

### `flags` — confirmado en parte

Vale 0, 1, 2 o 3. **El bit 0 es el espejo horizontal.** El 2 y el 3 solo aparecen en efectos (`DISPARO`, `EXPLOS1`, `FUEGO`, `CHAPOTEO`, `HELICE`, `LINTENNA`…): quizá luz o mezcla aditiva, como la `L` de los TILE del VOL. Se guarda tal cual en `flags`, y `mirror = flags & 1`.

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

- `a,b` tras `nFrames`. `a` parece la velocidad o el avance al andar (33 andar, 55 o 75 correr, 0 en lo estático) y `b` la duración (`FUMAR` 80, `MUERTE` 14).
- El tercer número de `HOTSPOT` (vale 2 en la ametralladora).
- Los dos números extra de `SIZESPRITE`: el primero coincide con el ancho de la imagen, el segundo suele ser menor que el alto (¿recorte?), pero no siempre.
- El bit 1 de `flags` (valores 2 y 3).
