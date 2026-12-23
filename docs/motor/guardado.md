# Guardar y restaurar la simulación

Código: [src/sim/world/save/](../../src/sim/world/save/). Es **nuestro**: el formato no tiene nada que ver con el de las partidas del original, que no se ha mirado.

Aquí está solo el estado de la simulación. Dónde se guarda, los menús, la cámara, la selección y lo demás del motor son de otra tarea ([más abajo](#lo-que-no-está-aquí)).

## Cómo se usa

```ts
const save: WorldSave = world.dump() // entre dos ticks
const text = JSON.stringify(save)

const other = createMissionWorld(/* los mismos datos de la misión */).sim // recién creado
other.restore(JSON.parse(text)) // o lanza un SaveError
```

- `dump` no cambia el mundo, y lo que devuelve no comparte nada con él. Es JSON puro: `JSON.stringify` y `JSON.parse` lo dejan igual. `NaN`, los infinitos y `-0`, que JSON no sabe escribir, van como texto.
- `restore` necesita un mundo **recién creado**, sin ningún tick, con los datos de la misma misión. Desde ahí, con las mismas órdenes en los mismos ticks, el mundo restaurado sigue exactamente igual que el guardado, también en las voces y los sonidos.
- `restore` lee y comprueba la partida entera antes de tocar el mundo. Si algo falla, lanza un `SaveError` y el mundo se queda como estaba. `reason` dice por qué:

| `reason` | Cuándo |
| --- | --- |
| `version` | la partida tiene otro número de formato (`SAVE_VERSION`) |
| `damaged` | no es una partida, le falta o le sobra algo, o no cuadra con su suma (`sum`, FNV-1a del estado) |
| `mission` | es de otra misión, o de esta con otros datos: otros personajes, objetos o ruinas, u otro número de sectores |

**`JSON.parse` va aparte:** con un texto cortado o que no es JSON lanza `SyntaxError`, no `SaveError`, antes de llegar a `restore`. Quien cargue una partida (`FLU-06`) tiene que capturar los dos.

Las otras dos quejas son errores de programación y salen como `Error`: restaurar en un mundo que ya ha andado y guardar un campo que nadie ha clasificado.

## Qué se guarda y qué no

Cada campo del mundo, de los personajes y de los objetos está en una de tres clases:

- **Se guarda:** todo lo que cambia mientras se juega. El tick; las órdenes encoladas; las voces y los sonidos que el motor aún no ha cogido; los ruidos que aún se pueden oír, los del último tick y los que duran ([ruidos-eventos.md](ruidos-eventos.md#23-qué-hay-que-guardar)); cómo va la misión, con los avisos que el motor aún no ha cogido ([mision.md](mision.md#9-en-el-port)); la sirena y los que ya han pedido ayuda ([alarma.md](alarma.md#2-en-el-port)); las semillas y los contadores de los que salen los números al azar y los nombres; de cada personaje, dónde está, cómo se mueve, su ruta, animación, verbo, vista, cerebro, arma, energía, muerte y lo que recuerda su comportamiento; de cada objeto, su estado, quién lo lleva, su motor y su estela; las ruinas, las llamas, los escombros, las chispas, el polvo, los fogonazos, los cráteres, la sangre, las pisadas (las que se ven y el rastro), el agua y la sacudida.
- **`MISSION`:** viene con los datos de la misión y el mundo nuevo ya lo tiene. Lo que pide la misión (objetivos, vehículos, sector y tiempo de referencia), la malla del SEC, el CHOQ, las casas, las secuencias de las animaciones y los parámetros de cada acción, con el `.EVENTO` de las ruinas, y los sensores y a quién le llega cada código (`alarm`). También `eventConsumers`: son funciones, y las vuelve a dar quien crea el mundo.
- **`REBUILT`:** se deduce de lo demás. El campo de obstáculos con los cascos de los vehículos (`placeHulls`, al restaurar), las teselas cambiadas (de los `swaps` de cada ruina; se guarda solo cuáles y en qué orden), lo que se movió cada uno en el último tick (`moves`, al empezar cada tick), los eventos de la misión del último tick (`events`: ya se han repartido y cada tick empieza sin ninguno), y las caras de los muros y la malla de buceo (la primera vez que hacen falta).

**Ojo con los cascos:** `placeHulls` los rehace con el ángulo que tiene cada objeto al guardar. Hoy vale porque ningún nido tiene casco. Si uno llega a tenerlo, `obstacles` no se podrá rehacer tal cual: `see` gira el nido después de `placeHulls`, así que el casco del mundo guardado sería el de antes del giro.

Lo que en el mundo es el mismo objeto visto desde dos sitios se restaura como dos objetos iguales, menos las peticiones de motor del árbitro, que se vuelven a unir por su nombre. Los demás no se modifican nunca donde están, así que da igual.

Al empezar, una partida ocupa 87 KB de texto en la misión 1 y 137 KB en la 2; con la partida avanzada, unos 110 y 155 KB, y no se han visto más de 219. Guardar y restaurar tardan entre 5 y 20 ms cada uno en el ordenador de desarrollo.

## Al añadir estado

**Todo lo que cambie en la simulación tiene que ser un dato, en un campo de `World`, de `Unit`, de un objeto o de lo que cuelga de ellos.** Ni variables de módulo, ni clausuras, ni campos `#privados`: no se ven desde fuera y se perderían sin avisar.

1. **Un campo nuevo** se clasifica en `src/sim/world/save/` (`world.ts`, `unit.ts` u `object.ts`): con la pieza que lo guarda (`num`, `flag`, `orNull(…)`, `list(…)`, `record<T>({…})`…, en `codec.ts`), con `MISSION` o con `REBUILT`. Mientras no lo esté, **no compila**; y si se cuela sin tipo, `dump` lanza un error con su nombre y los tests fallan.
2. **`REBUILT`** pide que algo lo rehaga: al restaurar (`restoreWorld`) o al usarlo.
3. **Un comportamiento** (`Behaviour`) guarda lo que recuerda en `memory`, un objeto de datos con su `kind`, y lo lee siempre de ahí, porque al restaurar cambia lo de dentro. Su tipo va en `BehaviourMemory` ([unit.ts](../../src/sim/world/unit.ts)) y su línea, en `memory` de `save/unit.ts`. Si no recuerda nada, `memory: null`. Sin `memory`, el mundo no se puede guardar.
4. **Una acción que se ata al crear el personaje** (`bind…` en `createUnit.ts`) no se guarda: el mundo nuevo ya la tiene. Solo lo que cambie en ella.
5. **Una orden nueva** (`Command`) necesita su variante en `command` (`save/world.ts`).
6. **Sube `SAVE_VERSION`** cada vez que una partida anterior deje de significar lo mismo: un campo más o menos, o uno que ahora significa otra cosa. No hay conversión entre versiones.

`part` es para lo que el mundo nuevo ya tiene y se rellena donde está; `record`, para lo que se crea de nuevo.

## Los tests

- [missionSave.spec.ts](../../src/engine/game/__tests__/missionSave.spec.ts): las misiones 1 y 2, guardadas en mitad de las cosas (el camión y la balsa andando, el boina verde escalando, una casa y el camión ardiendo, con escombros en el aire, un soldado y la lancha disparando, el marine buceando, la bomba contando, un barril y un cuerpo a cuestas, el camión de la 2 que llega y las patrullas, también la norte de la 1 mientras dispara, persigue, vuelve a formar y vuelve a su ruta). Cada mundo restaurado sigue 1000 ticks junto al guardado. Las voces y los sonidos se comparan en todos; el mundo entero, campo a campo y con un comparador que no usa nada de `save/`, nada más restaurar, en los 50 primeros y después en uno de cada 10. Compara lo que ha cambiado: un campo que al guardar vale lo mismo que en un mundo nuevo no se echa en falta si se pone mal en `REBUILT` o en `MISSION`. Una mecánica nueva se añade a sus escenas.
- [save.spec.ts](../../src/sim/world/save/__tests__/save.spec.ts): los errores, que nada queda a medias, que el ruido de un tiro o de un barril aún se oye al restaurar, que un campo sin clasificar no pasa y que vuelve cada número del mundo y de lo que recuerdan los comportamientos.
- [codec.spec.ts](../../src/sim/world/save/__tests__/codec.spec.ts): las piezas.

## Lo que no está aquí

Lo que el motor ([gameSession.ts](../../src/engine/game/gameSession.ts)) necesita además para continuar una partida:

- **Hay que ponerlo:** `loop.tick` igual a `world.tick`, porque las capas (agua, decorado, cráteres, sangre, efectos) leen el tick del bucle. `restore` va antes de pintar el primer frame y de `start()`.
- **Hay que guardarlo aparte, si se quiere recuperar:** los seleccionados (`selected`), el verbo armado de cada interfaz (`armed`), el soldado del ojo (`watched`), la cámara y el nivel, que dice con qué misión se crea el mundo.
- **Sale solo de la simulación:** las teselas de las ruinas (`swapped` empieza en 0 y las aplica todas en el primer frame), los sonidos unidos a personajes y objetos, los cuerpos y las estelas.
- **Se pierde sin más:** las marcas de los toques, el último toque y las voces y los efectos a medio sonar.
