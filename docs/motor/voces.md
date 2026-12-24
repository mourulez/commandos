# Las voces de los comandos

Las frases que dice un comando al seleccionarlo, al mandarlo andar, al fallar una acción, herido o al morir, y los efectos de sonido. Al pausar una misión se suspenden las voces y los efectos junto con su reloj de reproducción. Al continuar se reanudan desde el mismo punto. En Opciones, Música controla el tema de inicio y la música de misión. Sonidos controla las voces y los efectos. El navegador recuerda ambos ajustes.

Código: [src/audio/voices.ts](../../src/audio/voices.ts) (tabla y reglas, puro), [src/audio/webVoicePlayer.ts](../../src/audio/webVoicePlayer.ts) (Web Audio), [src/audio/speech.ts](../../src/audio/speech.ts) y [src/engine/game/gameSession.ts](../../src/engine/game/gameSession.ts) (cuándo). Los WAV los restaura `pnpm convert:audio` ([tools/README.md](../../tools/README.md)).

## Música de misión

En el ejecutable original, al terminar el guion de introducción (`FUN_00591640` devuelve cero), `0x59beb0` llama a `FUN_005948a0`. Esta elige un único WAV de `DATOS/RECURSOS/SONIDO/WAVE/ESA/` por orden de entrada. El contador global `0x781b9c` recorre `TENS01`, `TENS02`, `TENS03`, `TENS04` y `TENS05` y vuelve a cero. La selección es independiente del número de misión. Usa el canal 8 de `FUN_005f7520` y la reproducción puntual de `FUN_005d6e70` con volumen 0,75. Las piezas duran entre 7,4 y 13,7 segundos.

En el port, [music.ts](../../src/components/music.ts) mantiene `DATOS/MUSICA/menu.wav` en bucle en el inicio. Como todavía se omite la introducción, cada mapa cargado con éxito, incluido un reinicio, toma el siguiente fragmento. Recargar la página reinicia la secuencia. La pausa conserva la posición y Continuar solo reanuda una pieza si aún no terminó.

## Los ficheros (observado)

