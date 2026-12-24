# El rifle con mirilla del francotirador

`IT_MIRILLA` es la tercera arma de `ClassAUDisparar`, después de la pistola y la metralleta: el francotirador la desenfunda, el cursor pasa a ser una lente de aumento y cada clic es un tiro de 100 a menos de 1000. Desde la balsa dispara por otro código, sin desenfundar.

Este documento dice solo lo que cambia con respecto a la pistola. Lo común está en [disparo.md §1](disparo.md) (estados, línea de tiro, registro del tiro), [verbos.md §1.3](verbos.md#13-munición-obs) (munición) y [disparo.md §2](disparo.md#2-lo-que-hace-el-port) (las armas en el port). Método y herramientas, en [ejecutable.md](../formatos/ejecutable.md); todo se ha leído con `tools/re/exe.py`, sin decompilar.

**Obs.** = lo hace el código o está en los datos (se cita la dirección). **Inf.** = deducido. **Nuestro** = decisión del port. Un tick son 50 ms. `bicho+0xNN` son campos del personaje; `+0xNN` sin más, de la acción.

## 1. Lo observado en el original

### 1.1 Resumen

| | Pistola | Mirilla |
| --- | --- | --- |
| Verbo / índice del arma | 1 / 1 | **12 / 2** |
| Alcance (3D, entre puntos de tiro, + 0,1) | 300 | **1000** (`0x6de728`) |
| Impacto | tipo 0, potencia 40 | tipo 0, **potencia 100** |
| Enfriamiento `+0x2c` | 1 | **10** |
| Gasto por tiro | nada | **1 bala** |
| Fogonazo | `DISPAROPISTOLA` | **ninguno** |
| Secuencias | `…PISTOLA` | `DESENFUNDARIFLE`, `APUNTARIFLE`, `DISPARARIFLE` |
| Sonido | `PIPA` | **`MIRI`** (`FRANCO.WAV`, a 0,75) |
| Ruido del tiro | sí | **nadie lo oye** |
| Ruido del fallo | `PING`, radio 125 | `PING`, radio 125 |
| Altura del tirador (`bicho+0x58`) | entera (40) | **la mitad (20)** mientras la tiene fuera |
| Cursores puede / no puede | `0x1c` / `0x1d` | `0x18` / `0x19`: la **lente** |
| Desde un vehículo | no | **sí**, con `FTCANSHOOT` (la balsa) |

Registro del verbo (`0x7b1ef8`, lo llena `FUN_006d36f0`): id 12, código `MIRA`, `+0x38` = 1 (mientras corre, la pila sigue enseñando los demás verbos, como con la pistola), `+0x48` = 40 (`auDisparar`), subcomando `MIRILLA`, `+0x74` = 0, cursores `0x18` y `0x19`, `+0x90` = 1 (`BPERMITIDOENVEHICULOS`).

### 1.2 Sacarla y guardarla (a pie)

**Sacarla** (`FUN_00426040`, el método 12): lo de la pistola. Pide `DESENFUNDARIFLE` (velocidad 1, prioridad 6, una vez), `+0x104` = lo que dura (6 ticks), dice `NM` y pasa al estado 1. Con el índice 2, además, y después de pedir la animación:

- guarda `bicho+0x58` en `+0x100` y hace `bicho+0x58 *= 0,5` (`0x6dcdb8`): de 40 a 20.

**Qué es `bicho+0x58`:** la altura de su volumen, la `.H` de `.VOLCOLISION`. A la mitad:

- su punto de tiro baja a `z + 20`: su bala sale más baja y choca con lo que la de la pistola (`z + 40`) pasa por encima;
- los ojos de los soldados apuntan a `z + 20` ([vision.md](vision.md)): un muro bajo lo tapa;
- su cilindro para choques, polvo y explosiones mide 20 de alto.

**No hace falta estar agachado, y sacarla lo levanta.** `FUN_0055fde0`, con el último argumento a 1 (así lo llaman `DESENFUNDA…` y `DISPARA…` de todas las armas), si está agachado (`0x10000` en `bicho+0x228`) borra las banderas `0x30000` y devuelve a `bicho+0x58` su valor entero, `bicho+0x320`. Como va antes de la mitad, siempre es de 40 a 20. No hay secuencias de rifle agachado ni tumbado. (Agacharse, `FUN_0041fa20` → `FUN_0055f980`, deja la altura en 1/8: de 40 a 5, `0x6dc4b0`; levantarse, `FUN_0055f960`, la restaura.)

**No anda.** Con el rifle fuera cada toque es un tiro, y no hay «ir a». Sí se gira hacia donde se dispara.

**Guardarla** (`FUN_004261e0`, el método 13): restaura `bicho+0x58` desde `+0x100`, suelta la animación, dice `NM` si le quedan balas e `IM` si no, y pasa al estado 0. No vuelve a agacharse.

La guardan:

- tocar otra vez el verbo, o elegir otro (el método 10 siempre acepta);
- el botón derecho (`MSG_BOTON2VIRTUAL`, `FUN_005e0570` → `FUN_005dff80`);
- agacharse, que es otra acción;
- **quedarse sin balas** (§1.4);
- morir: `acMuerte` (`.CARISMA` 999) toma el sitio, sin voz de guardar.

**Una herida no la guarda**: solo se ve `HERIDO1`. `ClassAUDisparar` no atiende el impacto.

### 1.3 Apuntar: la lente

Mientras el rifle está fuera, cada movimiento del ratón pone el cursor `0x18` si se puede disparar ahí o `0x19` si no. Lo decide el método 14 (`FUN_004276f0`): **la misma prueba que el tiro** (alcance y línea), hecha contra el elemento o el punto bajo el ratón. No mira el enfriamiento.

Al poner uno de esos dos cursores (`FUN_00603ae0` → `FUN_005ec2a0`), `FUN_0059d560` enciende la lente (`0x781d9c`), apunta si se puede (`0x781da0`) y esconde el cursor normal. El visor la pinta sobre el mapa ya dibujado (`FUN_0059e0d0` → `FUN_0059f2d0`):

- **Dónde:** centrada en el ratón. El punto al que se apunta es el centro.
- **Tamaño:** un círculo de **radio 40** (`FUN_0059e9a0(40, 0,7)`, `0x6cf710`), en píxeles de pantalla del juego, que son los del mapa a su escala.
- **Aumento de ojo de pez.** El píxel a distancia `x` del centro, en una fila con media anchura `w = trunc(√(40² − y²))`, enseña el que está a

  `d(x) = trunc(0,7 · w · (2/π) · asin(x / w))`

  y en vertical, lo mismo por columnas. En la fila del centro:

  | `x` | 0 | 5 | 10 | 20 | 30 | 39 | 40 |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | `d` (sin truncar) | 0 | 2,23 | 4,50 | 9,33 | 15,12 | 24,01 | 28 |

  Es decir, **× 2,24 en el centro**, y en 40 píxeles de radio cabe un círculo de 28 del mapa. El arco seno y el seno de la rutina son inferidos (`FUN_00652490`, `FUN_00651d90`); la forma se ha comprobado con los números.
- Los decimales mayores que 0,25 se reparten en damero (± 1) y dentro se promedian 4 píxeles (`FUN_0059eeb0`). Es el suavizado de 1998: no hace falta copiarlo.
- **No se puede: la lente se pone roja oscura.** `FUN_0059f050` deja solo los 4 bits altos del rojo (máscara `0xf000` en RGB565). Es la única señal, y vale igual para «demasiado lejos» y para «algo en medio».
- **Encima, la retícula** `C_MIRILL.RLE` (95 × 95, punto caliente en el centro, 47, 47; `FUN_005978a0`): un aro negro grueso con una cruz fina, abierta en el centro. Está en `BMPS/SYSTEM/OPCIONES/MIRILLA.WAD`, no en `CURSORES.WAD`. Los dos cursores comparten la imagen `C_MIRA2.RLE` (23 × 23, punto caliente 11, 12), que con la lente no se ve.

El interfaz del francotirador enseña además las balas (elemento `0x16`, `0x5df264`, si `FUN_00425eb0(12)` ≠ 0). **Inf.:** la ventana de `BALA0000.RLE`. El port ya las cuenta en el botón del verbo.

### 1.4 El tiro (a pie)

Un toque (`FUN_00427800` → `FUN_00427200` a un elemento, tipo **3**; `FUN_004272f0` a un punto, tipo **4**) manda girar el cuerpo y la cabeza y pone `+0xec` = 4. Si está enfriando (estado 3), solo se gira: **ese tiro se pierde**. Si no, pasa al estado 2.

| Estado | Cada tick (`FUN_00427bd0`) | Pasa a |
| --- | --- | --- |
| — | `+0x104` > 0 (desenfundando): solo la baja. El toque dado entretanto queda pendiente | |
| 1, fuera | con 0 balas, se guarda (`IM`) | 0 |
| 2, apuntando | espera a estar a menos de 5° o a agotar 4 ticks; entonces, la prueba | 3 o 1 |
| 3, enfriando | cuenta `+0xfc` | 1 |

**La prueba** (`FUN_00426cf0`): arma habilitada, munición > 0, distancia ≤ 1000 + 0,1 y línea libre.

- **Falla:** olvida el objetivo, dice `IM` (3), vuelve al estado 1 y **no gasta bala**.
- **Pasa:** pide `DISPARARIFLE` y, **en el mismo tick**, sale el tiro (`FUN_004273e0`), `+0xfc` = 10, estado 3 y una bala menos. Acertar no dice ninguna voz. No hay fogonazo: solo lo piden los índices 1 y 3.

**El enfriamiento.** Con el tiro en el tick T, los ticks T+1 a T+10 siguen en el estado 3 y **T+11 lo devuelve al 1**: `0x427dc3` compara antes de restar. La última bala: al quedar en 0, el verbo deja de estar disponible (`FUN_0055ef40(12)`) y el rifle se guarda solo, con `IM`, en T+12.

**El registro del tiro** (`FUN_005d3070` a un elemento, `FUN_005d3280` a un punto; lo resuelve `FUN_005d18b0`):

| Campo | Valor |
| --- | --- |
| origen → final | punto de tiro del tirador → el del blanco (`z` + su altura) o el punto tocado |
| elemento | el blanco; ninguno si la línea se corta, si pasa de 1000 o **si se dispara a un punto** |
| tipo, potencia | 0, 100 |
| `+0x2c` | 0: el polvo no hiere |
| `+0x30` | 1: si falla, `PING` en el final |
| ruido | tipo 3, código `MIRI`, en el origen |
| sonido | `MIRI` a 0,75 |
| si falla | `DISPFALL`, `ANDAR` |

**Quién lo oye.** `MIRI` no está en la tabla de radios (`0x7712e0`) y `FUN_005d8ff0` lo descarta: **el disparo no lo oye nadie**. El fallo sí se oye, donde cae: el `PING` llega a menos de 125 ([ruidos-eventos.md](ruidos-eventos.md)). Y a quien cae lo ven los demás, como a cualquier cuerpo.

**Qué corta la línea** ([disparo.md §1.6](disparo.md#16-la-línea-del-disparo-obs)): el SEC, los obstáculos del CHOQ y **los elementos con `.OCLU 1`** (bandera `0x800` de `bicho+0x228`, `0x5ab2a3`), salvo el tirador, su vehículo y el blanco. `FUN_005d0340` devuelve el elemento encontrado y `FUN_005d04d0` da la línea por cortada. La prueba (`FUN_0061e820`) es contra su `.VOLCOLISION`: corta si, en el punto por el que la línea entra en su planta, la altura está entre `z` y `z + .H`.

- **En las misiones 1 y 2 lo tiene el camión** (`CAMION_V.MAC` y `CAMION.MAC`, `.H 41`): no se puede disparar a través de él, a nadie, con ninguna arma de esta clase. A él sí, porque entonces es el blanco. También lo tienen los demás vehículos de tierra, `CAJA`, `CANYON` y `VAGON`.
- **Los demás personajes no paran la bala ni la reciben**: pasa a través.

### 1.5 A quién se le puede dar

El blanco no lo busca la bala: es **el elemento que está bajo el centro de la lente en el momento del clic**. Un tiro a un punto no hiere a nadie, aunque pase por encima de alguien.

Lo elige `ClassEngineJuego` (método 9, `FUN_00598430`): recorre la lista `SELE` del mundo (`mundo+0x230`), se queda con los que tienen el píxel dentro de su caja de pantalla ([navegacion.md](navegacion.md#qué-hay-bajo-el-toque-observado)) **y pasan la máscara del cursor**, y de ellos toma el de mayor `y`. La máscara es de cada cursor (registro `+0xcc`, que `FUN_00603ae0` copia al motor, `+0x78`). La de todas las armas de mano, `0x18`, `0x19` y de `0x1c` a `0x1f`, es **1**. Con ella pasan:

- cualquier comando que no sea el que dispara (el método 2 de la clase da 2);
- cualquier otro con el bit 1 en `bicho+0x234`, que ponen sus acciones (tercera máscara del registro de acciones, `+0x14`; [objetos.md §1.4](objetos.md)).

| Bajo la mira | `+0x234` | ¿Es blanco? | Qué le hace un tiro de 100 |
| --- | --- | --- | --- |
| Soldado vivo | `acMuerte` `0x81`, `AcBap…` `0x183` | sí | muere: su energía es 100 |
| **Muriendo o muerto**, soldado o comando | — | **no**: es suelo | polvo y `PING` |
| Otro comando vivo | (tipo 2) | sí | 100 de daño y `SD`; con la energía entera sobrevive (130 a 200, [comandos.md](comandos.md#energía-observado)) y con 100 o menos, muere |
| Barril | `0xa5` | sí | estalla |
| Bomba | `0xa1` | sí | estalla en el tick siguiente |
| Camión | `acExplotaVeh` `0x81` | sí, hasta que revienta | uno de sus 30 tiros |
| Camión que arde o en sus restos | — | **no**: es suelo, o quien esté detrás | — |
| Nido con artillero | el artillero, `0x83` | sí, él | muere |
| Nido vacío o con un comando | `0x85` | sí, el nido | se lo pasa a quien va en él; vacío, nada |
| Balsa | `0x24` | **no**: es suelo | — |
| Señuelo, cepo | `0x20` | **no** | — |
| Lancha patrullera | 0 | **no** | — |
| Casa | 4 | **no** | — |

**Los muertos.** `acMuerte` los saca de `SELE` nada más empezar a morir (`0x512d5e`) y no los devuelve. El cuerpo pasa a otra lista (`motor+0x14c8`, `FUN_0059b210`), que solo miran las acciones de coger.

**Lo que revienta (obs.).**

- **El camión** sale de `SELE` en el primer tick de su destrucción (el paso 1 de `FUN_004ff6b0`, el siguiente al impacto con que cede): el método 2 de su receptor, `FUN_00506800` (`ReceptorImpactosVeh`), llama al de la base, `FUN_00501680`, que llama a `FUN_006197f0`. No espera a los restos, que salen 4 ticks después, y no vuelve.
- **El barril**, en el tick en que estalla (`FUN_004e42f0`).
- **La bomba**, al acabar su `EXPLOSION1` (`FUN_004e55b0`), no al estallar (`FUN_004e5480` no toca las listas). El port la quita al estallar: un tiro a la explosión va a lo que hay detrás.
- **El nido** no revienta: `NIDOMET` no lleva `acExplotaVeh`.

**Los que van dentro de algo.** Al subir a un vehículo o entrar en una casa, el bicho sale de `SELE` (`FUN_005375c0`), y sin estar en ella no hay forma de apuntarle. La excepción es `vehículo+0x10 & 0x10`, que es **el tipo `ARMA_ESTATICA`**: el nido. Al sentarse un alemán, `FUN_00514190` lo mete en `SELE` y saca al nido. Así:

- los de la balsa, el camión y las casas **no se pueden tocar**. Tampoco a través de la balsa: el rifle no la toma como blanco;
- al artillero del nido, sí.

Qué hace cada impacto está en [disparo.md](disparo.md), [muerte.md §1.2](muerte.md), [explosiones.md](explosiones.md) y [nido.md](nido.md).

### 1.6 La munición

- `.MUNMIRILLA` de `auDisparar`; **0 si falta** (tabla de armas, `+0x74`). `.MUNFUSIL`, que está al lado en muchos MIS, no lo lee nadie.
- Con 0 el verbo no está en la pila. Se guarda solo al gastar la última (§1.4).
- **Recargar:** `MSGA_RECARGA_ARMA` (`FUN_00427800`) suma las balas y vuelve a enseñar el verbo (`FUN_0055ef20(12)`), si tiene el arma. Lo manda la caja `CAJABALA` (`acRecarga .TOKENARMA MIRILLA`, [objetos.md §2.4](objetos.md#24-las-cajas-de-munición)). **Solo la hay en `MAPA0002`** (`.BALAS 3`): en la segunda misión, `MAPA0001`, no se puede recargar. `MSGA_RECOGE_ARMA` da el arma a quien no la tenía.

### 1.7 Desde un vehículo

A bordo la acción en marcha es `ClassAUUsarVehiculo` (vtable `0x6ddacc`), y el tiro es suyo, no de `ClassAUDisparar`.

- **Cuándo se enseña el verbo** (`FUN_00434c70`, el método 17): si el vehículo tiene `.FTCANSHOOT 1` (bandera 8) y al comando le quedan balas. **No mira la plaza**: también puede quien conduce.
- Lo tienen `ZODIAC`, `ZODIAC5`, `ZODIAC17` y `BARMAD`. El camión, no.
- **Tocar el verbo** (`FUN_004340c0`): dice `NM`, `+0x18c` = 12 y salen los cursores `0x18` y `0x19`, con su lente y su rojo (método 14, `FUN_004331c0`). Otra vez, o el botón derecho: `NM` y vuelve a los del vehículo.
- **Cada toque** en el mapa (`FUN_00433800`) hace la misma prueba:
  - pasa: sale `FUN_005d3070` o `FUN_005d3280` **en el acto**, y una bala menos;
  - no pasa: **nada**, ni `IM`.
- **No hay** desenfundar, giro, animación, espera, **enfriamiento** ni media altura: el tiro sale de la posición del vehículo, a `z + 40`. Dos toques seguidos son dos tiros.
- La línea no cuenta el vehículo del tirador.
- Mientras está activo, los toques no reman. La orden de remar que ya hubiera sigue su curso (**inf.**: nada la para en ese código).

### 1.8 Voces

| Cuándo | Voz |
| --- | --- |
| sacar el rifle; guardarlo con balas; ponerlo o quitarlo a bordo | `NM` |
| toque fuera de alcance o sin línea, a pie | `IM` |
| guardarse solo al acabar las balas | `IM` |
| acertar, fallar, o tocar enfriando | ninguna |

Las del francotirador son `SNNM01`–`03` y `SNIM01`–`04`.

### 1.9 Los emisores que citaba la tarea

| Dirección | Qué es |
| --- | --- |
| `0x5cf570` | **No dispara**: precarga los sonidos de las armas al empezar la misión |
| `0x5d3070`, `0x5d3280` | la mirilla, a un elemento y a un punto |
| `0x5d3470`, `0x5d3670` | el arpón (tipos 7 y 8); también suena `MIRI` |
| `0x5d3850`, `0x5d3a70` | la ballesta (tipos 5 y 6); también `MIRI` |

## 2. Los datos

Solo lo lleva el francotirador (`FRANCOT`), siempre con la pistola, `.CARISMA 200` y `.VOLCOLISION` de 40 de alto:

| MIS | Balas | MIS | Balas | MIS | Balas |
| --- | --- | --- | --- | --- | --- |
| **0001** | **5** | 0008 | 6 | 0016 | 4 |
| 0002 | 4 | 0009 | 5 | 0017 | 7 |
| 0004 | 3 | 0010 | 5 | 0019 | 8 |
| 0005 | 4 | 0013 | 7 | 0020 | 4 |
| 0007 | 5 | 0015 | 5 | 0026 | 6 |

La 0026 no está en la lista de `to-do.md`. La 0000 no tiene francotirador.

**Balsa y rifle juntos:** 0001 y 0002 (`ZODIAC`), 0005 (`ZODIAC5`), 0017 (`ZODIAC17` y `BARMAD`) y 0019 (`BARMAD`).

**Energía por encima de 100:** ningún soldado de la 1 ni de la 2. En la 0005 hay elementos de 3000 (el submarino).

**Las animaciones** están en `FRANCO.ANM` y, para el desierto (0004, 0008, 0009, 0015), en `FRANDES.ANM`, con la misma forma:

| Secuencia | Tipo | Fotogramas | Ticks | Sigue con |
| --- | --- | --- | --- | --- |
| `DESENFUNDARIFLE` | cadena | 3 | 6 | `APUNTARIFLE` |
| `APUNTARIFLE` | una vez | 1 | 2 | se queda |
| `DISPARARIFLE` | cadena | 1 (con punto caliente) | 2 | `APUNTARIFLE` |

Las tres, en 8 direcciones. **Ya están convertidas** en `assets/missions/0001/anims.json`. A bordo se usa `EMBARCADO` y no hay ninguna de disparar.

## 3. Para el port

### 3.1 El gesto y las reglas

El gesto es **nuestro**, decidido por el usuario el 2026-12-24. La lente es un objeto que está en la pantalla mientras el rifle está fuera, y no el cursor del dedo:

| Gesto | Qué hace | Regla del original que le toca |
| --- | --- | --- |
| tocar el verbo | saca el rifle y aparece la lente | se levanta, 6 ticks, `NM`. Es un verbo `held`, como la pistola |
| la lente, quieta o arrastrada | normal si se puede disparar a su centro, roja si no | mover el ratón. **No manda nada a la simulación**: ni se gira ni gasta |
| arrastrar **desde dentro** de la lente | la mueve; el mapa no se mueve | mover el ratón |
| arrastrar o pellizcar **desde fuera** | mueve el mapa o hace zoom, como siempre | — |
| **doble toque sobre la lente, si no está roja** | dispara a lo que hay en su centro | el clic: entonces se elige el blanco y se manda la orden |
| doble toque sobre la lente roja | no dispara ni gasta; dice `IM` | el clic donde no se puede. **Nuestro**: no se manda el tiro, así que tampoco sale si el blanco entra en línea mientras se gira |
| un toque suelto sobre la lente | nada | — |
| tocar otra vez el verbo | guarda el rifle y quita la lente | guardar |

- **El blanco cuenta en el segundo toque.** Se elige con el píxel del mapa que está en el **centro de la lente**, no con el que está bajo el dedo. Desde ahí la orden es al elemento, no al punto: si el soldado anda, el tiro lo sigue los 0–4 ticks que tarda en girarse.
- Se puede disparar mientras desenfunda: el tiro queda pendiente, como en el original. Enfriando, el tiro se pierde, también como en el original.
- La prueba de poder disparar se hace en cada fotograma, no solo al mover la lente: el blanco también se mueve.

Decidido por el PM, para lo que el gesto no dice:

1. La lente aparece en el centro de la pantalla y **se queda fija en la pantalla** al mover el mapa o hacer zoom: así no se pierde, y arrastrar el mapa también apunta lejos (el alcance, 1000, supera lo que se ve en un móvil).
2. Al cogerla conserva la distancia al dedo: no salta a ponerse debajo, y se puede agarrar por el borde para ver el centro. No sale de la pantalla: su centro llega hasta los bordes.
3. Un toque suelto **fuera** de la lente la lleva ahí, sin disparar. No es un punto al que ir ni enseña el ojo.
4. La lente está mientras haya seleccionado un comando con el rifle fuera. Un segundo dedo suelta la lente y es un pellizco.
5. Con ratón, igual: doble clic sobre la lente.

### 3.2 Ficheros

**Simulación** (hecho, VER-01.1, salvo lo de a bordo y el camión)

- [verbs.ts](../../src/sim/verbs.ts): `MIRILLA` es `held`; [verbAction.ts](../../src/sim/verbAction.ts): está en `MODELLED_VERBS`.
- [shot.ts](../../src/sim/shot.ts): `SCOPE_SHOT` (alcance 1000, tipo 0, potencia 100, `ping`, sin ruido, `SCOPE_SOUND` y `DISPFALL`).
- [guns.ts](../../src/sim/world/verbs/guns.ts): su fila de `GUNS`, con 10 de enfriamiento, sin fogonazo y con las secuencias de `SEQ` ([poses.ts](../../src/sim/world/poses.ts)). El tiro gasta con `spend`, y sin balas se guarda solo (`stepGun`).
- **El enfriamiento** se compara antes de restar, como en `0x427dc3`: las tres armas vuelven al estado 1 un tick después que antes.
- **La altura:** `Unit.fullHeight` es la suya (`bicho+0x320`) y `Unit.height`, la de ahora (`bicho+0x58`), que `setHeight` deduce del verbo: la mitad con el rifle fuera. Se llama al sacarlo, al guardarlo, al morir y al restaurar. Con ella salen el punto de tiro, lo que ven los soldados, los choques, el polvo y las explosiones.
- **Levantarse al sacar un arma:** `clearCrouch`, en `startGun`, para las tres.
- **Los blancos** de §1.5: [aimable.ts](../../src/sim/world/verbs/aimable.ts), `aimableUnit` y `aimableObject`, con las acciones que dan el bit (`AIMABLE_ACTIONS`, [objects.ts](../../src/sim/objects.ts)). Un tiro a la bomba la hace estallar.
- **A bordo** (VER-01.3), el verbo se enseña y termina en el acto (`mechanicOf`, [running.ts](../../src/sim/world/verbs/running.ts)). Falta la mecánica de §1.7: `NM`, fase `hold`, sin `weapon`, y `aim` que dispara en el acto. [boarding.ts](../../src/sim/world/vehicles/boarding.ts) ya da el verbo si `canShoot`. `weaponBlocked` y `weaponReady` exigen hoy `action.weapon`: han de valer también ahí.
- **El camión en la línea** (VER-16): `shotLine` no mira elementos. Hay que añadirle los que tienen `.OCLU 1` (§1.4), con su planta girada y su altura. Sirve para todas las armas y también para la vista ([sight.ts](../../src/sim/sight.ts)), que hoy lo da por innecesario.

**Motor** (hecho, VER-01.2)

- [unitPick.ts](../../src/engine/game/unitPick.ts): `shotTarget` da el blanco de un píxel, el de más delante de los que lo son; `shotOrders` lo usa para el tiro de cada uno. Vale para todas las armas. Con él, `World.weaponBlocked(id, target)` dice si se puede disparar ahí.
- [scope.ts](../../src/engine/game/scope.ts), puro: la fórmula de la lente (`lensOffset`) y `Scope`, el objeto que está en la pantalla: dónde está, si está roja, qué toca el dedo, el arrastre y los toques (`moved`, `none`, `fire`, `refused`).
- [cameraInput.ts](../../src/engine/map/cameraInput.ts), `grab`: un dedo que baja sobre la lente la coge y ya no mueve el mapa; el segundo dedo la suelta y es un pellizco. Los primeros 12 px (5 con ratón) no la mueven, para que el doble toque no la saque de su sitio; si el dedo se queda quieto lo que dura un toque largo, la mueve desde el primer píxel, para afinar. La pausa quita la entrada, y con ella el arrastre.
- [gameSession.ts](../../src/engine/game/gameSession.ts): en cada fotograma, `updateScope` prueba el tiro al píxel de su centro y decide el color; `tapScope` reparte los toques.
- [scopeLayer.ts](../../src/engine/game/scopeLayer.ts), en `hud` (coordenadas de pantalla). El cuadrado del mapa que cabe en la lente (59 × 59) se vuelve a pintar en cada fotograma, a 1:1, en una `RenderTexture`, y una malla de un cuadrado lo curva con su *shader*. Se descartó un filtro sobre lo ya pintado: obliga a Pixi a pintar todo en un búfer aparte, y con el zoom fraccionario no habría un texel por píxel del mapa. Así:
  - enseña el mundo con todo lo que se mueve (personajes, agua, conos, marcas) y nada de la interfaz;
  - cada píxel del mapa sale entero y nítido a cualquier zoom, sin copiar el suavizado del original;
  - si se pierde el contexto WebGL no hay que hacer nada: el fotograma siguiente la pinta;
  - guardada no cuesta nada; fuera, de 2 a 3 ms más por fotograma: vuelve a pintar el mapa entero, así que dobla las llamadas de dibujo (de unas 100 a unas 200, casi todas de los personajes, cada uno con su máscara). Medido en la misión 2 con el build de producción (`vite preview`), en Chrome sin interfaz, con la simulación en pausa y sin límite de fotogramas, en un PC con Intel UHD (mediana de 5 tandas de 2 s): a 800 × 360 (dpr 3), de 9,1 a 11,1 ms; a 1280 × 800 (dpr 1), de 5,0 a 7,9. Con el límite puesto, los dos tamaños siguen a 60 fps. Con la CPU frenada ×4 la diferencia se pierde en el ruido (de 21,6 a 21,3 ms y de 12,4 a 13,0): ese freno no toca la GPU, así que no vale por un móvil. **En un móvil físico está sin medir**;
  - no se saltan los personajes que quedan fuera del cuadrado: cambiar su visibilidad hace que Pixi rehaga la lista de dibujo dos veces por fotograma.
- El rojo se queda con los cuatro bits altos del rojo, como el original: sobre la nieve sale vivo, y sobre lo demás, oscuro.
- [tapMarks.ts](../../src/engine/game/tapMarks.ts): la mirilla no está en `GUN_CURSORS`: no deja marca, porque la lente ya lo dice.

**Nuestro**, para lo que §3.1 no dice:

- **La voz de la lente roja.** El doble toque rechazado dice `IM` sin mandar nada a la simulación. No la dice enfriando, porque ahí el original pierde el clic en silencio (§1.4), ni a bordo (§1.7).
- **Al matar a un blanco lejano la lente suele ponerse roja**: el muerto deja de ser blanco (§1.5) y lo que queda en su centro es el suelo de detrás.
- **Con varios seleccionados**, la lente y sus tiros son solo del francotirador, y mientras está, los demás no reciben toques en el mapa.
- **Al armar otro verbo** (la mano), la lente se quita y el toque es de ese verbo; al desarmarlo vuelve. Cada vez que aparece, sale en el centro de la pantalla.
- Un toque largo fuera de la lente sigue añadiendo a la selección al comando que toque.

**Tamaño de la lente.** 40 píxeles del mapa son unos 53 px CSS de radio en un móvil (4/3 por píxel): es algo más ancha que un dedo. Si el zoom la deja más pequeña, la zona que se coge no baja de ese tamaño.

### 3.3 Datos que faltan

- **El sonido** (hecho): `MIRI` está en `EFFECTS` ([effects.ts](../../src/audio/effects.ts)), con `assets/audio/effects/FRANCO.wav`.
- **La retícula** (hecho): `C_MIRILL.RLE`, de `MIRILLA.WAD`, en `assets/ui/cursors/` y en `reticle` de `ui.json` (`pnpm convert:ui`). `C_MIRA2.RLE` no hace falta.
- Las animaciones, el icono, las voces y las balas ya están. La caja de balas es de MEC-01; `refill` ya existe.

### 3.4 Guardado

No hay ningún campo guardado nuevo: `VerbAction.weapon` guarda desenfundar, enfriar y el tiro pendiente, y las balas están en `Kit.ammo`. A bordo bastan el verbo y la fase `hold`. `Unit.height` es `REBUILT` ([guardado.md](guardado.md)): se deduce al restaurar, así que `SAVE_VERSION` no sube. La lente y el dedo son del motor y no se guardan.

### 3.5 Tests

Con `MAPA0001`, `FRANCOT` (5 balas) o un mundo de prueba; T es el tick del tiro. La 1 a la 8 y la 12, en [worldScope.spec.ts](../../src/sim/__tests__/worldScope.spec.ts); la 10, en [missionWorld.spec.ts](../../src/engine/game/__tests__/missionWorld.spec.ts) y [unitPick.spec.ts](../../src/engine/game/__tests__/unitPick.spec.ts); la 13, en [cameraInput.spec.ts](../../src/engine/map/__tests__/cameraInput.spec.ts) y [scope.spec.ts](../../src/engine/game/__tests__/scope.spec.ts), y la 14, en este último.

1. **El de la tarea:** soldado a 450 con línea libre. Un tiro: muere, quedan 4 balas y ningún soldado que no lo vea reacciona. No hay ruido `MIRI` ni `PING`.
2. **Alcance:** a 1000 dispara; a 1000,2, `IM`, sin gastar.
3. **Un punto:** toque en el suelo junto a un soldado: vive, una bala menos, polvo y `PING`. Un soldado a 100 del impacto lo oye; otro a 130, no.
4. **Enfriar:** un toque en T+5 solo gira y no gasta. El siguiente disparo es posible desde el estado 1, en T+11.
5. **Última bala:** con 1 bala, tras el tiro el verbo desaparece y en T+12 está guardado, con `IM`.
6. **Altura:** de pie a z = 0, un desnivel de 30 junto al tirador deja pasar la pistola (sale de 40) y corta la mirilla (sale de 20), hacia un blanco lejano. Al guardarla vuelve a 40.
7. **Agachado:** sacar el rifle lo levanta; guardarlo lo deja de pie.
8. **En medio:** un segundo soldado en la línea no la corta ni recibe daño.
9. **El camión en medio:** un soldado al otro lado del camión, en llano, no se puede alcanzar (`IM`, sin gastar); el camión, sí.
10. **Blancos:** barril y bomba estallan; el camión cuenta 1 de 30; el artillero muere; sobre un cuerpo, un señuelo, la balsa o la lancha, el tiro va al suelo.
11. **Balsa:** dos toques en ticks seguidos, dos tiros y dos balas; fuera de alcance, ni voz ni bala; sin media altura; en el camión el verbo no sale.
12. **Guardar y cargar** en T+5: vuelve al estado 1 en el mismo tick que sin cargar.
13. **El gesto:** arrastrar la lente no mueve la cámara ni manda órdenes; arrastrar fuera mueve el mapa y no la lente; un toque suelto no gasta; un doble toque sobre la lente es un solo tiro, a su centro; un segundo dedo la suelta.
14. **La lente:** `d(10)` = 4,5, `d(20)` = 9,3 y `d(40)` = 28.

### 3.6 Cómo partirla

La parte de simulación es pequeña: casi todo es una fila más en tablas que existen. El peso está en la lente y el gesto. Propuesta:

- **VER-01a, el rifle en la simulación** (S–M): §1.2, §1.4 y §1.6, el sonido, la altura y la máscara de blancos. Se puede jugar con toques sueltos, como la pistola.
- **VER-01b, la lente y el gesto** (M): §1.3 y §3.1, con la retícula. Conviene probarla en un móvil.
- **VER-01c, desde la balsa** (S): §1.7. Depende de la a.

## 4. Abierto

- El gráfico exacto de la ventana de balas del interfaz (§1.3). El port no lo usa.
- El suavizado interior de la lente, píxel a píxel. No cambia ninguna regla.
- Con varios comandos seleccionados, a cuál excluye el selector de blancos: solo se ha leído que compara con un id (`motor+0x64`).
- Que la orden de remar siga mientras se dispara desde la balsa (§1.7) es inferido.
