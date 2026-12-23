// The action names of the MIS and MAC (`.ACCIONES`) and what the port does with each: the ones it
// models and the ones it is known not to. A name in neither list is unknown: nobody has looked at
// it. `pnpm convert:mission` warns about both kinds and the missions' test fails on the unknown ones.
//
// An action is modelled when some code of the port reads it from the entities (src/formats/,
// src/engine/game/, src/sim/) and gives it the game's behaviour. Names compare without case.

import type { MissionEntity } from './entities.ts'

/**
 * The actions the port models. The value is null, or for one modelled only in part, what is missing
 * (with the to-do.md tasks that cover it).
 */
export const MODELLED_ACTIONS: Readonly<Record<string, string | null>> = {
  // Characters.
  acMuerte: 'no delayed death, invincibility, `.ENERGIA` or death shout (VEH-06)',
  AcPisar: 'no vehicle mode (`.VEHICLE`): no tyre tracks (VEH-03)',
  acDejarRastro: 'the disguised spy should leave no trail (VER-07)',
  AcVigilar: 'other sights and warnings, and what occludes them (SOL-11)',
  AcDisparar: 'no muzzle flash of the rifle (VER-12)',
  AcBap1:
    'no reaction to noises, alarm, companions, houses or arrest (SOL-02, SOL-03, SOL-05 to 07)',
  AcBanpe1:
    'no reaction to noises, alarm, companions, houses or arrest (SOL-02, SOL-03, SOL-05 to 07)',
  AcBap2:
    'no reaction to noises, alarm, companions, houses or arrest (SOL-02, SOL-03, SOL-05 to 07)',
  AcBanpe2:
    'no reaction to noises, alarm, companions, houses or arrest (SOL-02, SOL-03, SOL-05 to 07)',
  // Not read from the MIS: the walk is inside the brain (sim/brain.ts).
  AcBuscador:
    'only the walks of the brains of AcBap and AcBanpe; its flag [1] is open ' +
    '(docs/motor/soldados.md), no task names it',
  acPatrulla: 'walks its first route; no reaction or change of route (SOL-03, SOL-04)',
  acMetrallero: 'no reaction to noises (SOL-09)',
  acLVigilar: null,
  acclancha: 'does not hear; state 1 and the cannon are missing (SOL-10)',

  // Vehicles.
  acUsaHab: null,
  acPilotaje: 'no run-overs or crashes (VEH-01)',
  acZodiac: 'details (VER-14)',
  acvehdescubierto:
    'what keeps the passengers in sight has not been read (docs/motor/vehiculos.md), no task',
  AcPSTail: null,
  acTorreta: 'only a soldier fires it, no cannon (MEC-11, SOL-10)',
  acExplotaVeh: 'wreck details (VEH-04)',
  AcNidoMetralleta: 'AUTOMATICO, ARCO_RAFAGA and BUNKER are partial (SOL-09, MEC-06)',

  // Objects, houses and what an explosion destroys.
  acSegnuelo: 'heard, but nobody reacts to it (VER-09, SOL-02)',
  acBarrilExpl: null,
  acBomba: 'no clock over it (VER-13)',
  acCepo: null,
  acEscala: 'details of the climb (VER-15)',
  acCasa: 'no doors, prison, barracks or soldiers getting in (NIV-04, SOL-06 to 08)',
  acCasaLogica: null,
  acExplotaCasa:
    '`.ORIGINADOR` is not read (DEPOSITOS, mission 0005): no document explains it, no task',
  acExplotaEstatico: 'only the radio and the tank kind (MEC-20)',
  AcTransmiteImpacto: null,

  // Commandos.
  auGoto: 'the crawling speed is inferred (VER-15)',
  auUsar: 'only barrels, ladders, vehicles and houses (NIV-01, MEC-02, MEC-03)',
  auUsarVehiculo: null,
  auCoger: 'the hand does not take everything (VER-10)',
  auAcuchillar: 'details (VER-11)',
  auDisparar: 'only the pistol and the submachine gun (VER-01, VER-02, VER-04, VER-12)',
  auEscalar: 'details (VER-15)',
  auManejaSegnuelo: null,
  auManejaBalsa: 'details (VER-14)',
  auManejaBomba: 'the time bomb only: no charges or detonator (VER-05)',
  AuManejacepo: null,
  AuCamuflarse:
    'which world lists it takes him out of has not been read (docs/motor/verbos.md), no task',
  AuBucear: 'details (VER-15)',
  auCogeBarril: 'not a barrel resting on another object (VER-10)',
  AuGarfio: 'what a body answers to a tap with no verb (VER-10)',
}

