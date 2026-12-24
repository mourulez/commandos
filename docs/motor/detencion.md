# La detención de un comando (`ClassAcDetenido`)

Cómo una patrulla detiene a un comando en vez de matarlo, cómo lo lleva y cómo se suelta. Lo que decide la patrulla (ver, rodear, tolerancia, modos de sus blancos) está en [patrullas-reaccion.md](patrullas-reaccion.md); aquí solo se cita. Es la entrega SOL-07.1; la cárcel, SOL-07.2 (§7).

**Observado** = lo hace el código (se cita la dirección). **Inferido** = se deduce y falta comprobarlo. Los apartados 1 a 7 son observados salvo donde dice **inf.** Las direcciones son las de la función real, no las de su *thunk*. Un tick son 50 ms; las distancias, en unidades del mapa y en planta.

**En una frase:** solo detiene el cabo de una patrulla con cárcel y sin `NONSTOP`; el comando detenido suelta lo que hacía y sigue al cabo solo, y **cualquier orden del jugador lo suelta en el acto**: el cabo grita y la patrulla pasa a disparar.

## 1. Quién detiene y quién dispara

### 1.1 Las patrullas

Detiene el cabo (`AcpSargento`) si la patrulla no es `NONSTOP` y su `.JAIL` es un elemento de la misión (`FUN_0054c430`). De 143 patrullas, 18. **En la 1, ninguna; en la 2, las cuatro.**

| 0001 | Soldados | Columnas | Arma del cabo / soldados | `JAIL` |
| --- | --- | --- | --- | --- |
| `PATR_NORTE` | 2 | 2 | metralleta / metralleta | `CARCEL_EXT` |
| `PATR_ESTE` | 3 | 1 | metralleta / metralleta | `CARCEL_EXT` |
| `PATR_CARCEL` (empieza en `CASA_CARCEL`, sale con `REXT`) | 4 | 2 | pistola / metralleta | `CARCEL_EXT` |
| `PATR_BUNKER` (empieza en `BUNKER`, sale con `RINT`) | 4 | 2 | pistola / metralleta | `CARCEL_INT` |

Todas con `TOLERANCIA` 100, `DISTANCIA` 200, `FORMX` 40 y `FORMY` 30 (los valores por defecto).

