# MIS: descripción de una misión

`DATOS/MISIONES/MAPAxxxx.MIS`. Texto Latin-1 con CRLF; `#` empieza un comentario.

Código: [src/formats/mis.ts](../../src/formats/mis.ts). Lee los MIS del juego.

## Sintaxis — confirmado

Anidada: `.CLAVE valor` y `.CLAVE [ … ]`. Dentro de una lista se mezclan entradas con clave y valores sueltos:

```
.XY [ 1396 1839 ]                          lista de números
.LISTAS [ EJEC CHOC VISI SELE ]            lista de palabras
.OBJETIVOS [ [ .OBJETIVO RADIOEXP ] ]      lista de listas
.RENDERVOL [ CILINDRO [ .R 10 .H 40 ] ]    palabra suelta + lista
.OBJETIVO                                  clave sin valor (seguida de otra clave o de `]`)
```

Algunos MIS (MAPA0011, MAPA0025, MAPA0026) tienen cadenas entre comillas.

El parser es genérico y no conoce ninguna clave. Produce un árbol JSON:

- una lista es un array;
- una entrada con clave es `{ "key": "CLAVE", "value": … }`, con `value: null` si no tiene valor;
- una palabra es número solo si vuelve a escribirse igual (`"0.053176"` → número; `"0007"` y `"1.50"` siguen siendo texto, para no perder ceros).

**Las claves no distinguen mayúsculas**: el mismo MIS escribe `.ANGULO 135` y `.Angulo 30`. El árbol conserva cómo están escritas, y `misGet` / `misPath` las buscan sin distinguirlas.

## Ficheros de la misión

El bloque `.FASE0000 [ .DATOSFICHEROSMISION [ … ] ]` enlaza los ficheros:

| Clave | MAPA0000 |
| --- | --- |
| `.VOLUMENES` | `MAPA0000.VOL` |
| `.SECTORES` | `MAPA0000.SEC` |
| `.ESTATICODINAMICOS` | `CHOQ0000.VOL` |
| `.TEXTOSMISSION` | `MAPA0000.STR` |
| `.INTROSCRIPT` | `BRIE0001.SCR` |
| `.BOXTOOLTIP` | `MAPA0000.TIP` |
| `.WADMAP` | (no está) |

El ejecutable tiene las plantillas `.VOLUMENES MAPA%04d.VOL`, `.SECTORES MAPA%04d.SEC` (junto a `.FASE%04d [`, `.DATOSFICHEROSMISION [`… de una misión nueva del editor integrado) y `CHOQ%04d.VOL` junto a la clave `ESTATICODINAMICOS` (ver [ejecutable.md](ejecutable.md)). Indica que el CHOQ forma parte de los datos de misión del juego y no es solo un resto del editor.

La clave del bloque es `.FASE0000` también en el MIS del tutorial (que es MAPA9999), así que se busca la primera clave `FASExxxx` de nivel superior.

### `.WADMAP` — suposición

`.WADMAP` dice qué WAD tiene los gráficos (el MIS del tutorial usa `.WADMAP FASE9999`). **MAPA0000.MIS no lo trae.** Por defecto se usa `FASE` + el número del mapa (`FASE0000`). Es una suposición: funciona para MAPA0000, pero no está comprobada en otros mapas. `resolveMissionFiles` devuelve `wadMapIsDefault: true` cuando la aplica, y `pnpm convert:mission` lo avisa.

## `.WATER` — confirmado (ejecutable)

`.WATER [ .BMP MAR01.BMP .BMPSRC MAR0SRC.BMP .BMPDST MAR0DST.BMP .VELINC 0 .ANGINC 220 .SININC 1 ]` es el mar animado. El juego redibuja en cada tick, en su sitio, la textura `.BMPDST` del WAD (la que pintan los tiles de agua) con una ondulación de fase `SININC` y una deriva de `VELINC` píxeles hacia `ANGINC` grados. `.BMP` y `.BMPSRC` solo los lee el editor y no existen en los datos. `VELINC` y `ANGINC` son decimales y `SININC` entero (el juego reescribe el bloque con `.VELINC %g .ANGINC %g .SININC %ld`). `resolveWater` lo lee y la conversión lo guarda en `mission.json`. Detalle en [agua.md](../motor/agua.md).

## `.INTERFACE` — confirmado (ejecutable)

Los verbos de cada comando y el orden de sus caras. `.SUBINTERFACES` es una lista de `[ CLASE [ … ] ]`: un `SUBINTERFACEALIADO` por comando (`.TOKEN`, `.CARETO`, `.ITEMS [ [ .TOKEN IT_… .DISPONIBLE NO .ACCION … .CURSOR … ] … ]`) y un `SUBINTERFACEMULTIPLE` para varios seleccionados (`.ITEMS`, solo en 5 misiones, y `.ELEMUSABLES`). `.INFOCARAS [ [ CARA [ .TOKEN … ] ] … ]` da el orden de las caras. `resolveInterface` lo lee y la conversión lo guarda en `interface.json`. Detalle en [verbos.md](../motor/verbos.md).

## `.LISTAS` de un elemento — confirmado (ejecutable)

`.LISTAS [ EJEC CHOC VISI SELE ]` dice en qué listas del mundo entra el elemento al cargar la misión (`FUN_005aa0f0`, que compara cada palabra con `lstrcmpiA`, sin distinguir mayúsculas). `CHOC` es la lista de la física: solo lo que está en ella se toca y choca ([obstaculos-choq.md](../motor/obstaculos-choq.md#choque-entre-bichos-fase-0x10-observado)). `VISI` es la de los ojos ([vision.md](../motor/vision.md)); `.OCLU 1` también la da. Sin `.LISTAS`, el elemento no entra en ninguna. `EJEC`, `SELE` y `TIP` van a otras tres listas (`FUN_006195e0`, `FUN_00619710`, `FUN_00619760`).

## Abierto

- `.MAP [ .SCALE .XY .BITMAP ]`: parece el minimapa.
- `.GESTORMAPDRAW [ .SNOW n .NPISADAS n ]`: **confirmado en el ejecutable** (`FUN_0057c6a0`). Configura el gestor de pisadas: `.SNOW` (1 si falta) elige la paleta de las rodadas de vehículos, y `.NPISADAS` (5000 si falta) es la capacidad de marcas. Solo seis MIS traen el bloque, todos con `.SNOW 0`. Ver [pisadas.md](../motor/pisadas.md).
- `.XY [ 1396 1839 ]` en el bloque de la fase: quizá la posición inicial de la cámara.
- El significado del resto de claves (objetivos…). `.ELEMENTOS` y `.PATRULLAS` están en [entidades.md](entidades.md).
