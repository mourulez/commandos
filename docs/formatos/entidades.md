# Entidades de una misión: del MIS al sprite

Cómo se resuelve cada entidad de `MAPAxxxx.MIS` hasta saber qué sprite pintar y dónde. Lo hace `pnpm convert:mission` y queda en `entities.json`.

Código: [src/formats/entities.ts](../../src/formats/entities.ts) (resolución), [tools/elements.ts](../../tools/elements.ts) (ANM, WAD y atlas) y [src/engine/map/entityPose.ts](../../src/engine/map/entityPose.ts) (posición, dirección y orden de dibujado).

## Cadena — confirmado

```
MAPA0000.MIS  .FASE0000 [ .ELEMENTOS [ … ] .PATRULLAS [ … ] ]
   │  entrada: .CLASS .TOKEN .XYZ .ANGULO .MACRO + variables
   │     └─ .CLASS MACRO → MISIONES/<MACRO>.MAC, expandida (mac.md)
   ▼
 .GRAPH [ .ANIM <NOMBRE> … ]  →  ELEM/<NOMBRE>.ANM  →  sprites en ELEM/<NOMBRE>.WAD (anm.md)
```

Ejemplo: `BARRIL1` → `.MACRO BARRIL` → `BARRIL.MAC` trae `.GRAPH [ .ANIM BARRIL … ]` → `BARRIL.ANM` tiene una secuencia con un frame, `BRRL0000.RLE` con desplazamiento (−9,−22) → `BARRIL.WAD`.

## `entities.json`