El camino hasta la detención, en el estado 9 ([§2.5](patrullas-reaccion.md#25-el-conflicto-con-soldados-estado-9-fun_0054d900)):

1. Lo ven: modo 1 (vigilado), `ALTO`, `MSGA_ALTO` y `MSGA_HAS_SIDO_DESCUBIERTO` al comando. Los soldados lo rodean y le apuntan; el cabo va a por él con el arma guardada, a 3 por tick.
2. **A menos de 30** (distancia² < 900), el cabo se para. Si el contador del estado (`+0x18`, 0 al entrar en 9, +1 al principio de cada tick) es **múltiplo de 10**, manda `MSGA_DETENIDO_SETMODE {2, cabo}`. Lo repite cada 10 ticks mientras quede un vigilado a la vista (`+0xb0`).
3. En el **repaso del tick siguiente**, si alguien lo ve, `FUN_00550290` se da cuenta (§4.1): `DETE`, blanco en modo 0 y orden de seguirle.

Que ande o esté quieto da igual para detenerlo: lo que lo evita es la tolerancia. A la vista y quieto no gasta nada; andando, 1 por tick; sin que nadie lo vea, 5. Al llegar a 100, `ATAK`. Tampoco se detiene, se dispara, si:

- **el comando ya es hostil** (modo 3 o 4) para otro: `ATAK` y modo 3 en el repaso (§1.2);
- la patrulla no tiene soldados, o se da cualquiera de los otros motivos de [§2.3](patrullas-reaccion.md#23-cuándo-ataca).

Si el comando está en modo 5, el blanco se borra. Si ya es preso de otro cabo, también (`FUN_00550290` devuelve 0), y uno nuevo en modo 2 o 5 no entra en la lista (`FUN_0054f140`, `FUN_00546040`).

### 1.2 Los soldados sueltos y los demás: nunca detienen, pero lo hacen hostil

**`BAP1`, `BAP2`, `BANPE1` y `BANPE2` no detienen a nadie, en ninguna misión.** Lo que hacen (`FUN_004dc210`, cada tick, tras la máquina):

```
si tenía a uno marcado (+0x1dc) y ya no tiene objetivo, o es otro:
    SETMODE {0, 0} al marcado; +0x1dc = 0                          (FUN_004dac20)
si tiene objetivo (+0x8c), su alerta >= NERV, no tiene a nadie marcado,
   +0xa0 == 0 y el modo del comando es 0:
    SETMODE {3, él} (Hostil); +0x1dc = el comando
```

También suelta al marcado al pasar a los estados `0x11` y `0x13` (muerto) (`FUN_004dcdc0`). Con NERV 1, basta con que lo vean moverse.

Consecuencia que se nota en la 2: **si un soldado suelto está disparando al comando, la patrulla no lo detiene: lo ataca.** Y al revés, un soldado suelto **no hace caso a un detenido** (`FUN_004dad00` da 0 en los modos 1 y 2: ni objetivo ni alerta); con uno en modo 3, alerta = NERV·20 y lo ataca aunque esté quieto.

| Quién | Con un comando en modo 2 | Con uno en modo 3 |
| --- | --- | --- |
| Soldado suelto (`FUN_004dad00`) | nada (tampoco en 1) | alerta NERV·20 |
| Artillero del nido (`FUN_005101e0`) y sus iguales (`0x4e6ad0`, `0x4ec590`) | nada (tampoco en 1) | alertado, y le dispara aunque esté quieto (`+0xd0` del artillero, `0x510227`) |
| Lancha (`FUN_004f7f80`) y `FUN_004fa950` | no lo toma de blanco | como en 0 |
| Perro (`ClassAcPerro`, `0x5191d0`, `FUN_00519ce0`) | nada | alerta 600. Con alerta > 199 lo pone él en modo 3 (`FUN_00519a70`) |
| Rastro lógico (`AcDejarRastro`, `FUN_004fbc80`) | no deja pisadas (tampoco en 1) | las deja |

**La vista no cambia:** al detenido se le ve igual y el cono se pone de alerta; quien lo descarta es el cerebro.

## 2. `ClassAcDetenido`

Vtable `0x6ecd74`, constructor `FUN_004fc460`, creada en `0x5c3424`; tick `FUN_004fc050`, mensajes `FUN_004fcd20`. Los datos: `AcDetenido [ .CARISMA 100 ]` en todos los comandos de la 1 y de la 2; su lector (`0x4fbdd0`) no lee ninguna otra clave.

Lleva **sus propios** `AcpAndar` (`+0x40`) y `AcBuscador` (`+0x108`), los mismos que un soldado de patrulla. Sus carismas salen del suyo, c: la acción c + 10 (110), `AcpAndar` c + 5 (105), `AcBuscador` c (100). Los verbos y el andar del jugador (200) les ganan el motor.

### 2.1 El modo

Está en el bicho: `bicho+0x180` apunta a `{modo, dueño}`, y lo tienen todos los bichos (`FUN_0055ca10`, a `{0, 0}`). Nombres de `FUN_004fc1a0`:

| N.º | Nombre | Quién lo pone |
| --- | --- | --- |
| 0 | Normal | al soltarlo |
| 1 | Vigilado | **nadie** en lo leído (no es el modo 1 de la patrulla) |
| 2 | Detenido | el cabo; `AcUsaHabitaculo` al entrar en una alambrada o empezar en una cárcel (§7) |
| 3 | Hostil | soldado suelto, perro, y la patrulla que lo ataca |
| 4 | Pasivo | nadie en lo leído |
| 5 | No Hostil | nadie en lo leído |

**`MSGA_DETENIDO_SETMODE {modo, dueño}`** (`FUN_004fc850`):

```
antes = modo; quién = dueño
escribe los dos
si modo == 2:
    activa (+0x24 = 2); ANDAR_UNPAUSE
    si submodo != 0: ANDAR_STOP; submodo = 0
si no:
    si antes == 2: MSGA_REPORT_ENDDETENIDO(comando) a quién   (el cabo anterior)
                   ANDAR_PAUSE; BUSCADOR_STOP; MSGO_MOTOR_PARAR
    inactiva (+0x24 = 1)
```

### 2.2 El submodo (`+0x28`, `FUN_004fc5b0`)

| | Qué hace | Se entra con |
| --- | --- | --- |
| 0 | quieto | detenerlo |
| 1 | sigue al cabo (`ANDAR_FOLLOW` con el registro de `+0x2c`) | `MSGA_ORDEN_MUEVETE` |
| 2 | va a la cárcel | `MSGA_ORDEN_ENTRA_EN_CARCEL` (§7) |
| 3 | ha llegado (`ANDAR_PAUSE`) | `ANDAR_IRA_ALCANZADO` en 2 |

### 2.3 Los mensajes

| Mensaje | Qué hace |
| --- | --- |
| `MSGA_DETENIDO_SETMODE` | §2.1 |
| `MSGA_DETENIDO_GETINFO` / `MSGA_PREGUNTA_DETENIDO` | copia `{modo, dueño}` / contesta el dueño, o 0 si no está detenido |
| `MSGA_ORDEN_MUEVETE` (detenido) | `FUN_004fcb40`: guarda referencia, derecha y detrás, copia el rumbo de la referencia y pasa a submodo 1; si ya seguía, solo cambia el registro, y nada se nota: `AcpAndar` anda con su propia copia (`FUN_0053fa50`). **No usa la velocidad de la orden** |
| `MSGA_ANDAR_BADFOLLOW` | no hay camino ni al sitio ni al cabo: se suelta él mismo, `SETMODE {0, 0}` (`FUN_004fc090`) |
| `MSGA_ORDEN_ENTRA_EN_CARCEL`, `MSGA_ENTRADA_HABITACULO` | §7 |
| `MSGA_ARGG` | muerto: `+0x24` = 0. El modo se queda como estaba |

## 3. Qué le pasa al comando al detenerlo

`ClassBichoAliado`, método 0 `FUN_00560bf0`. Las banderas están en `bicho+0x338`: **2 detenido, `0x100` recién detenido**, 1 muerto, 4 en una casa. La acción (verbo) en marcha, en `bicho+0x33c`.

```
al recibir SETMODE {2, cabo}, sin las banderas 2 ni 4:
    si no hay acción en marcha, o acepta que la interrumpan (su método 10):
        la cancela (su método 13)
        si está agachado (bicho+0x228 & 0x10000): se levanta de golpe, animación ANDAR
        banderas |= 0x102
    si no: SETMODE {0, 0} a sus acciones, y sin banderas
en todos los casos, después: el SETMODE {2, cabo} llega a sus acciones (§2.1)
```

Con la bandera 2 puesta no vuelve a cancelar nada. **Volver al modo 0 no la quita**: solo la quitan una orden del jugador o entrar en una casa (`FUN_0055ef60`).

### 3.1 Lo que estuviera haciendo

| Acción | ¿Se deja interrumpir? | Al cancelarla | Dirección |
| --- | --- | --- | --- |
| Andar, seguir, correr | sí | se para | `0x41dd10` |
| Pistola y metralleta | sí | **las guarda** (`MSGA_ARMA_ENFUNDADA`); `NM`, o `IM` sin munición | `FUN_004261e0` |
| Cuchillo | sí | lo guarda; `NM` | `FUN_0041f080` |
| Barril a cuestas | sí | lo suelta en el primer hueco a 21 de él; si no cabe en ninguno, `IM` y **lo sigue llevando** | `FUN_00423ed0` |
| Cuerpo a cuestas (`AUGarfio`) | sí | lo suelta en el primer hueco de 8, cada 45° (`FUN_0042a490`); si no cabe, lo sigue llevando; en los dos casos `NM` | `FUN_0042a950` |
| Mano (coger, usar), subir a un vehículo | sí | se queda a medias, sin voz | `FUN_004244c0`, `FUN_00432050`, `FUN_00433170` |
| Escalar | sí, salvo en la fase 4 | se queda donde está | `FUN_004285a0` |
| Bucear | solo si puede salir a flote allí (`FUN_004221a0`) | emerge; `NM` | `FUN_00422d50` |
| Camuflado | sí | se desentierra; `NM` | `FUN_00423010` |
| Señuelo, cepo | sí (el cepo no en su estado 5) | fuera la animación | `0x430a90`, `FUN_0042ff80` |
| Agacharse, disfraz, balsa (plegar o desplegar), bomba | **no** | la acaba | métodos 10 `0x41fa00`, `0x42d860`, `0x42e660` |

**No pierde nada**: ni objetos, ni munición, ni armas. Nadie le quita la mochila al detenerlo.

Si la acción no se deja interrumpir, queda detenido (modo 2) **sin la bandera 2**, y entonces los toques del jugador no lo sueltan (§5): sigue al cabo en cuanto acaba lo suyo. Es una rareza del original que casi no se ve, porque el cabo repite el `SETMODE` a los 10 ticks si el blanco aún no es preso (**inf.**: normalmente lo es ya, en el repaso siguiente).

**En un vehículo o en una casa no se llega a esto:** quien va dentro no es un vigilado (modos 4 y 5 de la patrulla, [SOL-04.7](patrullas-reaccion.md#43-lo-nuestro-y-lo-que-no-está)). Escalando, buceando o camuflado solo si lo ven y el cabo llega a 30.

### 3.2 Mientras lo está

- **Otro motor**: `FUN_0055f440` usa `MotorPablo` (`+0x368`) con la bandera 2 y `MotorAliado` (`+0x364`) sin ella. Al cambiar, `MSGO_MOTOR_BORRAFISICA`.
- Las animaciones de espera (`FUN_005608c0`) no salen.
- No deja rastro lógico, sí marcas visibles en la nieve.
- `MSGA_HAS_SIDO_DESCUBIERTO` ya le impide camuflarse.

### 3.3 `MSGA_ALTO` no para a nadie, salvo con una opción

El «¡alto!» de una patrulla o de un soldado manda `MSGA_ALTO` al comando (`0x5619bd`):

- **aviso en su retrato** (`FUN_005e5fc0(nombre, 1, 15)`, `WARNINGS`, encendido por defecto): efecto 1 durante 15; al herirlo es el mismo con el 2 (`FUN_00513210`). Qué se pinta exactamente no se ha mirado;
- si la opción **`PARSEHALT`** está encendida, `MSGA_ALIADO_PARA_EL_MOTOR` a la acción en marcha: se para (`FUN_0041e4e0`, bit `0x20`). Es una preferencia del jugador, `ClassLineaOnOffParseHalt` en el menú de opciones, y **está apagada por defecto** (`0x5bfe20`: 0, 1, 1). Así que, tal como viene el juego, **el comando no se para al oír «¡alto!»**.

## 4. Seguir al cabo

### 4.1 La orden

La da `FUN_00550290` al ver que el comando ya es suyo (modo 2, dueño él, blanco en modo ≠ 0), o `FUN_0054c720`. **Se manda una sola vez.**

- `DETE`; la tolerancia gastada sube a 95 como poco (`TOLERANCIA − 5`); blanco en modo 0.
- Referencia: el cabo. **Detrás: `FORMY` (30).** Derecha, con n blancos en la lista (presos o no) e i su puesto en ella:

```
n = 1:  0
n > 1:  trunc(2 * FORMX * i / (n - 1) - FORMX) >> 1
```

  Con dos, −20 y +20; con tres, −20, 0 y +20. No se recalcula: el que fue detenido solo sigue en el 0 cuando llega el segundo.

**Los soldados dejan sitio:** mientras hay blancos, la primera fila va a `FORMY + trunc(1,5·FORMY)` = **75** detrás del cabo en lugar de 30 (`FUN_0054c570`).

### 4.2 Cómo anda

El `AcpAndar` de los soldados ([patrullas.md](patrullas.md#patrullas-de-grupo-patrullas-observado)), con `s` = 2,5 fijo. Con d la distancia a su sitio:

```
v = 2,5;  si d > 2: v += (d - 2) / 5
si v < d:  va a su sitio a min(v, 5); CORRE si v > 2,8 y d >= 10, si no ANDAR
si no:     a los 5 ticks así, se para y gira hacia el rumbo copiado, 5° por tick como mucho
```

La copia del rumbo del cabo gira 2° por tick. El camino (`FUN_0053fa50`): recto si la línea está libre; si no, con el buscador a su sitio; si no, al cabo; si tampoco, `BADFOLLOW` y se suelta (§2.3).

### 4.3 Lo que hace la patrulla

Con todos los blancos presos, el siguiente estado (`FUN_0054b6e0`) es **`0xa`, llevarlos a la cárcel**; con alguno sin detener, vuelve a 9 y los presos se quedan siguiendo al cabo. No retoma la ruta mientras tenga un preso.

En `0xa` (`FUN_0054d890`, `FUN_0054cd70`) el cabo anda a 2,5 hacia la `XYZENTRADA` de la cárcel, con los soldados en formación. **Espera a los presos:**

- si alguno lleva más de 20 ticks sin que nadie lo vea (`+0xac`): se para cada tick;
- si no, en los 30 primeros ticks de cada 120: se para si el **primero** de la lista está a más de `FORMX + FORMY` = 70 (`FUN_00549380`; solo mira al primero aunque haya varios: error del original).

Un preso sin ver no gasta tolerancia.

## 5. Lo que puede hacer el jugador

**Suelta al detenido casi cualquier orden sobre el mapa**: un toque en el suelo, en un personaje o en un objeto, con un arma fuera o con un verbo ya armado. `FUN_005e0570` lo decide así: un toque sobre un elemento lo suelta siempre; uno en el suelo, si el verbo en marcha acepta puntos (`+0x4c` de su registro, [verbos.md §1.2](verbos.md#12-la-tabla-de-verbos-del-ejecutable-obs)). Hay dos caminos:

- la interfaz, antes de pasar el toque al verbo en marcha (`FUN_005dcdc0`, llamada por `FUN_005e0570`): con la bandera 2, la quita y manda `SETMODE {0, 0}`;
- `MSGA_ACTUASOBREELEMENTO` / `PUNTO` (y sus `DBLCLK`) en `FUN_00560bf0`: lo mismo.

Después **la orden sigue su curso** en ese mismo tick: si era andar, sale andando; si era disparar, dispara.

**No lo suelta:**

- seleccionarlo, ni armar un verbo que pide objetivo (lo suelta el toque que viene después);
- un toque en el suelo con un verbo en marcha que no acepta puntos (plegar la balsa, poner una bomba o el cepo, el señuelo, camuflarse, la postura), ni el toque en un muro con el que empieza a escalar (`FUN_005dffe0`);
- **un verbo inmediato** (los de `+0x74` ≠ 0: señuelo, bomba, cepo…): su botón lo lanza con `FUN_005de2b0`, que no pasa por ahí. **Inf.:** un detenido puede dejar la bomba en medio de la patrulla y seguir preso;
- **una orden con varios seleccionados**: `ClassSubInterfaceMultiple` saca de la selección a los detenidos (`FUN_005e19e0`, bit 8), así que la orden no les llega.

**La interfaz:**

- al detenerlo, un aviso de un solo uso (`0x100`, `FUN_005e14b0` → `FUN_005dff80`): suelta el verbo que se estuviera pidiendo o cancela el que esté en marcha, si se deja;
- su pila es la de siempre, pero **sin agacharse ni levantarse** (`FUN_005def30`);
- el cursor no tiene caso propio para un detenido (`FUN_005e0f10`), y no se ha encontrado un retrato distinto.

Si el jugador no hace nada, lo encierran (§7).

## 6. Cómo acaba

### 6.1 El comando se suelta

El `SETMODE {0, 0}` avisa al cabo en el acto con `REPORT_ENDDETENIDO` (`FUN_0054ffa0`):

- **visto hace menos de 5 ticks**: `ATAK` y blanco en modo 3. En el siguiente tick del cabo: el repaso lo pone Hostil (`SETMODE {3, cabo}`), estado 9, los soldados reciben la orden con «disparar ya» y **disparan todos, también el cabo** (`FUN_0054ba70`), con lo que tarden en sacar el arma. El modo 3 no vuelve atrás: esa patrulla ya no lo detiene mientras lo tenga en la lista;
- **si no**: lo borra. Si luego lo ven, es uno nuevo, desde `ALTO`.

### 6.2 Le pasa algo a la patrulla

| Qué | Qué pasa con el preso | Dirección |
| --- | --- | --- |
| **Hieren o matan a un soldado** | **`KILL_HOSTAGES`: a todos los blancos, presos incluidos, `ATAK`, `SETMODE {0, 0}` y modo 3.** Atacar a la patrulla desde fuera hace que disparen al preso | `FUN_005511a0`, `FUN_0054e4d0` |
| Hieren al cabo | nada | |
| Muere el cabo, con sucesor | el preso pasa a ser del nuevo (`SETMODE {2, nuevo}`). **Pero eso lo deja parado** (submodo 0) y nadie le repite la orden de seguir: se queda detenido donde esté | `FUN_005472f0`, `FUN_004fc850` |
| Muere el cabo, sin sucesor | borra los blancos: `SETMODE {0, 0}`, libre | `FUN_0054c130` |
| No queda ningún soldado | estado `0x11`: el cabo solo lo ataca | [§3.4](patrullas-reaccion.md#34-el-último) |
| No hay cárcel, o está destruida (`+0x228 & 0x1000`) | `KILL_HOSTAGES` | `FUN_0054b6e0` |
| El cabo no encuentra camino en `0xa` más de 5 veces | `KILL_HOSTAGES` | `FUN_0054e650` |
| Ven a otro comando | vuelven a 9 a por él; el preso sigue al cabo | `FUN_00550eb0` |

`KILL_HOSTAGES` y `FUN_005499d0` (borrar un blanco) solo tocan el modo si el dueño es ese cabo. Al soltarlo así la bandera 2 se queda puesta: en la interfaz sigue como detenido (sin postura, fuera de los grupos) hasta el siguiente toque, que no tiene ya a quién avisar.

**Inf.** (el cabo muere con sucesor): el nuevo sigue hacia la cárcel; el preso no se mueve, y al llevar más de 20 ticks sin verlo la patrulla se queda esperando hasta que el jugador lo suelta.

### 6.3 Qué cuenta como capturado

Para la misión (`FUN_005f4f40`), un comando no cuenta como vivo si está muerto **o si está en modo 2 y dentro de algo** (`bicho+0x138` ≠ 0). O sea, **solo el encerrado**: el que va detrás del cabo cuenta como vivo. Con todos muertos o encerrados, la derrota 4; con alguno, la misión ya no se gana mientras siga encerrado ([mision.md](mision.md)). En SOL-07.1, por tanto, los finales no cambian.

### 6.4 Voces y animaciones

Las dice siempre el cabo, a volumen 0,75, ruido de tipo 2 (atención) y radio 80. El comando solo dice la de cancelar su acción (§3.1).

| Código | Fichero | Cuándo |
| --- | --- | --- |
| `ALTO` | `ALTO.WAV` | al verlo |
| `DETE` | **`DETENIDO.WAV`** (0,71 s, mono, 11 025 Hz) | un tick después de detenerlo, una vez por preso |
| `ATAK` | `ALTO.WAV` | al soltarse o pasar a atacar |

No hay animación propia: el detenido usa `ANDAR`, `CORRE` y su reposo.

## 7. Dónde acaba esta entrega: la cárcel (SOL-07.2)

SOL-07.1 llega hasta el estado `0xa` incluido (la marcha hacia la cárcel). Lo que sigue, para no perderlo:

- **Llegar**: a menos de 50 de la `XYZENTRADA` → estado `0xb`: el cabo se para y manda a cada blanco `ORDEN_ENTRA_EN_CARCEL(casa)`. El `RELEASE_HOSTAGES` que lleva a `0xa` (`FUN_0054a790`) significa *entregarlos*, no soltarlos.
- **Entrar**: el preso pregunta `MSGA_PUEDO_SUBIR(casa)`, que contesta la entrada, y va allí. Sin punto, se suelta (`FUN_004fc090`). Al tocar la casa, `MSGA_CASA_GET_IN` y 5 ticks (`AcUsaHabitaculo`, `FUN_0053a4c0`), como en [casas.md](casas.md).
- **Encerrado**: `MSGA_ENTRADA_HABITACULO` en modo 2 → `REPORT_PRESO` al cabo, que borra el blanco **sin soltarlo** (`FUN_0054ac30`), y `AUTOREPORT_PRESO` a sí mismo. Sin blancos, la patrulla vuelve a la ruta (`FUN_0054a2c0`).
- **La cárcel** es la casa de tipo `0x80`; solo se puede usar con un preso dentro. **Liberar**: `MSG_ACTUASOBRE` sobre ella pone a todos los presos en `{0, 0}` y los saca con `MSGA_PUEDO_BAJAR` (`FUN_004ef4e0`).
- La alambrada (`ClassAcCarcelAbierta`, tipo `0x40`) es otra: entrar pone modo 2 con dueño uno mismo (`FUN_00537430`), y sale con `MSGA_PUEDO_SALIR` o el evento `JAIL` (`FUN_00538790`). No está en la 1 ni en la 2.
- El piloto de la 0004 (`PILO`) empieza en modo 2 por código (`FUN_0046dec0`).

En la 2, `CARCEL_EXT` (entrada en (1591, 897)) se puede volar: es de la casa `CARCEL01`. `CARCEL_INT` está en (818, 594), con la entrada en (826, 606).

## 8. Ejemplos de la 2, para tests

**A. Detención de un comando quieto por `PATR_NORTE`.** El cabo va por su primer tramo, de (349, 72) a (575, 40), y está en (420, 62); el comando, de pie y quieto en (540, 45), a 121,2. T es el tick en que el cabo entra en 9 (contador 0) y da su primer paso, con línea libre:

| Tick | Qué |
| --- | --- |
| T | `ALTO`; el cabo sale a 3 por tick |
| T+31 | a 121,2 − 31·3 = 28,2: se para |
| T+40 | contador 40: `SETMODE {2, cabo}` |
| T+41 | `DETE`, orden de seguir, estado `0xa` |

La tolerancia gastada es 0 en T+40 y 95 en T+41. El arranque y el giro pueden retrasar el T+31 unos ticks (**inf.**), pero no la detención, mientras llegue antes de T+40; si no, es en T+50. Con el comando a menos de 30 desde el principio, el `SETMODE` es en el mismo T.

**B. El que anda.** Se mueve sin parar a la vista: en el tick 100 desde `ALTO`, `ATAK`. Un cabo a 3 por tick no alcanza a uno que corre, así que huir corriendo acaba en tiros.

**C. Los sitios.** Cabo en (500, 50) mirando a 0°, `PATR_NORTE`, un preso: el preso a (470, 50); los soldados, con dos columnas, a x = 425 e y = 30 y 70. Dos detenidos a la vez en el mismo repaso: y = 30 y 70 (−20 y +20), x = 470. `PATR_ESTE`, una columna: soldados a 75, 105 y 135 detrás.

**D. La velocidad del preso.** A 20 de su sitio: 2,5 + 18/5 = 6,1 → 5, `CORRE`. A 8: 3,7, `ANDAR`. A 3: 2,7. A 2,6: 2,62 > 2,6, no va.

**E. Se suelta.** Detenido por `PATR_NORTE` y a la vista, toque en el suelo en T: en T, modo 0, `ATAK` y sale andando; en el tick siguiente del cabo, modo 3, estado 9 y los tres sacan el arma. Con el preso sin ver desde hace 5 ticks o más: ni `ATAK` ni blanco.

**F. Atacan a la patrulla.** Un tiro hiere a `PATR_NORTE_0002` con un preso: ese tick, `ATAK` y el preso en modo 0; después lo atacan. Si el herido es el cabo, nada.

**G. Con un soldado suelto.** Un `BAP2` (NERV 1) y la patrulla ven a la vez a un comando que anda: el `BAP2` lo pone en modo 3 en su tick; en el repaso siguiente de la patrulla, `ATAK`. No hay detención.

**H. Duración.** De (575, 40) a (1591, 897) hay 1329 en línea recta: a 2,5 por tick, 512 ticks como poco (25,6 s) hasta los 50 del estado `0xb`.

## 9. En el port

**Hecho (SOL-07.1): el comando detenido, de §2 a §5, pero nadie detiene todavía.** Las patrullas que detienen siguen sin reaccionar a nada (`arrests` en [squadBrain.ts](../../src/sim/squadBrain.ts)): que el cabo detenga es de SOL-04.2, y la cárcel y quitar el corte, de SOL-07.2. En los tests detiene el propio test, con `World.setCustody`.

| Pieza | Dónde |
| --- | --- |
| Los modos y lo que recuerda el comando | [custody.ts](../../src/sim/custody.ts) |
| Detenerlo, seguir al cabo y soltarlo con una orden: `setCustody`, `followIn`, `stepCustody`, `freeByOrder` | [world/custody.ts](../../src/sim/world/custody.ts) |
| Cancelar lo que hacía (§3.1) y qué verbos aceptan un toque en el suelo (§5) | `interrupt` y `takesPoint` de [running.ts](../../src/sim/world/verbs/running.ts) |
| El repaso de los blancos, `DETE`, `KILL_HOSTAGES`, el fin de la detención y el sucesor | `validate`, `attackAll`, `custodyEnded` y `succeed` de [squadBrain.ts](../../src/sim/squadBrain.ts) |
| El sitio del preso y la primera fila a 75 | `prisonerPlace` y `formationPlace` de [squad.ts](../../src/sim/squad.ts) |
| Hostil, y no hacer caso al detenido | `markHostile` y `seeEnemy` de [brain.ts](../../src/sim/brain.ts); [gunner.ts](../../src/sim/gunner.ts) y [patrolBoat.ts](../../src/sim/patrolBoat.ts) |
| Sin rastro lógico | `leaveTrails` de [marks.ts](../../src/sim/world/marks.ts) |
| Pila sin postura | `askPosture` de running.ts |
| Fuera de los grupos, y soltar el verbo que se estuviera pidiendo | `withoutHeld` de [selection.ts](../../src/engine/game/selection.ts) y `noticeTheHeld` de `gameSession.ts` |

**Lo que ya cambia en las partidas:** un soldado suelto alertado hace hostil a su objetivo, y otro que lo vea se alerta en el acto aunque esté quieto (§1.2). Lo mismo el artillero del nido: en la 1 abre fuego contra un comando quieto en cuanto `PATR_NORTE` lo ataca. En las patrullas, la primera fila de la formación va a 75 mientras hay blancos.

**Se guarda** (`SAVE_VERSION` 10): en `Unit.custody`, `mode`, `owner`, `held` (la bandera 2), `step` (el submodo) y `walk` (su `AcpAndar`); en el cerebro del soldado suelto, `marked` (`+0x1dc`). La bandera `0x100` no: el motor compara quién estaba detenido en el tick anterior.

**Nuestro:**

- `AcpAndar` del detenido no manda nada al motor mientras lo tiene una acción de más prioridad (la que no se dejó interrumpir);
- si todos los seleccionados están detenidos, se queda seleccionado el último;
- con todos los blancos presos, el cabo pasa de 9 a formar en vez de a `0xa`, que es de SOL-07.2.

**Falta para detener** (SOL-04.2): la tolerancia gastada de cada blanco (el 95 de §4.1), el paso del cabo a menos de 30 y el `SETMODE` cada 10 ticks. Para la cárcel (SOL-07.2): `0xa`, `0xb`, los submodos 2 y 3 y el contador de crisis (`+0x74`). Sin ella la patrulla se quedaría parada en la puerta con el preso, así que el corte se quita al final.

## 10. Abierto

- En qué se nota `MotorPablo` frente a `MotorAliado` (choques, desniveles): sin comparar.
- Qué pinta el aviso del retrato (efectos 1 y 2, `FUN_00563310`).
- El orden exacto entre la interfaz, los cerebros y el cabo dentro de un tick: en los ejemplos, un tick arriba o abajo.
- Qué hace el detenido que cancela la escalada a media altura (`FUN_004285a0` solo pone los estados a 0).
- Quién pone los modos 1, 4 y 5: puede ser otro camino que no pase por `MSGA_DETENIDO_SETMODE`.

## 11. Direcciones

| Qué | Dirección |
| --- | --- |
| `AcDetenido`: tick / mensajes / modo / submodo / seguir / cárcel / soltarse | `FUN_004fc050` / `FUN_004fcd20` / `FUN_004fc850` / `FUN_004fc5b0` / `FUN_004fcb40` / `FUN_004fcc40` / `FUN_004fc090` |
| Comando: mensajes / motor / en casa | `FUN_00560bf0` / `FUN_0055f440` / `FUN_0055ef60` |
| Interfaz: soltarlo / recién detenido / pila / grupo | `FUN_005dcdc0` / `FUN_005dff80` / `FUN_005def30` / `FUN_005e19e0` |
| Cabo: detener / validar el blanco / fin de la detención / matar a los presos / sitio de los soldados | `FUN_0054d900` / `FUN_00550290` / `FUN_0054ffa0` / `FUN_0054e4d0` / `FUN_0054c570` |
| Cabo: a la cárcel / marcha / espera / entrega / preso encerrado / sucesor | `FUN_0054d890` / `FUN_0054cd70` / `FUN_00549380` / `FUN_0054a2c0` / `FUN_0054ac30` / `FUN_005472f0` |
| Soldado suelto: hostil / soltarlo / ¿es objetivo? | `FUN_004dc210` / `FUN_004dac20` / `FUN_004dad00` |
| Vivos de la misión | `FUN_005f4f40` |
| Opciones `PARSEHALT`, `VERBOSE`, `WARNINGS` | `0x5bfe20`, `FUN_005bffb0`, `[mundo+0x14c0]` |