/** The actions known not to be modelled: what each is, or the to-do.md task that covers it. */
export const UNMODELLED_ACTIONS: Readonly<Record<string, string>> = {
  // Commandos.
  AuBotiquin: 'first aid kit; only its button shows (VER-03)',
  auJeringar: 'lethal syringe (VER-06)',
  auDisfraz: 'spy disguise (VER-07)',
  auInsignia: 'spy badge; only its counter shows (VER-07)',
  acSerEspia: 'the spy (VER-07)',
  acUniforme: 'uniform to pick up (VER-07)',
  auAlicate: 'wire cutters (VER-08)',
  auQuieto: 'characters who wait for a commando (MEC-21)',
  auBeHome: 'commandos, function not read in the game; no task',
  AcDetenido: 'arrest (SOL-07)',
  AcSerElectrocutado: 'electrified fence (MEC-05)',
  AcSerIncinerado: 'burning on the ground (MEC-23)',
  acLider: 'prisoner who leads the group (MEC-22)',
  acSeguir: 'prisoners who follow (MEC-22)',

  // Soldiers and sensors.
  AcControladorBarrera: 'barrier keeper (NIV-01)',
  AcContrBarreraTren: 'level crossing barriers (MEC-09)',
  acCTanque: 'tank crew (MEC-12)',
  acCanonero: 'gunner of the fixed cannon (MEC-13)',
  AcIngeniero10: 'bridge engineers of mission 0010 (MEC-27)',
  AcTiroAlBlanco: 'target practice (MEC-29)',
  acBunker: 'bunker that fires from inside (MEC-06)',
  AcPerro: 'dogs (MEC-28)',
  acBuscaAyuda: 'motorcyclist who goes for help (MEC-16)',
  acContInterfono: 'watcher of the field telephones (MEC-16)',
  acSensorSonido: 'sound sensor of the alarm (SOL-03)',
  acAleman: 'German vehicle driver, function not read in the game; no task',

  // Doors, switches and mechanisms.
  acBarrera: 'road barrier (NIV-01)',
  AcExplotaTilesBarrera: 'the barrier breaking (NIV-01)',
  acPuertaCandado: 'gate of the wire fence (MEC-02)',
  acAnchoVariable: 'drawing that widens as a gate opens (MEC-02)',
  AcPuertaAnmEvento: 'iron gate opened by an event (MEC-03)',
  AcInterruptor: 'switch (MEC-03)',
  AcInterruptor12: 'lever (MEC-03)',
  acSocavon: 'piece of the map an explosion sinks (MEC-07)',
  acInterfono: 'field telephone (MEC-16)',
  accarcelabierta: 'open prison (MEC-22)',
  acGasolina12: 'petrol stain that burns (MEC-23)',
  acGrifo12: 'petrol tap (MEC-23)',
  AcValvula15: 'petrol valve (MEC-23)',
  AcPuente12: 'moving bridge (MEC-24)',
  AcControlCompuerta: 'lock controls (MEC-26)',
  AcOjoDistante: 'distant eye (MEC-26)',
  acHangar05: 'hangar door (MEC-26)',
  acSpriteVar: 'sprite of variable size (MEC-26)',

  // Weapons, pickups and vehicles.
  acRecarga: 'ammunition box (MEC-01)',
  acRecogeArma: 'weapon to pick up (MEC-01)',
  acCogeBombas: 'box of bombs (MEC-01)',
  AcMina: 'mines (MEC-14)',
  AcCanon: 'fixed cannon (MEC-13)',
  acBarcaMadera: 'wooden boat (MEC-18)',
  acTren: 'train and tram (MEC-09)',
  acChocaTren: 'train crash (MEC-09)',
  acEmbiste: 'train ramming (MEC-09)',
  acLapa: 'coupled wagons (MEC-09)',
  AcPSChispas: 'sparks of the braking train (MEC-09)',
  acShuttle: 'cable car and mine cart (MEC-10)',
  acAutogiro06: 'autogyro (MEC-15)',
  acAvionA4: 'plane (MEC-25)',
  acSubmarino: 'submarine (MEC-26)',
  AcTestigo: 'eye left on the ground; out of scope',
}

