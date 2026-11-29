# MAC: plantilla de entidad

`DATOS/MISIONES/<NOMBRE>.MAC`. Texto Latin-1 con CRLF, con la misma sintaxis que el [MIS](mis.md); `#` empieza un comentario.

Código: [src/formats/mac.ts](../../src/formats/mac.ts) (`parseMac`, `expandMacro`). Las entidades del MIS con `.CLASS MACRO` y `.MACRO <NOMBRE>` se expanden con esta plantilla (ver [entidades.md](entidades.md)).

## Estructura — confirmado

```
.VARIABLES [ CAngulo.0 TTokenArtillero Ggrafico.CABO CGiro.180 ]
.BANDO NEUTRAL
.ANGULO $Angulo
.GRAPH [ .ANIM METRALLA .RENDERVOL [ CILINDRO [ .R 20 .H 40 ] ] ]
.ACCIONES [ [ AcNidoMetralleta [ .CARISMA 100 .GIRO $Giro ] ] ]
.ELEMENTOS [ [ .CLASS BICHO .TOKEN $TokenArtillero .GRAPH [ .ANIM $Grafico … ] … ] ]
```

- `.VARIABLES [ … ]` declara las variables. La primera letra es el tipo y lo que sigue hasta el punto, el nombre; tras el punto va el valor por defecto, si lo hay. `GGrafico.ALEMAN2` → tipo `G`, nombre `Grafico`, defecto `ALEMAN2`.
- Tipos vistos: `C` cadena, `G` gráfico, `A` acción, `N`, `X`, `T`, `P` (punto, según el comentario de cabecera de los MAC). Solo importan al editor original: la expansión los trata igual.
- `$Nombre` en el cuerpo es un hueco que llena la entrada del MIS.

## Expansión — implementada así

1. `$Nombre` toma el valor de la clave `.Nombre` de la entrada del MIS. Si no la trae, el defecto de la variable. **Ni las claves ni los nombres distinguen mayúsculas**: `NIDOMET.MAC` declara `Ggrafico.CABO` y usa `$Grafico`; el MIS escribe `.grafico CABO`.
2. Sin valor ni defecto, el hueco se queda como `$Nombre` y se avisa. No se inventa nada.
3. Un `$Nombre` puede usarse sin estar declarado: `CASA.MAC` usa `$XYZ`, que viene de la clave `.XYZ` de la entrada.
4. Si el hueco es un elemento suelto de una lista y su valor es una lista, se inserta en su sitio. `[ $AcPatrulla [ .CARISMA 200 ] ]` con `.AcPatrulla [ acPatrulla [ … ] ]` queda `[ acPatrulla [ … ] [ .CARISMA 200 ] ]`. Si es el valor de una clave (`.COLOR $ColorBurbujas`), se queda como lista.
5. Después se combinan las claves de la entrada. **En caso de conflicto gana el MIS**: una clave que ya está en la plantilla se sustituye y una nueva se añade al final. Hay dos excepciones:
   - Las claves que solo rellenan una variable declarada (`.Grafico ALEMAN2`, `.AcPatrulla […]`) se consumen en la sustitución y no se añaden.
   - `.CLASS MACRO` solo marca la entrada como macro: si la plantilla trae su propio `.CLASS`, se conserva.

## Rarezas — observado

- `SEGNUELO.MAC` declara `INTERVALOSND.30`, sin letra de tipo. El parser lo lee como tipo `I`, nombre `NTERVALOSND`, y al buscar `$INTERVALOSND` prueba también con el nombre completo (tipo + nombre).
- `CAMION_V.MAC` usa `$ANGULO` en mayúsculas y declara `CAngulo`, sin defecto.

## MAPA0000

Macros usadas, todas presentes: `BANPE2`, `BAP2`, `BARRIL`, `CAMION_V`, `CASA`, `METRBASE`, `NIDOMET`, `SEGNUELO`, `TESTIGO` y `ZODIAC`.

Variables sin valor (se avisan en `pnpm convert:mission 0000` y quedan como `$…` en `entities.json`):

| Macro | Variables |
| --- | --- |
| `BAP2` | `$AccionSecundaria`, `$AngBarrido`, `$Reactividades`, `$UmbralNerviosismo` |
| `BANPE2` | `$AccionSecundaria`, `$AngBarrido`, `$UmbralNerviosismo` |
| `CAMION_V` | `$AcPatrulla`, `$Reactividades` |

## Abierto

- Qué hace el juego con un hueco sin valor: probablemente descarta la acción (`[ $AccionSecundaria … ]`) o usa un valor interno por defecto.
- Si la inserción en el punto 4 es lo que hace el juego. La alternativa sería dejar la lista anidada.