`DATOS/RECURSOS/SONIDO/WAVE/ESA/<VOZ><TIPO><NN>.WAV`, WAV PCM mono a 11 025 Hz (casi todos de 8 bits, algunos de 16). `FUN_005f7520` compone la ruta con `"%s%s.WAV"` y el prefijo `DATOS\RECURSOS\SONIDO\WAVE\ESA\` (`0x7b66f0`, lo pone `FUN_00599bf0` al cargar la misión).

`0x76a4a8` es una tabla `char *[8][6][4]`: por comando, por tipo de frase, cuatro huecos con el nombre del WAV. Los vacíos apuntan a `""` (`0x6e0280`), y las frases de un tipo llenan sus primeros huecos.

| Comando | Voz | SE | MV | NM | IM | SD | DI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `COMANDO` | `GB` | 1 | 4 | 3 | 3 | 3 | 4 |
| `FRANCOT` | `SN` | 1 | 3 | 3 | 4 | 3 | 4 |
| `LANCHERO` | `MA` | 1 | 3 | 3 | 3 | 3 | 4 |
| `ARTIFIC` | `SA` | 1 | 3 | 3 | 3 | 3 | 4 |
| `CONDUC` | `DR` | 1 | 4 | 3 | 3 | 3 | 4 |
| `ESPIA` | `SP` | 1 | 3 | 3 | 3 | 3 | 4 |
| `PILOTO` | `PI` | 1 | 3 | 2 | 2 | 3 | 4 |
| `PRESO` | `PR` | 1 | 3 | 1 | 3 | 4 | 4 |

136 frases. En la carpeta hay además `SNMV04.WAV`, que no está en la tabla: el francotirador nunca la dice, y `convert:audio` la deja fuera. Los `TENS*.WAV` de la misma carpeta no son de los comandos.

Qué es cada tipo, por quién lo pide:

| Índice | Tipo | Quién lo pide |
| --- | --- | --- |
| 0 | `SE` | `ClassSubInterfaceAliado`, método 6 (`FUN_005de9f0`): al activar el interfaz de un comando |
| 1 | `MV` | métodos 23–25 de las acciones de usuario (`FUN_0041e960`, `FUN_0041e7d0`, `FUN_0041eab0`: ir a un punto, a un elemento, a un bicho), al empezar |
| 2 | `NM` | muchas acciones al terminar sin conseguirlo (p. ej. `AcUsuarioGoto`, método 3, `FUN_0041e4e0`, con el bit `0x20`); también al empezar y al cancelar camuflarse y bucear |
| 3 | `IM` | otras salidas con fallo de las acciones (el mismo método 3, con el bit 2); camuflarse donde no se puede o si le ven |
| 4 | `SD` | `FUN_00513210`: el daño que no mata (`FUN_0040a466(4)`, [muerte.md §1.2](muerte.md#12-classacmuerte-obs)) |
| 5 | `DI` | `FUN_00513210`: el daño que mata (`FUN_0040a466(5)`), y es la única que corta la frase anterior. La muerte instantánea (`FUN_00512790`: la explosión, el cepo) no dice nada |

Los nombres de los tipos son los de los ficheros. Qué significan las siglas es supuesto; lo observado es quién los pide.

## Qué frase toca (observado)

Al crear el bicho, `FUN_0055ef80` busca su **nombre** (`bicho+0x14`) en `0x76a7a8` (`{nombre, índice}`, 8 entradas, el mismo orden que la tabla de arriba) y guarda el índice de voz en `bicho+0x240` (−1 si no es un comando). Después pone un contador por tipo (`bicho+0x244 + (6·voz + tipo)·4`) **igual al índice de voz** y lo adelanta hasta un hueco lleno.

El contador (0–15) no es el hueco: el hueco es `0x76a7e8[contador]`:

```
0 1 2 3 1 3 0 2 3 1 2 0 2 0 3 1
```

`FUN_0055f9a0(tipo)` (thunk `0x40a466`) dice `tabla[voz][tipo][0x76a7e8[contador]]` y, si se ha dicho, adelanta el contador uno y luego los que hagan falta para caer en un hueco lleno (módulo 16). Así, con tres frases el orden es `0 1 2 1 0 2 1 2 0 2 0 1` y vuelta a empezar; con una sola, siempre la misma. No hay azar: `FUN_0055ef80` saca un número aleatorio para el contador de `DI`, pero el bucle de después lo sobrescribe con el índice de voz.

Antes de elegir, `FUN_0055f9a0` comprueba que el sonido esté activo (`[0x7812b8]+0x14c0`, `+4`), que `bicho+0x348` exista y su `+4` no sea 0 (qué es no se ha visto) y que el índice de voz esté entre 0 y 7.

## Una voz a la vez (observado)

`FUN_005f7640` → `FUN_005f7520(voz, nombre, esDI)`, con nueve canales de 16 bytes en `0x7b68f8` (uno por voz; `{nombre[8], muestra, fin}`) y un contador de voces sonando en `0x7b68f0`:

1. Si el canal de ese comando está sonando: con `DI` lo corta (`FUN_005f7460`); con otro tipo devuelve 0.
2. Si suena **cualquier** voz (`0x7b68f0 ≥ 1`), devuelve 0.
3. Si no, empieza la muestra (`FUN_005f7360`): `fin = timeGetTime() + duración` (500 ms si no la sabe) y suma 1 al contador. Devuelve 1, aunque la muestra no haya podido empezar.

Cuando devuelve 0, la frase se pierde y el contador del tipo **no** avanza. Cada vuelta, `FUN_005f7770` (desde `0x59bf61`, el frame del motor) libera los canales cuyo `fin` ya pasó. Al cargar una misión, `FUN_005f74a0` los vacía todos.

El reloj es el real (`timeGetTime`), no el de la simulación.

## Cuándo habla un comando

**Al seleccionarlo (observado).** `FUN_005e70a0` cambia el subinterfaz activo y llama a su método 6. El de un comando solo (`ClassSubInterfaceAliado`, `FUN_005de9f0`) dice `SE` si su estado (`+0xdb4`) no es 0 (sin bicho) ni 1 (fuera de juego); el de varios (`ClassSubInterfaceMultiple`, `FUN_005e1880`) no dice nada. Se dice cada vez que se activa, también si ya estaba seleccionado (supuesto: no se ha visto si quien llama a `FUN_005e70a0` lo evita).

Aquí: cuando una pulsación deja seleccionado a **un solo** comando (corta, o larga si ya era el único), dice su `SE`. Si la selección queda con varios, nada. La selección del principio de la misión no habla.

**Al camuflarse y al bucear (observado).** Las dos acciones dicen `NM` al empezar y al cancelarse, y camuflarse dice `IM` si no puede (fuera de la nieve o la arena, o visto). Bucear donde no se puede no dice nada. Aquí la simulación apunta la frase (`World.takeSaid`) y el motor la dice en el siguiente fotograma ([verbos.md](verbos.md)).

**Herido o muerto (observado).** Un comando dice `SD` con un impacto que no le mata y `DI` con uno de daño que le mata (`FUN_00513210`); la muerte instantánea (tipos 1, 9, 0xa, 0xd, 0xe: la explosión, el cepo) no dice nada. Aquí, igual (`World.impact`); hoy solo la bomba mata a un comando, y calla.

**Al mandarlo andar (observado).** `FUN_0041e7d0` (ir a, con sus hermanas `FUN_0041e960` y `FUN_0041eab0`) dice `MV` si su argumento de correr es 0: **andar habla, correr no**. El doble clic manda primero andar (frase) y luego correr (sin frase). Con varios seleccionados, `FUN_005e40f0` manda la orden a cada uno y cada uno intenta su `MV`; como solo suena una voz, habla el primero y a los demás se les pierde.

Aquí: la simulación la pide al aceptar cada orden de andar (`World.takeSaid`), en el orden de la selección, y no si la orden es correr; con el doble toque, la del primer toque. Una orden que va a una acción en marcha que la ignora (camuflado) no dice nada; el buceo, que anda con su propio «ir a», sí. Qué comando va primero en la lista del juego (`this+0xd80`) no se ha comprobado (supuesto: el orden en que se seleccionaron).

## Efectos

Además de las voces, el juego tiene una tabla de efectos en `0x770c00`: registros de 12 bytes `{código de 4 letras, WAV de DATOS/RECURSOS/SONIDO/WAVE, descripción}` (`BUCE` → `BUZO.WAV`, «intfaz: buzo buceando»; `MUER`, `DIS1`, `ALTO`…). Un objeto de sonido (`FUN_005d8b20`) guarda el volumen (`+0`), la posición (`+8`), si es posicional (`+4`, lo pone `FUN_005d7300`), el código (`+0x18`) y si suena (`+0x1c`).

**Sonidos unidos (obs.).** `FUN_005d8570(1)` apunta el sonido en una tabla de 16 (`0x7b11d0`, `FUN_005d67a0`) y `FUN_005d8570(0)` lo quita (`FUN_005d6800`). Cada fotograma, `FUN_005d7dd0` les pone volumen y panorama: si son posicionales, `FUN_005d7ca0`: con `d` la distancia al oyente (`0x7b168c`) y `dx` el desplazamiento horizontal, volumen = base × (1 − d/800) hasta 800 y 0 más allá; panorama = dx/800. Que suenen en bucle es **inf.** (al cargar una partida se vuelven a arrancar con el método `+4(1)`).

Aquí: [src/audio/effects.ts](../../src/audio/effects.ts) (tabla y atenuación, puro). `BUCE`, el del buzo, `DCOY`, el del señuelo encendido (`SEGNUELO.WAV`, 0,75; [verbos.md §1.10](verbos.md#110-el-señuelo-obs)), y `CAMN`, el del motor de los vehículos (`CAMION.WAV`, «vehicu: camión en marcha»; [vehiculos.md](vehiculos.md#el-sonido-del-motor-observado)). El volumen es del objeto de sonido (`+0`), que pone su dueño: la simulación lo lleva con el código ([src/sim/sound.ts](../../src/sim/sound.ts), `AttachedSound`). El del señuelo lo crea otra clase de sonido, unida al bicho (`FUN_005da6d0`, que toma su posición cada tick con `FUN_005da490` y se enciende con `FUN_005d9840`); que suene en bucle es igual de **inf.** La simulación dice qué sonido lleva cada personaje y cada objeto, y a qué volumen (`Unit.sound`, `WorldObject.sound`); el motor lo toca en bucle con un `GainNode` y un `StereoPannerNode` y le pone el nivel cada fotograma, con el oyente en el centro de la pantalla (**supuesto**: no se ha visto quién rellena `0x7b168c`). `pnpm convert:audio` genera los WAV restaurados en `assets/audio/effects/`.

**Sonidos de una vez:** los del barril (`RABC`, `RABS`), la explosión de la bomba y del barril (`XPLO`), la de una casa al empezar a arder (`XCA0` `OLEAJE.WAV`, `XCA1` `DERRUMBE.WAV` o `XCA2` `MEGAEXPL.WAV`, por su tamaño; [explosiones.md](explosiones.md#18-qué-se-puede-destruir-en-un-mapa-obs)), el cepo (`SWCH`), los de los impactos: `CUCH` (`CUCHI.WAV`, el que muere acuchillado) y `HERI` (`HERIDO.WAV`, el soldado herido que no muere; suena con los tiros de pistola), los dos a 0,75 en el sitio del que lo recibe ([muerte.md](muerte.md)), y el disparo: `PIPA` (`PISTOLA.WAV`, «arma: disparo pistola»), a 0,75 en el sitio de quien dispara ([disparo.md](disparo.md#15-el-tiro-de-pistola-obs)); el del rifle con mirilla, `MIRI` (`FRANCO.WAV`, «arma: disparo fusil silencioso»), igual. Con la pistola, el comando dice `NM` al desenfundar y al guardarla, e `IM` si el tiro no sale (fuera de alcance o sin línea). El fuego de una casa es un sonido unido a ella: `YAMA` (`LLAMAS.WAV`) en bucle mientras arde, que se apaga en sus 9 últimos ticks. La sirena de la alarma (`SIRN`, `SIRENA01.WAV`) también va en bucle, sin lugar, y baja de 0,75 a 0 en 25 s ([alarma.md §1.3](alarma.md#13-la-sirena-obs)).

**Convertidos y sin conectar** (`PENDING_EFFECTS`; con los 29 de `EFFECTS`, las 63 entradas de la tabla). Están aparte para que ninguna misión los cargue: la tarea que conecte uno lo pasa a `EFFECTS`. «Nadie» quiere decir que no se ha encontrado su código como inmediato en `.text` ni como texto en `DATOS` (**inf.**). El volumen es el del sitio que lo pide (**obs.**; el de los disparos, el de `FUN_005d18b0`); el radio de los que además son ruido, en [ruidos-eventos.md](ruidos-eventos.md).

| Código | WAV | Quién lo pide | Volumen |
| --- | --- | --- | --- |
| `MUER` | `MUERTO.WAV` | nadie lo pide en el código ni en los datos | — |
| `DIS1` | `DISPARO1.WAV` | nadie | — |
| `DETE` | `DETENIDO.WAV` | `FUN_0054c720`, `FUN_00550290` | 0,75 |
| `ESPI` | `ESPIA.WAV` | `FUN_0052b400` | 0,75 |
| `LADR` | `LADRIDO.WAV` | perros: `FUN_00518b90`, `FUN_00519090`, `FUN_0051ba30` | 0,75 |
| `PASO` | `PASOS.WAV` | `FUN_0054b210`, unido | 0,75 |
| `SOLD` | `SOLDAT.WAV` | `FUN_0042b720` | 0,75 |
| `PASW` | `PASOSAGU.WAV` | `FUN_0041d220`, unido | 0,3 |
| `SBAL` | `SOLTARLA.WAV` | nadie | — |
| `ARGH` | `MUERTE.WAV` | nadie | — |
| `TELF` | `TELEFONO.WAV` | `FUN_0050a4c0` | 0,75 |
| `ELEC` | `ELECTRO.WAV` | `FUN_0056f830` | 0,75 |
| `PRES` | `AGUAPRES.WAV` | `FUN_0046c750`, unido | 0,75 |
| `APEL` | `APAGELEC.WAV` | `FUN_0046d850` | 0,75 |
| `ELSH` | `ELECSHOK.WAV` | `FUN_0052a660` | 0,75 |
| `ESCL` | `ESCLUSA.WAV` | `FUN_005234f0` y otras | 0,75 |
| `HANG` | `HANGAR.WAV` | `FUN_00508ae0` | 0,75 |
| `TREN` | `TREN.WAV` | `.WAV` del motor del tren (`MAPA0002`, `0010`, `0011`) | — |
| `FTRN` | `FRENADA.WAV` | `FUN_004f5e20` | 0,75 |
| `SMIS` | `SUBMISIL.WAV` | nadie | — |
| `AUGI` | `AUTOGIR1.WAV` | `FUN_004d5a90` | 0,75 |
| `AUG2` | `AUTOGIRO.WAV` | `FUN_004d5970`, unido | 0,75 |
| `AVIO` | `AVION.WAV` | nadie | — |
| `CLXN` | `BOCINA.WAV` | bocina (`.BOCINA`, `FUN_0051ca00`) | 0,75 |
| `CLBA` | `BOCIBARC.WAV` | bocina (`.BOCINA` en `MAPA0005`) | 0,75 |
| `CLTR` | `BOCITREN.WAV` | bocina (`.BOCINA` del tren) | 0,75 |
| `METT` | `TANQMETR.WAV` | torreta `TANQUE` (`FUN_005343b0`), en bucle | 0,75 |
| `XGRA` | `EXPLOSI.WAV` | nadie (la granada usa `XPLO`) | — |
| `TNKS` | `DISPARO5.WAV` | disparo (`FUN_005d18b0`) | 0,75 |
| `MXPL` | `MEGAEXPL.WAV` | `FUN_00507160`, que solo lo carga | — |
| `CHOR` | `CHORRO.WAV` | `FUN_00506f70`, unido | 0,75 |
| `GRIL` | `GRILLOS.WAV` | nadie | — |
| `BIRD` | `PAJARO0.WAV` | nadie | — |
| `MBIR` | `PAJARO1.WAV` | nadie | — |
| `WIND` | `VIENTO.WAV` | nadie | — |

Los códigos `SBAR` («aliado: suelta barril») y `CBAR` («aliado: coge barril») son los que aquí se llaman `RABS` y `RABC`: esos dos nombres son el código leído como está en memoria, al revés. La tabla no tiene ninguna entrada `RABS` ni `RABC`, así que no hay nada más que convertir.

## Navegador (nuestro)

- Los WAV se cargan tal cual (Vite los sirve como URL; los de menos de 4 KB van incrustados) y se decodifican con `decodeAudioData`. Al empezar la misión se cargan los de sus comandos. Una frase que aún no se ha cargado no suena, pero gasta el turno, como en el juego.
- El navegador deja el `AudioContext` suspendido hasta que el usuario hace algo. El reproductor lo reanuda en la primera pulsación o tecla (`pointerdown`, `pointerup`, `touchend`, `keydown`). La frase de esa primera pulsación se oye en cuanto se reanuda.
- La duración de cada frase es la de su `AudioBuffer`, y la usa el bloqueo como el `fin` del canal.

## Abierto

- Qué es `bicho+0x348`, que debe existir para que hable.
- Qué orden siguen los seleccionados al recibir una orden en grupo, y por tanto quién habla.
- Si el juego vuelve a activar el interfaz (y dice `SE`) al pulsar el comando ya seleccionado.
- Quién pide `ARGH` (`MUERTE.WAV`, «aliado: muerte aliado»): no se ha visto.
- Volumen y panorámica: `FUN_005f7360` recibe un argumento que aquí siempre es 0 y llama a dos funciones de volumen distintas según él; no se ha mirado.