export type ActionStatus = 'modelled' | 'partial' | 'unmodelled' | 'unknown'

const byName = <T>(list: Readonly<Record<string, T>>) =>
  new Map(Object.entries(list).map(([name, value]) => [name.toUpperCase(), value]))
const modelled = byName(MODELLED_ACTIONS)
const unmodelled = byName(UNMODELLED_ACTIONS)

export function actionStatus(name: string): ActionStatus {
  const key = name.toUpperCase()
  const missing = modelled.get(key)
  if (missing !== undefined) return missing === null ? 'modelled' : 'partial'
  return unmodelled.has(key) ? 'unmodelled' : 'unknown'
}

/** An action of a mission and the entities that carry it. */
export interface ActionUse {
  /** As the mission writes it the first time. */
  name: string
  /** The entities' tokens, each once. */
  tokens: string[]
}

/**
 * The mission's actions with a status, sorted by name. A `$Name` is not one: a macro hole that the
 * MIS leaves without value, which `convertElements` already warns about.
 */
export function actionsWithStatus(
  entities: readonly MissionEntity[],
  status: ActionStatus,
): ActionUse[] {
  const uses = new Map<string, { name: string; tokens: Set<string> }>()
  for (const entity of entities) {
    for (const { name } of entity.actions) {
      if (name.startsWith('$') || actionStatus(name) !== status) continue
      const key = name.toUpperCase()
      const use = uses.get(key) ?? { name, tokens: new Set<string>() }
      uses.set(key, use)
      use.tokens.add(entity.token)
    }
  }
  return [...uses.keys()].sort().map((key) => {
    const { name, tokens } = uses.get(key)!
    return { name, tokens: [...tokens] }
  })
}

/** How many tokens an unknown action's line names. */
const NAMED = 5

/** `name in 7 entities: A, B, C, D, E…` */
export function describeUse({ name, tokens }: ActionUse): string {
  const count = `${tokens.length} ${tokens.length === 1 ? 'entity' : 'entities'}`
  const more = tokens.length > NAMED ? '…' : ''
  return `${name} in ${count}: ${tokens.slice(0, NAMED).join(', ')}${more}`
}

/** The lines `pnpm convert:mission` prints: the unmodelled actions, then the unknown ones. */
export function actionWarnings(entities: readonly MissionEntity[]): string[] {
  const known = actionsWithStatus(entities, 'unmodelled').map(({ name, tokens }) => {
    const count = `${tokens.length} ${tokens.length === 1 ? 'entity' : 'entities'}`
    return `   not modelled: ${name} (${count}): ${unmodelled.get(name.toUpperCase())!}`
  })
  const unknown = actionsWithStatus(entities, 'unknown')
  if (unknown.length === 0) return known
  return [
    ...known,
    '   !!! UNKNOWN ACTIONS: add each to src/formats/actions.ts !!!',
    ...unknown.map((use) => `   !!! ${describeUse(use)}`),
  ]
}
