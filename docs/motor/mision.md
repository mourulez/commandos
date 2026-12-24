# La misión: objetivos, victoria, derrota y puntuación

Cómo decide el original que una misión se gana o se pierde, qué enseña y qué puntúa. Lo lleva `ClassIntendencia` (`mundo+0x1454`, vtable `0x6e0644`), con una subclase por misión. Los eventos que le llegan (quién muere, qué cae) están en [ruidos-eventos.md §1.2](ruidos-eventos.md#12-los-eventos-obs); cómo arde lo que cae, en [explosiones.md](explosiones.md).

La simulación ya lo hace ([§9](#9-en-el-port)) y el motor lo avisa por el bus, y la interfaz enseña las pantallas. Método y herramientas en [ejecutable.md](../formatos/ejecutable.md).

**obs.** = leído en `Commandos.exe` o en los datos; **inf.** = deducido. Los tiempos, en ticks (20 por segundo).

## 0. En corto

- **Se gana** con todos los objetivos cumplidos, **todos** los comandos vivos y, si la misión tiene vehículo de huida, todos dentro de él y él en el sector de `PUNTOHUIDA` (si lo hay).
- **La 1 no tiene huida**: se gana al volar `RADIOEXP` con los tres vivos, estén donde estén. `EXITPOINTS` no es por donde escapan los comandos: es de las patrullas (§1.2).
- Un objetivo se cumple cuando **empieza** a arder o cuando la persona muere. El orden no importa.
- **Con un comando muerto ya no se puede ganar**, pero la partida sigue; se pierde del todo al completar lo demás, o al morir todos.
- No hay voces: los finales son un texto y una música.

## 1. Lo que se lee del MIS (obs.)

El cargador (`FUN_005ad030`) crea la subclase por el número de `.INTENDENCIA`, crea los elementos y al final (`0x5add4d`) llama al lector `FUN_004696e0` con `.INTENDENCIAINFO`.

| Clave | Defecto | Qué es |
| --- | --- | --- |
| `OBJETIVOS [ [ .OBJETIVO nombre … ] … ]` | ninguno | la lista de objetivos (`+0x10`) |
| · `.SOUNDID` | sin sonido | código de cuatro letras: lo que suena al cumplirse |
| · `.VOLUMEN` | 0 (inf.) | su volumen |
| · `.POSICION [x y z]` | 0 0 0 | desde dónde suena; solo vale con tres números y con alguno distinto de 0. Si no, suena sin posición |
| `VEHICULOHUIDA nombre` (o una lista) | ninguno | la lista de vehículos (`+0x1c`). «Dentro» y «en la salida» solo miran **el primero** |
| `PUNTOHUIDA [x y]` | ninguno | se guarda el número del **sector** del SEC que contiene el punto (`+0xbd4`, `FUN_00612b50`): no es un radio. Sin sector ahí, es como no darlo |
| `RANGOSUPERACION` | 0 | rango mínimo para seguir la campaña (`+0x2f90`) |
| `PUNTUACIONES [ .PAR_TICKS n ]` | **3000** | tiempo de referencia, en ticks (`+0x960`) |
| `EXITPOINTS [ [x y z] … ]` | ninguno | 20 como mucho (`+0xbe8`, cuántos en `+0xbe4`): §1.2 |
| `AMBIENTE` | ninguno | sonidos de fondo de la misión (`+0xbc4`, lector `FUN_005db3a0`, tick `FUN_005db2d0`) |

Ningún MIS usa `SOUNDID`, `POSICION`, `RANGOSUPERACION` ni `AMBIENTE`. `.VOLUMEN` solo aparece con valor 0, en la 0009, la 0019 y la 0020.

### 1.1 Las tres listas y los nombres (obs.)

- **C, los comandos** (`+4`): la llena el cargador (`FUN_005ac1a0`) con cada personaje aliado, incluidos el piloto y los presos. `global+0x74` es cuántos son.
- **O, los objetivos** (`+0x10`), y **V, los vehículos** (`+0x1c`).

Cada registro (`0x2c` bytes) lleva el bicho (`+0`), su sonido (`+4`), si está **marcado** (`+0x20`) y su clave (`+0x28`). Marcar es `FUN_005f4b80(bicho)`; solo la primera vez suena.

El nombre se busca con `FUN_005ca5e0`: el **primer** elemento que se llama exactamente así, con mayúsculas y minúsculas, hasta 31 letras. Si no hay ninguno, el registro queda vacío y no se marca nunca: esa misión no se podría ganar.

Un objetivo que no es un elemento del MIS (`CASA01`, `POL`, `CANON01`…) es el nombre de una casa del VOL (`POLY`). Que la casa del mapa lleva ese nombre como bicho es **inf.**, y encaja con `.TOKENCASA`, que las nombra igual.

### 1.2 `EXITPOINTS` es de las patrullas (obs.)

Su único lector es `FUN_00466540`, que da el punto más cercano a uno dado. Solo lo llama el código de la patrulla (`FUN_00549f40`, desde `0x54b982`). La evaluación de la misión no lo mira.

## 2. Cuándo se cumple un objetivo (obs.)

| Qué es | Cuándo se marca | Ejemplos |
| --- | --- | --- |
| elemento, casa del mapa, árbol | al **empezar a arder** (evento 3) | `RADIOEXP`, `DEPOSITO`, `CASA01` (0004) |
| vehículo | igual: al reventar | `CAMION`, como vehículo perdido |
| casa del MIS con `acCasaLogica` | cuando cede la casa del mapa a la que está unida (evento 3 con su propio nombre) | `COMANDANCIA` (0016) |
| persona | en el primer tick de «muerto», acabada la animación de caer (evento 3) | `INGENIERO1`…`4` (0010), `GENERAL` (0016) |

- El evento 4 (se acabó el fuego) vuelve a marcar lo mismo: no cambia nada.
- Un comando muerto (evento 1) se marca en C (`FUN_004654f0`), también en el primer tick de «muerto».
- **«Terminado»** (`FUN_005f5000`) es otra cosa: todos los de la lista marcados y ya sin ninguna acción en marcha (`bicho+0x38 & 4`), es decir, con el fuego apagado. Lo usan la misión 1 (§5) y la pérdida del vehículo (§3.2).

## 3. La evaluación (obs.)

### 3.1 Cuándo

El tick de la misión (`vtbl+0x54`) va **el primero** de la fase de acciones (`FUN_005977f0`), después de la física y antes que las acciones de todos. Lo que arde o muere en el tick T se evalúa en T+1. En pausa no corre.

El tick de la base (`FUN_004683f0`): suma 1 a los ticks jugados (`+0x968`, lo que se compara con `PAR_TICKS`), rehace la energía total (`FUN_00465f10`), evalúa (`FUN_004671c0`), y lleva los sonidos de ambiente y el volumen de la sirena (−0,0015 por tick).

**`FUN_004671c0`** es una máquina de dos estados:

| Estado (`+0x2f88`) | Cada tick |
| --- | --- |
| apagada (`+0x2f80` = 0) | nada. La encienden las subclases al empezar la misión |
| 0, evaluar | `FUN_00466870(FUN_004656a0())`; con −1 no pasa nada |
| 1, esperar | si la cuenta (`+0x2f84`) no es 0, le resta 1. Si es 0, pregunta al veto por el código pendiente (`+0x2f8c`): si lo veta, la evaluación se apaga; si no, `FUN_00466870(código)`. Solo el código 5 vuelve al estado 0 (`0x466ca0`): los demás son finales y se quedan aquí |

La espera se arma con 100: si se arma en el tick E, el final sale en **E + 101** (unos 5 s). Mientras tanto **todo el juego sigue**; solo deja de evaluarse, así que nada de lo que pase cambia el resultado.

**El veto** es el método 10 de la subclase: 1 deja pasar el código, 0 lo para y apaga la evaluación. La base devuelve siempre 1.

### 3.2 `FUN_004656a0`, paso a paso

`vivos` (`FUN_005f4f40`) = los de C que ni están muertos (la bandera `+0x228 & 0x1000`) ni son presos encerrados (dentro de algo, `+0x138`, y con el modo `+0x180` a 2, Detenido). El que va detrás del cabo que lo ha detenido cuenta como vivo ([detencion.md §6.3](detencion.md#63-qué-cuenta-como-capturado)). `total` = cuántos hay en C.

Esa bandera no la pone el impacto (`FUN_00512790`, que solo deja a `ClassAcMuerte` en el estado 3), sino su tick siguiente, al empezar a caer (`0x512d66`, en `FUN_005129d0`).

```
evaluar():
  si vivos == 0:                       esperar(4);  devuelve -1
  si hay algún C marcado y !avisadoMuerto:
      avisadoMuerto = 1;               devuelve veto(8)

  si V no está vacía y todos los V están marcados:
      pendientes = O no está vacía y O no está «terminada» (§2)
      si !avisadoVehiculo:             esperar(pendientes ? 5 : 6)
      si no, si !pendientes:           esperar(7)
      devuelve -1

  dentro = vivos > 0 y todos los vivos están en V[0]      (+0x138 == V[0])
  si V no está vacía y !dentro:        rearmado = 1;  devuelve -1

  hechos   = O vacía o todos los O marcados
  enSalida = V vacía, o sin PUNTOHUIDA, o sector(V[0]) == sector de PUNTOHUIDA

  si !hechos:
      si V vacía o !enSalida:          devuelve -1
      devuelve veto(3)
  si vivos < total:                    devuelve veto(2)    # sin mirar enSalida
  si enSalida:                         devuelve veto(1)
  devuelve -1
```

| Nombre | Campo | Al empezar |
| --- | --- | --- |
| `avisadoMuerto` | `+0x2f98` | 0 |
| `avisadoVehiculo` | `+0x2f94` | 0; lo pone a 1 el código 5 |
| `rearmado` | `+0x2f74` | 1 |
| `acabada` | `+0x2fa0` | 0; lo pone a 1 un final: una derrota o la victoria (`0x466b00`, que no mira si ya lo estaba) |

- `dentro` cuenta a los de C que están en el vehículo; tienen que ser tantos como `vivos`.
- Sin vehículo de huida se salta la parte del vehículo: basta con los objetivos.
- `+0x180 == 2` es «detenido» (`FUN_004fc1a0`): también lo busca la cárcel en sus ocupantes (`FUN_004ef470`) y lo mira la 0013 en su `PRES`.

## 4. Los finales y los avisos (obs.)

`FUN_00466870(código)` (tabla en `0x466cdc`). El texto se busca primero en el STR de la misión y después en `GLOBAL.STR`; si no está, sale «CADENA DESCONOCIDA».

| Código | Texto | Qué dice | Qué es |
| --- | --- | --- | --- |
| 1 | `IOK2` | HAS COMPLETADO LA MISIÓN CON ÉXITO. | **victoria** |
| 2 | `ALOL` | TODOS TUS HOMBRES DEBEN ESCAPAR. | **derrota**: todo hecho, pero falta alguien |
| 3 | `NOOB` | HAS CONSEGUIDO ESCAPAR, PERO NO HAS DESTRUIDO LOS OBJETIVOS. NO PODRÁS SEGUIR CON LA SIGUIENTE MISIÓN MIENTRAS NO LOS HAYAS DESTRUIDO. | aviso, una vez cada vez que suben todos |
| 4 | `ALMU` | TODOS TUS HOMBRES HAN MUERTO O HAN SIDO CAPTURADOS. | **derrota**, tras la espera |
| 5 | `NOES` | AHORA NO TIENES VEHÍCULO DE HUIDA. | aviso, una vez, tras la espera: quedan objetivos |
| 6 | `NOES` | (el mismo) | **derrota**, tras la espera: ya no quedan |
| 7 | `NOVE` | HAS TERMINADO LA MISIÓN, PERO NO TIENES VEHÍCULO DE HUIDA. | **derrota**, tras la espera, después de un 5 |
| 8 | `AMUC` | **no está en ningún STR** | aviso, una vez: ha muerto el primero |

**La victoria** tiene otras formas: `IOK1` («HAS COMPLETADO EL JUEGO CON ÉXITO.») si no hay misión siguiente (`FUN_00466760`); `NPSE`, si el rango es menor que `RANGOSUPERACION` (`FUN_00466040`; ni la clave ni el texto están en los datos); y `3OK3` en las de entrenamiento.

**Una derrota** (`FUN_00465e40`) solo sale si `acabada` es 0, y la pone a 1. **Un aviso** (`FUN_00465d70`) solo sale si `acabada` es 0 y `rearmado` es 1, y lo pone a 0. `rearmado` vuelve a 1 cada tick en que hay vehículo y no están todos los vivos dentro, y con el código 5, **después** de intentar su aviso (`0x466c8a`). Por eso:

- `NOOB` no se repite mientras no baje alguien del vehículo;
- en una misión sin vehículo sale un aviso como mucho;
- si el vehículo revienta con todos dentro y ya había salido `NOOB`, el aviso 5 no sale, pero cuenta como dado.

El original enseñaría «CADENA DESCONOCIDA» en el código 8 (**inf.**: se ha buscado `AMUC` en todos los datos). `GLOBAL.STR` tiene un texto que le va y que nadie usa: `IAMU`, «UNO O VARIOS DE TUS HOMBRES HAN MUERTO DURANTE LA MISIÓN: PARA COMPLETAR CON ÉXITO LA MISIÓN, NECESITAS A TODOS TUS HOMBRES».

### 4.1 Qué pasa en la pantalla

Cada final pide un modo de pantalla (`mundo+0x104`), que entra al acabar ese frame (`0x59c167`):

| Modo | Cuándo | Título | Después |
| --- | --- | --- | --- |
| 5 | aviso | `GOVE`, «JUEGO TERMINADO» | se cierra y **la partida sigue** |
| 6 | derrota | `GOVE` | no se vuelve a la partida |
| 7 | victoria | la pantalla de puntuación (§6.3) | |
| 8 | entrenamiento | `MCOM`, «MISIÓN COMPLETA» | |
| 9, 10 | fin del juego, rango insuficiente | la pantalla de puntuación | |

- En todos ellos **la simulación está parada**: el mundo se queda quieto detrás del texto.
- Aceptan una tecla a partir de 15 frames.
- **Suena** música de `DATOS\MUSICA\`, a volumen 0,75 (`FUN_00573830`): en 5 y 6, `FRACASO1`, `2` y `3.WAV`, por turno; en 7 a 10, `FELIZ1`, `2` y `3.WAV`, por turno. No hay ninguna voz.

### 4.2 Avisos al cumplir un objetivo

No sale nada en la pantalla. Solo está el sonido del objetivo (`FUN_005db8d0`); con el código a 0 el gestor de sonidos vuelve sin hacer nada (`0x5d6e75`), y ninguna misión da `SOUNDID`: **no suena nada**.

## 5. Las subclases

Métodos que cuentan aquí: 4 (evento 3), 10 (veto), 13 (empezar la misión), 14 (lector), 17 (guion de códigos), 21 (tick). Todas encienden la evaluación al empezar.

**Misión 1, `ClassIntendencia00` (`0x6e09ac`), obs.:**

- Veto (`FUN_0046b640`): con el código 1 o el 2, lo guarda (`+0x2fac`), pone `+0x2fa8` = 1 y devuelve 0, así que la evaluación se apaga. Los demás pasan.
- Tick (`FUN_0046b710`): con `+0x2fa8` = 1, espera a que O esté «terminada» (la radio, apagada) y entonces llama a `FUN_00466870(código)`. Después, el tick de la base.
- **El resultado se decide al estallar la radio y se enseña al apagarse el fuego.** Si alguien muere entre medias, no cambia.
- Su STR trae `FAIL` («HAS DESTRUIDO EL REPETIDOR ENEMIGO, PERO DEBES MANTENER VIVOS A TODOS TUS HOMBRES») y `MIOK` («HAS DESTRUIDO EL REPETIDOR ENEMIGO.»), pero el ejecutable no tiene esos códigos: salen `ALOL` e `IOK2`.

**Misión 2, `ClassIntendencia01` (`0x6e0a44`), obs.:** cambia los métodos 1, 13, 17 y 22, sin efecto en el final. Es la evaluación de la base.

**Las demás**, sin leer a fondo (`FLU-05`). «Cambia» = tiene veto propio o llama por su cuenta a `FUN_00466870`:

| Mapa | vtable | Métodos propios | ¿Cambia el final? |
| --- | --- | --- | --- |
| 0002 | `0x6e0ac4` | 4 `46bec0`, 10 `46bc60`, 13 `46bab0`, 21 `46bb30`, 23 | sí |
| 0003 | `0x6e0bf4` | 1 `46d850`, 4 `46c540`, 9 `46cd00`, 10 `46c520`, 13 `46d6d0`, 21 `46d430` | sí |
| 0004 | `0x6e0db4` | 1 `46e070`, 4 `46e190`, 10 `46dc40`, 13 `46dec0`, 21 `46e220` | sí |
| 0005 | `0x6e0e94` | 1 `46e6c0`, 4 `46e6d0`, 6 `46f950`, 13 `46f5a0`, 17 `46eb30`, 21 `46f680` | añade entradas a las listas |
| 0006 | `0x6e126c` | 1 y 10 `46fb70`, 13 `46fad0`, 21 `46fc20` | sí |
| 0007 | `0x6e131c` | 10 `46ff80`, 13, 21 `46fe80` | sí |
| 0008 | `0x6e139c` | 4 `470230`, 10 `4701d0`, 13, 21 `4700e0` | sí |
| 0009 | `0x6e1434` | 4 `470520`, 10 `4704c0`, 13, 21 `4703e0` | sí |
| 0010 | `0x6e156c` | 1 `471210`, 4 `470700`, 6 `4706e0`, 10 `470740`, 13 `4711b0`, 21 `470dc0`, 23 | sí; derrota propia con `BOOM` |
| 0011 | `0x6e1664` | 1 `471940`, 13 `471ce0`, 21 `4718e0`, 23 `471480` | no se ha visto |
| 0012 | `0x6e1714` | 1 `472210`, 4 `4721d0`, 10 `472250`, 13 `4722d0`, 21 `472350`, 23 | sí |
| 0013 | `0x6e17c4` | 10 `472690`, 13, 21 `472560` | sí; aviso propio `NOPR` |
| 0015 | `0x6e184c` | 1 `4728c0`, 4 `472920`, 13 `472890` | añade entradas a las listas |
| 0016 | `0x6e18dc` | 1 `473570`, 4 `473080`, 10 `472d50`, 13 `4734c0`, 17 `472d60`, 21 `473050`, 23 | sí; `HUGE` está junto a su vtable (inf.) |
| 0017 | `0x6e1a6c` | 1 `474720`, 10 `473870`, 13 `4740c0`, 21 `474680` | sí |
| 0018 | `0x6e1b3c` | 13 | no |
| 0019 | `0x6e1bbc` | 13, 22 | no |
| 0020 | `0x6e1c3c` | 4 `474bb0`, 13 `474c50`, 14 `474aa0`, 22 | no se ha visto |

- El método 13 de 0002, 0003, 0004, 0005, 0006, 0010, 0012, 0015 y 0016 añade entradas a las listas (`FUN_005f5590`): sus objetivos no son solo los del MIS.
- Las de entrenamiento (0021 a 0026: `0x6e1cdc`, `6e1d64`, `6e1de4`, `6e1e64`, `6e1ee4`, `6e1f64`) usan el modo tutorial (`FUN_00465ab0`). Fuera de alcance.
- De los textos de los STR de misión, el ejecutable solo contiene `BOOM`, `NOPR`, `HUGE` e `IOK2`. Los de la 0002, 0003, 0004, 0009 y 0012 (`MIIN`, `ESMU`, `ALIA`, `DEPO`, `NOPI`, `BAD1`–`3`, `NOAL`, `NOHO`) y los `AUD1`, `AUD2`, `IND2` e `INTE` de la 0006 no los enseña nadie.

## 6. La puntuación (obs.)

### 6.1 Qué se cuenta

| Qué | Dónde | Cuándo |
| --- | --- | --- |
| ticks jugados | `+0x968` | cada tick de la misión |
| energía perdida | `+0xbb8` | evento 9 (`FUN_005135c0`), en cada impacto a un aliado: el daño **entero** del impacto, aunque pase de lo que le quedaba. Sale antes de mirar si aún vive: también cuentan los que recibe mientras muere |
| soldados, vehículos y edificios destruidos | `+0x278`, `+0x718`, `+0x4c8` | evento 3 (`FUN_00466650`) |
| cuántos había | `+0x268`, `+0x708`, `+0x4b8` | al cargar |

Los destruidos se cuentan **por clase** (`bicho+0x22c`, que pone `FUN_00467860` al cargar), no por bando: 1, edificio, con `AcExplotaCasa`; 2, vehículo, con `AcExplotaVeh`; 4, soldado, con `AcMuerte` y la bandera de soldado alemán (`+0x228 & 4`). Si un elemento junta varias, no cuenta en ninguna.

### 6.2 Las fórmulas

```
daños   = 3 − limita(floor(4 · limita(perdida / (200 · comandos), 0, 1)), 0, 3)   # FUN_005c05b0, FUN_005c0780
tiempo  = limita(3 − floor(ticks / PAR_TICKS − 0,5), 0, 3)                        # FUN_005c0650, FUN_005c0750
méritos = floor((daños + tiempo) / 2)                                             # FUN_005c07c0, de 0 a 3

total  += méritos                                   # de la campaña (global+0x58), solo al ganar (FUN_00466820)
rango   = min(10, floor(total / 6))                 # FUN_005c0880
avance  = min(5, total − 6 · rango)                 # FUN_005c08b0
```

`comandos` son los de la lista C. Las bajas y los edificios se enseñan, pero **no puntúan**.

| | 3 estrellas | 2 | 1 | 0 |
| --- | --- | --- | --- | --- |
| Tiempo, misión 1 (3100) | < 4650 ticks (3:52) | < 7750 | < 10850 | desde ahí |
| Tiempo, misión 2 (6980) | < 10470 (8:43) | < 17450 | < 24430 | desde ahí |
| Daños, misión 1 (3 comandos, 600) | < 150 perdidos | < 300 | < 450 | desde ahí |
| Daños, misión 2 (5 comandos, 1000) | < 250 | < 500 | < 750 | desde ahí |

### 6.3 La pantalla (`FUN_005741d0`)

De 640 × 480, centrada:

| Qué | Punto |
| --- | --- |
| soldados, vehículos y edificios destruidos | (350, 63), (…, 102), (…, 141) |
| estrellas de tiempo, de daños y de méritos (`ESTRELLA1.RLE`, `ESTRELLA2.RLE`) | (309, 209), (…, 249), (…, 290) |
| avance hacia el rango siguiente | (156, 337) |

Fondo por rango, `PUNT001.BMP` a `PUNT011.BMP`; los nombres de rango, `4000` a `4010` («LANCE-CORPORAL»… «MARISCAL DE CAMPO»); el ascenso, `PROM0000.RLE` (un BMP de compresión 4 sin tabla de filas: las filas RLE van seguidas, de arriba abajo), que se pinta encima del nombre del rango, en (466, 71) de la pantalla de 640 × 480 (**obs.**, `FUN_005741d0`). Los rótulos (`4SOL`, `4VEH`, `4EDI`, `4TIE`, `4DAR`…) están en `GLOBAL.STR`, pero el código no los usa: irán pintados en el fondo (**inf.**).

## 7. Los datos de la campaña (obs.)

`.INTENDENCIA` es el número del mapa. «Misión» es su puesto en la campaña: el `.NUMMISION` de `DATOS\MISIONES\MISIONES.DAT` (lector `FUN_005761f0`), no una clave del MIS. El guion del briefing (`.INTROSCRIPT`, en el MIS) lleva el mismo número, salvo en la 0002 (3) y la 0003 (4), que van cruzados.

| Mapa | Misión | Objetivos | Qué son | Vehículo | `PUNTOHUIDA` (sector) | `PAR_TICKS` |
| --- | --- | --- | --- | --- | --- | --- |
| 0000 | 1 | `RADIOEXP` | elemento | – | – | 3100 |
| 0001 | 2 | `DEPOSITO` | elemento | `CAMION` | 1814 1781 (83) | 6980 |
| 0002 | 4 | `CUARTEL` | elemento | `LANCHA` | – | 15100 |
| 0003 | 3 | – | | `CAMIONHUIDA` | – | 9103 |
| 0004 | 10 | `STUKA01`, `STUKA02`, `CASA01` | casas del mapa | `JUNKER` | – | 10000 |
| 0005 | 13 | `AGUJEROPROA`, `DEPOSITOS` | elementos | `BALSA` | 81 4008 (462) | 22420 |
| 0006 | 5 | `RADAR` | elemento (`acExplotaEstatico`) | `AUTOGIRO` | – | 5517 |
| 0007 | 6 | `EXPL_LEOP1` | elemento | `VOLQUETE` | – | 11200 |
| 0008 | 8 | `PLATAIZQ`, `PLATADER`, `DEPAGUA`, `BARR1`–`BARR6` | elementos | `CAMIALI` | – | 23000 |
| 0009 | 9 | `POL`, `RADAR`, `CASA04`, `ALMACEN`, `CAN` | casas del mapa, salvo `RADAR` y `ALMACEN` (elementos) | `CAMION_HUIDA` | – | 5921 |
| 0010 | 16 | `INGENIERO1`–`4` | personas | `CAMION` | – | 11000 |
| 0011 | 18 | `BOQUETE_PUENTE`, `BOQUETE1_PUENTE`, `BOQUETE2_PUENTE` | elementos | `CAMION` | 2969 3313 (619) | 14600 |
| 0012 | 17 | – | | `CAMIONALIADO` | – | 27400 |
| 0013 | 12 | – | | `KUBE` | – | 20122 |
| 0015 | 11 | `TORRE1`–`4` | elementos (`acExplotaEstatico`) | `TANQUETA` | 25 980 (283) | 19200 |
| 0016 | 15 | `GENERAL`, `COMANDANCIA` | persona y casa del MIS | `CAMION_HUIDA` | 377 102 (100) | 24000 |
| 0017 | 19 | `MISIL01`–`03` | elementos (`acExplotaEstatico`) | `BARCA` | 3000 −22 (536) | 22400 |
| 0018 | 7 | `EXPL_SUB1`, `EXPL_SUB2` | elementos | `BALSA` | 3113 3952 (596) | 11715 |
| 0019 | 14 | `CANON01`–`04` | casas del mapa | `BARCA` | 2758 4331 (853) | 31000 |
| 0020 | 20 | `V2_A`, `V2_B`, `COMANDANCIA` | elementos | `TANQUE_ALIADO` | 397 3539 (119) | 25300 |

- «Sector» es el índice en `sectors` de `parseSec`. La 0011 usa el SEC de la 0010.
- La 0011 y la 0016 no tienen `EXITPOINTS`. La 0011 y la 0013 repiten `.INTENDENCIAINFO` más abajo: el segundo de la 0011 está vacío y el de la 0013 solo tiene `EXITPOINTS`. El que vale es el **primero** (inf.: es el que tiene el vehículo).

## 8. Ejemplos para tests

T es el tick en que algo cede; la primera evaluación que lo ve es la de T+1. Un comando deja de contar como vivo cuando **empieza a caer**, un tick después del impacto.

### 8.1 Misión 1 (3 comandos; `RADIOEXP` en (298, 357), `TIEMPO` 50, explosión de radio 150 y daño 200)

| Qué pasa | Resultado |
| --- | --- |
| `RADIOEXP` empieza a arder en T, los tres vivos | en T+1 queda decidido el **1**; sale en la primera pasada con el fuego apagado |
| lo mismo, y un comando muere entre T+2 y el final del fuego | sigue siendo **1** |
| la explosión de la radio mata a un comando en el mismo T | **1**: no empieza a caer hasta T+1, después de la evaluación, que aún ve tres vivos |
| un comando muere antes | aviso **8** en el tick siguiente a su «muerto», y se sigue jugando; al volar la radio, **2** |
| mueren los tres antes de volarla: el último empieza a caer en T | se arma la espera en T+1 y sale el **4** en T+102 |
| lo mismo, y la radio vuela durante la espera | **4**: ya no se evalúa |

Los códigos 3, 5, 6 y 7 no pueden salir: no hay vehículo.

### 8.2 Misión 2 (5 comandos; `DEPOSITO` en (1230, 760); `CAMION`; sector 83)

El sector 83 es `(1769, 1674) (1833, 1730) (1835, 1868) (1733, 1776)`. Cuenta el sector del punto del camión.

| Qué pasa | Resultado |
| --- | --- |
| `DEPOSITO` ardió, los cinco en `CAMION` y el camión entra en el sector 83 | **1**, en la primera evaluación, sin espera |
| lo mismo, pero uno de los cinco no ha subido, o el camión no está en el 83 | nada: se sigue jugando |
| los cinco en el camión, en el 83, sin volar `DEPOSITO` | aviso **3** una vez; si alguien baja y vuelve a subir, otra |
| y uno de ellos muere dentro | nada: sale del camión en el mismo tick en que deja de contar como vivo ([§9](#9-en-el-port)) |
| y desde dentro, sin moverse, `DEPOSITO` vuela | **1**: el orden da igual |
| uno murió (aviso **8**), `DEPOSITO` ardió y los cuatro suben al camión | **2** en el acto, **en cualquier sitio** del mapa |
| mueren todos: el último empieza a caer en T | **4** en T+102 |
| el camión revienta en T con `DEPOSITO` en pie | aviso **5** en T+102 y se sigue jugando; cuando `DEPOSITO` arde **y se apaga**, otra espera y **7** |
| el camión revienta en T con `DEPOSITO` ya apagado | **6** en T+102 |
| el camión revienta con `DEPOSITO` aún ardiendo | como en pie: **5** y después **7** |

### 8.3 Puntuación

- Misión 1 ganada en 3000 ticks con 100 de energía perdida: tiempo 3 (`floor(0,97 − 0,5) = 0`), daños 3 (`floor(0,67) = 0`), méritos 3.
- Misión 2 en 12000 ticks con 300 perdida: tiempo 2 (`floor(1,72 − 0,5) = 1`), daños 2 (`floor(1,2) = 1`), méritos 2.
- Las dos seguidas: total 5, rango 0 (`4000`), avance 5. Con un mérito más, rango 1.

## 9. En el port

| Qué | Dónde |
| --- | --- |
| Lo que se lee del MIS (§1): objetivos, vehículos, punto, `PAR_TICKS` y el número de `.INTENDENCIA` | `resolveMissionGoals`, [src/formats/mission.ts](../../src/formats/mission.ts) |
| Las listas, la máquina, los códigos y los avisos (§3, §4) | `stepMission` y `announce`, [src/sim/mission.ts](../../src/sim/mission.ts) |
| Lo propio de cada misión (§5): el veto (`allows`) y su tick (`tick`) | [src/sim/missions/](../../src/sim/missions/): solo la 1, que guarda el 1 y el 2 en `held` hasta que se apaga la radio |
| Buscar los nombres y el sector, marcar, contar y mirar quién vive y quién está dentro | [src/sim/world/mission.ts](../../src/sim/world/mission.ts) |
| Las fórmulas (§6.2) | [src/sim/score.ts](../../src/sim/score.ts) |

- **Entrada:** `goals` de `mission.json`, que escribe el conversor; `mapViewer.ts` se lo da a la partida, y ella a `createMissionWorld`. Sin él, `World.mission` es `null` y no se gana ni se pierde nada.
- **Salida:** `World.takeNotices()` da lo que se ha anunciado desde la última vez y lo olvida: `{ code, result, score }`. `result` es `won`, `lost` o `warning`; `won` y `lost` acaban la misión, y después no sale nada más. `score` lleva los ticks, `PAR_TICKS`, la energía perdida, cuántos comandos había y lo destruido de cada clase, con cuántos había.
- **Por el bus** ([bus.ts](../../src/bridge/bus.ts)): la partida (`gameSession.ts`, con [missionReport.ts](../../src/engine/game/missionReport.ts)) manda dos eventos, y el store `game` guarda lo último de cada uno:
  - `engine:mission`, un final o un aviso, una vez cada uno, al pintar el tick en que sale: `{ code, result, score, stars }`. `stars` son las estrellas de tiempo y de daños y los méritos de `score`. No para nada: la simulación sigue hasta que la interfaz la pause;
  - `engine:objectives`, la lista en el orden del MIS, al empezar y cada vez que se cumple uno: `{ name, met }`. `met` es `marked`: empieza a arder o muere.
- **Las pantallas** (`App.vue`): los avisos y finales se encolan en `useGameStore().notices` y se enseñan de uno en uno. Con una en pantalla, la partida está en pausa (`ui:pause` y `ui:pause-menu`), P y Esc no abren la pausa y, al ocultarse la página, sigue ahí. No aceptan nada hasta pasados 750 ms (15 ticks).
  - [MissionScreen.vue](../../src/components/MissionScreen.vue): avisos («Continuar», y con el 8, «Reiniciar nivel», que pide confirmación) y derrotas («Reiniciar nivel», «Menú principal»);
  - [VictoryScreen.vue](../../src/components/VictoryScreen.vue): la victoria, con lo de §6.3: el texto `IOK2`, los destruidos de cada clase, las estrellas de tiempo, de daños y de méritos (3 huecos cada una), el avance (5 huecos); las estrellas que faltan se ven apagadas en las cuatro filas, el rango con su uniforme y, si se asciende, «Ascendido a» encima del nombre. «Siguiente misión» (solo si está importada), «Reiniciar nivel» y «Menú principal». Los rótulos y los nombres de rango son los pintados en `PUNT000` a `PUNT011`, con las tildes que allí les faltan, y el ascenso va con la letra de los menús en lugar del dibujo `PROM0000.RLE` (las dos cosas, **nuestro**).
- **Los dibujos:** `pnpm convert:ui` los recorta de `PUNT000` a `PUNT011` y `GLOBAL.WAD` a `assets/ui/score/`, y saca de `MISIONES.DAT` el orden de la campaña (`assets/ui/score.json`). Que `ESTRELLA1` es la de tiempo y daños y `ESTRELLA2` la de méritos y avance es **inf.**
- **Los méritos de la campaña** ([campaign.ts](../../src/stores/campaign.ts)): se guarda en `localStorage` (`commandos.campaign`, con versión) el total tras ganar cada misión, y la misión N parte del de la N − 1, así que repetirla no suma dos veces. En el original el total viaja en la contraseña de cada misión (`FUN_00466760` → `FUN_005be270`, con `global+0x58`): **inf.**
- **«Jugar misión»** (**nuestro**, el original no la tiene): [MissionCarousel.vue](../../src/components/MissionCarousel.vue) enseña, en el orden de la campaña, las misiones importadas ([missionList.ts](../../src/components/missionList.ts)), todas abiertas, con la ilustración que recorta `pnpm convert:mission`, el título, la fecha y el lugar. Una misión jugada así no apunta méritos: la pantalla de logros enseña solo los de esa partida (rango y avance, sin «Ascendido a») y no ofrece «Siguiente misión»; «Menú principal» de los finales vuelve a la lista, y el de la pausa, al menú de inicio. Que la partida es suelta se guarda también en `history.state`, para que recargar la página no la convierta en una de campaña.
- **Los textos** los carga la interfaz, de todas las misiones importadas, antes de empezar ([missionTexts.ts](../../src/components/missionTexts.ts)): primero el mensaje de la misión y después el común.
- **La música** ([music.ts](../../src/components/music.ts)): en avisos y derrotas, `FRACASO1` a `3`, y en la victoria, `FELIZ1` a `3`, cada grupo por turno, a 0,75. Suenan una vez (obs.: `FUN_00573830` abre la pista con el segundo argumento de `FUN_005d6fa0` a 0, y `FUN_005d78a0` le pone entonces `AIL_set_stream_loop_count(1)`). La de la misión se queda donde iba y sigue al continuar. Obedecen a la opción «Música» y se descargan cuando la partida ya ha empezado.
- **El panel** (`?debug=1`) enseña los objetivos y el último final o aviso.
- **Cuándo:** es lo primero de `World.step`. Los eventos `dead`, `destroyed` y `energy` (el 9, desde `impact`) solo marcan y cuentan, en `emitEvent`, antes que los consumidores.
- **`vivos`** son los que no tienen `death` o aún están en `dying`: `die` los pasa a `falling` un tick después del impacto y, en ese mismo tick, los saca de su vehículo.
- **«Terminado»:** lo que arde, con su `destroyed`; una persona, una casa del MIS que cae y lo demás, con su `dead` (**inf.**).
- **`who`:** el objetivo se busca por el nombre del personaje (`PATR_0001`) o del elemento, y se guarda su id. Las casas y los árboles del VOL llevan el de su polígono, que es también el de sus eventos.
- **Se guarda** todo menos lo que viene de la misión ([guardado.md](guardado.md)).

**Falta:** los presos encerrados, que no son `vivos`: no los hay hasta la cárcel (SOL-07.2). El que solo está detenido no cambia nada aquí.

**Nuestro:**

- si un objetivo o un vehículo no es nada en el mundo, porque el port aún no lo modela, el mapa se juega sin objetivos ni final (`World.mission` es `null`) y la consola dice qué nombre falta (`World.missingGoals`). En el original, la misión no se podría ganar. En los niveles de `LEVELS` tienen que estar todos: lo exige un test;
- un final sale una sola vez, también la victoria, y con él la misión deja de contar. El original pararía ahí el juego;
- quien muere en el vehículo de huida sale de él en el tick en que deja de contar como vivo. En el original sale al menos un tick después (obs.: `FUN_0053a370` ve la bandera y `FUN_0053a240` lo pasa al estado 5; el tick siguiente, `FUN_005388a0` pone `+0x138` a 0). Durante ese tick hay más dentro que vivos, así que `rearmado` vuelve a 1 y el aviso 3 saldría otra vez (**inf.**);
- cada destruido cuenta una vez. `CASA_CARCEL` (0001) cae con `CARCEL01` y además arde por su cuenta: aquí manda dos `dead`.

**Decidido por el usuario:** el código 8 enseña `IAMU` y deja continuar o reiniciar (**nuestro**: el texto del original no existe). En lo demás, como el original: la 1 usa `IOK2` y `ALOL`, no sus `FAIL` y `MIOK`, y los avisos llevan el título «JUEGO TERMINADO».

**Tests:** [MissionScreen.spec.ts](../../src/components/__tests__/MissionScreen.spec.ts) (las pantallas), [missionTexts.spec.ts](../../src/components/__tests__/missionTexts.spec.ts) (la carga de textos), [missionGoals.spec.ts](../../src/engine/game/__tests__/missionGoals.spec.ts) (§8.1 y §8.2 con los datos de la 1 y la 2), [mission.spec.ts](../../src/sim/__tests__/mission.spec.ts) (la máquina), [score.spec.ts](../../src/sim/__tests__/score.spec.ts) (§8.3) y [mission.spec.ts](../../src/formats/__tests__/mission.spec.ts) (el lector, con la tabla de §7 si están los originales).

### La pantalla «Mapa y objetivos» (nuestro)

El original enseña las pistas en un cuaderno. El port las enseña desde la pausa, con los objetivos (los cumplidos, marcados) y el mapa reducido de la misión (`minimap.webp`). Al abrirla, la interfaz pide `ui:map-positions` y el motor contesta con `engine:map-positions`, en píxeles del mapa: los comandos vivos (el que va en un vehículo, donde esté el vehículo), los objetivos del MIS y el punto de `PUNTOHUIDA`. No salen soldados. Es una foto de ese momento: la partida está en pausa. El código está en [MapScreen.vue](../../src/components/MapScreen.vue) y [missionReport.ts](../../src/engine/game/missionReport.ts).

## 10. Abierto

- Qué se puede elegir después de una derrota o una victoria: las pantallas que siguen a los modos 6 a 10 (`FUN_00572940`) no se han leído.
- La contraseña de la misión siguiente (`FUN_00466760` → `FUN_00576da0`, `FUN_005be270`): cómo se busca la siguiente en la lista de `MISIONES.DAT` no se ha leído; que es la del `NUMMISION` siguiente es **inf.**
- Los guiones de las demás misiones: aquí solo está si tocan el final (`FLU-05`).
- Si un vehículo que se pierde sin arder (una balsa pinchada, en la 0005) manda el evento 3.
- El volumen por defecto de un objetivo sin `.VOLUMEN` no se ha comprobado; sin `SOUNDID`, da igual.