`sensors` tiene los sensores de zona del MIS, `sounds` (`.SENSORES_SND_ZONA`) y `explosions` (`.SENSORES_EXP_ZONA`), cada uno con su `zone` y su `code`, sin el `.RANGO`, que el juego no lee ([alarma.md](../motor/alarma.md#11-los-sensores-de-zona-obs)). `entities` tiene una entrada por entidad, en el orden del MIS (cada hija va tras su padre y las patrullas van al final):

| Campo | De dónde sale |
| --- | --- |
| `token` | `.TOKEN`; en las patrullas, `TOKEN#n` |
| `name` | el nombre del juego (`bicho+0x14`, 31 caracteres como mucho): el `.TOKEN` de un elemento; en las patrullas, `TOKEN_0001` (el cabo), `TOKEN_0002`… (ver abajo). `AcPisar` siembra con él sus números aleatorios ([pisadas.md](../motor/pisadas.md#21-estado-observado)) |
| `class` | `.CLASS`. En una macro, el `.CLASS` de la plantilla, o `MACRO` si no lo trae; en las patrullas, `PATRULLA` |
| `macro` | `.MACRO` |
| `side` | `.BANDO` |
| `position` | `.XYZ`, coordenadas de mundo (las del SEC) |
| `angle`, `angleSource` | `.ANGULO` en grados (0° = este, en sentido horario; ver [anm.md](anm.md)), y de dónde sale: `data`, `parent` o `default` |
| `graphics` | cada `.ANIM` de `.GRAPH`, con las poses preferidas y la `sequence` encontrada |
| `collision`, `collisionRadius` | `.VOLCOLISION` (`CILINDRO` con `.R .H`, o `POLY` con `.H .VERT`). Radio por defecto: 10 |
| `actions` | `.ACCIONES`: nombre y parámetros |
| `formation` | en las patrullas: índice (0 el cabo), formación (`NCOLUMNS`, `FORMX`, `FORMY`) y `combat`, cómo pelean: `DISPARARCABO`, `DISPARARSOLDADO`, `NSOLDIERSATTACK`, `TOLERANCIA`, `DISTANCIA`, `TIEMPORECARGA`, `NONSTOP`, `JAIL` y `HOME` (null si no hay ningún elemento que se llame así) y los `.EXITPOINTS` de la `.INTENDENCIAINFO` de la misión (los mismos en todas; 20 como mucho), con sus [valores por defecto](../motor/patrullas-reaccion.md#12-las-claves-del-mis); null en los elementos |
| `routes` | rutas de patrulla: las de su `acPatrulla` (`.PATRULLA`) o, en el cabo de una patrulla, su `.RUTADEF`; un punto con `.ENLAZAR` lleva `chain` ([patrullas.md](../motor/patrullas.md)) |
| `organs` | `.ORGANOS`, tal cual |
| `parent`, `carried` | hijos de un `.ELEMENTOS` anidado |
| `positionAssumed` | `true` si la posición es una suposición nuestra |
| `unresolved` | huecos `$…` de la macro que se quedan sin valor |
| `tree` | la entrada completa ya expandida, para lo que no está en los campos anteriores |

`anims.json` tiene los ANM que se usan y `elem-atlas.json` + `elem-atlas.png`, sus sprites. Las claves del atlas son `ANM/SPRITE`, porque un mismo nombre de sprite puede ser distinto en dos WAD.

La conversión avisa si falta una macro, un ANM, un WAD o un sprite. En MAPA0000 no falta ninguno.

## Reglas — confirmado

- **Las claves no distinguen mayúsculas** (`.ANGULO` y `.Angulo`; `misGet` compara sin distinguirlas).
- **`.XYZ` está en coordenadas de mundo**, como el SEC. El punto proyectado ([projection.ts](../../src/engine/map/projection.ts)) y redondeado a píxel entero es el de los pies.
- **Pose:** primer frame de `REPOSO`, o de la primera secuencia si no existe. Dirección: `angleToDir(.ANGULO, sprites del frame)`.
- **Decorado animado:** una entidad fija con un solo gráfico cuya pose es un **bucle** de más de un frame la reproduce: sale del mapa cocido y se pinta en vivo como un objeto, con su frame según los ticks de la simulación (`animatedScenery` y `sceneryFrame` en [missionWorld.ts](../../src/engine/game/missionWorld.ts)). En MAPA0001 son las dos banderas (`BANDERA.ANM`: `BANDERA`, 9 frames cada 15 ticks; no tiene `REPOSO`). Las de una sola pasada, como la barrera (`BARR`), siguen en su primer frame; la escalera (`ESCALERA`) es un objeto del mundo y se pinta en vivo ([escalar.md §8](../motor/escalar.md#8-las-escaleras-de-mano)). En MAPA0000 no hay ninguna. Supuesto: empieza en el frame 0 en el primer tick, como todo gráfico.
- **`CASA`** no tiene `.GRAPH` (el edificio lo pinta el VOL), igual que `RADIOEXP` (la radio, también del VOL). Están en el JSON y no se pintan.

## Suposiciones (marcadas en el JSON)

- **Elementos anidados.** Un `.ELEMENTOS` dentro de una entidad declara elementos que van con ella:
  - Dentro de un personaje (`BICHOALIADO`), son objetos del inventario: `carried: true`, sin posición y sin pintar. Es el caso del señuelo `SEGNUELOUNO` del comando.
  - Dentro de un objeto, se colocan en la posición del padre y heredan su ángulo (`angleSource: parent`). Es el caso del artillero `ART_AMETRALLADORA` del nido `NIDOMET`.
- **Pose del artillero:** el hijo de un elemento con la acción `AcNidoMetralleta` usa `CANONERO` (el cabo agarrado a la ametralladora, 24 direcciones) en lugar de `REPOSO`. En el visor queda detrás del arma y con las manos en ella.
- **`TESTIGO`** se pinta: es una X roja dentro de un círculo, que parece una marca del editor y no algo visible en el juego. Falta confirmarlo con una captura.

## Patrullas — confirmado (ejecutable)

El lector de `.PATRULLAS` es `FUN_005bec90` y la creación, `FUN_0046aac0`:

- **Un cabo más `NSOLDIERS` soldados.** El cabo (`#0`, gráfico `.ANIMCABO`) se crea en `.XYZ` con `.ANGULO` (`FUN_004684d0`). Después, un bucle crea `.NSOLDIERS` soldados (`#1…`, `.ANIMSOLDADO`, `FUN_00468da0`). En MAPA0000, `PATR_NORTE` (`.NSOLDIERS 2`) son 3 y `pat_cond0` (`.NSOLDIERS 1`) son 2.
- **Formación.** Para el soldado `i` (desde 0), con `c = cos a`, `s = sin a` del ángulo:

  ```
  fila   = trunc(i / NCOLUMNS) + 1
  largo  = fila · FORMY
  ancho  = FORMX · (1 − NCOLUMNS) / 2 + (i mod NCOLUMNS) · FORMX
  x = x₀ + c·largo − s·ancho
  y = y₀ − s·largo − c·ancho
  ```

  Con `y` hacia el sur, `(c, −s)` es el ángulo reflejado: con 0° la fila queda al este del cabo. Es lo que hace el código; cómo se recoloca después al andar es de la fase de patrullas.
- **Valores por defecto** si falta la clave: `NSOLDIERS` 4, `ANIMCABO` `CABO`, `ANIMSOLDADO` `ALEGABAR`, `NCOLUMNS` 2, `FORMX` 40, `FORMY` 30 y `.ANGULO` **0**, también en `pat_cond0`, que no lo trae. Los enteros se truncan.
- El lector también lee `STARTATHOME`, `REGENERATE`, `SIGUEHUELLAS`, `NONSTOP`, `LOOKBACK` y `REGENERATEPATROL` como bits (1, 2, 4, 8, `0x10`, `0x20`), `NSOLDIERSATTACK` (5), `TOLERANCIA` (100), `DISTANCIA` (200), `TIEMPORECARGA` (15), `DISPARARCABO` y `DISPARARSOLDADO` (`FUSIL`), `RUTADEF`, `VIGILARDEF` (`.ANGBARRIDO 50 .DEMORA 50` si falta), `HOME` y `JAIL` (elementos, por nombre), `ZONE` (`NOZONE`) y los eventos `EXITHOME_EVENTS` y `REACT_EVENTS`. Para qué sirven, y cuáles se fuerzan digan lo que digan, en [patrullas-reaccion.md](../motor/patrullas-reaccion.md#12-las-claves-del-mis).
- **Nombres** (observado): el prefijo es `TOKEN_` (`sprintf("%s_")`), o `PATRULLA(%c)_` sin token, con la letra `'A' +` el `+0xd2c` del mundo. Cada miembro se llama prefijo + un contador de 4 cifras de ese prefijo (`FUN_005944f0` → `FUN_00570b80`, `"%s%04ld"`; el contador de `FUN_00570910` sube antes de usarse). El cabo se crea primero, así que es `TOKEN_0001`, y los soldados `TOKEN_0002`, `TOKEN_0003`…; los contadores vuelven a 0 en cada misión (`FUN_00599bf0`). En el port, `name` lleva ese nombre y `token` es `TOKEN#n` (`n` = índice en la formación), para buscarlos. Supuesto: la letra de una patrulla sin token cuenta las patrullas anteriores.

## Orden de dibujado — implementado así

Cada entidad es un volumen como los del VOL:

- Huella: un círculo de radio `collisionRadius` alrededor de su `.XYZ`. Si `.VOLCOLISION` es un `POLY` (el camión), ese polígono girado según su ángulo, con +x local hacia donde mira.
- Altura: desde la z de `.XYZ`, la `.H` de `.VOLCOLISION` (40 si no la trae).
- Rectángulos de pantalla: los de sus sprites.

El mapa se ordena solo, con el algoritmo del juego ([orden-dibujado.md](../motor/orden-dibujado.md)). Después, [insertVolumes](../../src/engine/map/sortPolys.ts) mete cada entidad justo detrás del último elemento que se solapa con ella en pantalla y que la comparación del juego pone antes. Así el orden de los polígonos es exactamente el del juego, con las entidades visibles o no. El juego también ordena las entidades aparte, en otra lista y en cada frame (`FUN_00622790`), pero esa inserción no está analizada: la de `insertVolumes` es nuestra.

Los sprites de las entidades quietas se componen en la misma imagen 1:1 que el mapa y se vuelve a componer al ocultarlas o al forzar una dirección. Las que se mueven (de momento, solo el boina verde) se pintan en vivo: ver [abajo](#entidades-que-se-mueven).

Pendiente: revisar a ojo lo que queda delante de cada entidad en MAPA0000. La última revisión se hizo con el orden anterior (v2, por huellas) y no encontró ningún caso mal ordenado.

## Entidades que se mueven

Volver a componer el mapa en cada frame no escala: son cuatro texturas de 1024 px y cientos de sprites. Los **personajes** (`isCharacter` en [missionWorld.ts](../../src/engine/game/missionWorld.ts): un `ANDAR` de 8 direcciones y más de un frame, sin padre) salen de la composición, se simulan y se pintan en vivo encima, interpolados entre ticks ([simulacion.md](../motor/simulacion.md)). En MAPA0000 son 13: los tres aliados y los diez alemanes, también los de las patrullas. El artillero del nido se queda en la composición con su ametralladora. Los toques dan órdenes solo al boina verde (la entidad cuyo ANM tiene `CAMUFLARSE` y `LLEVABARRIL`), que es el único con anillo y marca de destino. Código: [liveUnitView.ts](../../src/engine/game/liveUnitView.ts), [occlusion.ts](../../src/engine/map/occlusion.ts) y [liveOrder.ts](../../src/engine/map/liveOrder.ts).

**Entre ellos** se ordenan en cada frame con la comparación del juego para dos cilindros y, si no da orden, por la y de los pies. Cada uno lleva su propio parche de oclusores, así que un árbol que tapa a uno no tapa al que está delante del árbol. El juego ordena sus entidades móviles en otra lista (`FUN_00622790`), sin analizar: este orden es nuestro.

**Lo que lo tapa:** en cada frame se miran los elementos del mapa (polígonos y entidades quietas) cuyos sprites tocan el rectángulo del personaje. Está delante el que la comparación del juego (`compareVolumes` en [sortPolys](../../src/engine/map/sortPolys.ts)) pone delante. Si no da orden, está delante si el punto del personaje cae al norte de la mitad de la sección de su huella en esa x, y fuera del rango x de la huella, si su `cy` es mayor. Desde el primero que está delante, se vuelven a pintar todos los que tocan el rectángulo en su orden de dibujado, salvo los que la comparación pone detrás: en la imagen compuesta tapan a ese primero. Se pintan con copias de sus sprites, recortadas al rectángulo del personaje con **una máscara de stencil** (un `Graphics` rectangular).

La sección y no el `cy` porque el personaje se mete bajo las huellas: en MAPA0000 el muro del SEC queda unos 15 unidades al norte de la cara sur de la huella del muro (`MURO0000-0002`, centro en (439, 2752)). Pegado a esa cara, el círculo del comando solapa la huella, la comparación por huellas de la v2 no decidía, y en el extremo oeste del muro (y < 2752) el `cy` lo ponía delante del comando, y con él las rocas que se pintan después.

Por qué así:

- Dentro del rectángulo el resultado es la imagen compuesta con el personaje en su sitio del orden. Fuera no cambia nada, porque el personaje no pinta ahí.
- Son pocos sprites (los de un árbol o una casa) y una sola máscara: barato en móvil. Las copias se crean una vez por elemento y solo se cambian cuando cambia el conjunto.
- Recortar evita tener que repintar también todo lo que en el mapa queda encima de esos elementos fuera del personaje.
- Las máscaras rectangulares por *scissor* serían más baratas, pero en Pixi v8 no se pueden elegir (Context7: `ScissorMask` no está registrada como efecto de máscara).

Si un elemento posterior está "detrás" del personaje pero solapa en pantalla a uno de delante, dentro del rectángulo se pinta mal el solape entre los dos. No se ha visto en MAPA0000.

**Indicadores:** anillo verde bajo los pies del seleccionado, y otro tenue por encima de lo que lo tapa, para no perderlo de vista detrás de un árbol. Marcador blanco en el destino mientras anda.

**Z:** el punto de la entidad se proyecta con `y·cos 50° − z·sin 50°` ([projection.ts](../../src/engine/map/projection.ts)). Lo de la Z es inferido del ejecutable; en la zona del comando todo está a z = 0.

## Depuración

En el panel de capas (todo por el bus, ver [bus.ts](../../src/bridge/bus.ts)):

- **Entidades:** las muestra u oculta, también los personajes en vivo salvo el boina verde. Al ocultarlas, el mapa recupera exactamente su orden.
- Los marcadores y el toque sobre una entidad solo cubren las entidades horneadas: los personajes en vivo no tienen marcador.
- **Marcadores de entidad (.XYZ):** una cruz en el punto, la elipse del radio de colisión (y el polígono del camión). Color: verde aliado, rojo alemán, amarillo neutral, naranja posición supuesta. Al tocar un marcador, el token aparece en el mapa y los datos en el panel.
- **Dirección:** fuerza una de las 8 direcciones en todas las entidades. Con 16, 24 o 48 direcciones se usa la equivalente.

## Abierto

- La Z: todas valen 0 en MAPA0000 salvo las de las casas, que no se pintan.
- `.GRAPH .RENDERVOL` (p. ej. la balsa: `CILINDRO .R 30 .H 0.01`, casi plana) podría ser el volumen que el juego usa para ordenar. Ahora se usa `.VOLCOLISION`, como pedía la spec. Pista en el ejecutable: son dos claves distintas, y el editor integrado pone `.RENDERVOL [ CILINDRO [ .R 10 .H 40 ] ]` por defecto a los aliados. Falta el código que lo use.
- Si la balsa empieza inflada (`ANDAR`) o plegada (primer frame de `INFLAR`).
