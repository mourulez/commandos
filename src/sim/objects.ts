// The objects the commandos carry, put down and pick up (docs/motor/objetos.md): the decoy, which
// the green beret drops and switches on and off; the raft, which the marine deploys and folds; the
// barrel, which the green beret carries; the sapper's time bomb and trap; and the rope ladders the
// commandos climb. Each kind keeps the state of its game action (ClassAcSegnuelo, ClassAcZodiac,
// ClassAcBarrilExpl, ClassAcBomba, ClassAcCepo, ClassAcEscala), plays its own animation and
// answers the messages a commando sends it. Pure: the world owns them and moves them.

import { finished, frameAt, type SequenceInfo } from './animation'
import { createCraft, occupied, parkCraft, type CraftParams, type CraftState } from './craft'
import { BARREL_BLAST, IMPACT, explodesBarrel } from './explosion'
import {
  LADDER,
  LADDER_HEIGHT_SCALE,
  LADDER_RADIUS,
  LADDER_SEQUENCE,
  ladderBox,
  type LadderParams,
  type LadderWall,
} from './ladder'
import { createNest, NEST_SEQ, type NestParams, type NestState } from './nest'
import { DECOY_SOUND, TICKTOCK_SOUND, type AttachedSound } from './sound'
import type { WakeParams, WakeState } from './wake'
import { createWreck, type Wreck, type WreckInit } from './wreck'

/**
 * What an object is, from the action of its macro: `acSegnuelo` (the decoy, SEGNUELO),
 * `acZodiac` (the raft, ZODIAC), `acBarrilExpl` (the barrel, BARRIL), `acBomba` (the bombs,
 * BOMBARET and BOMBAACT), `acCepo` (the trap, CEPO), `AcNidoMetralleta` (the machine-gun nest,
 * NIDOMET), `acEscala` (a rope ladder, ESCALA) or, with none of those, `acPilotaje` (a vehicle the
 * commandos get into: the truck, CAMION). Who may handle it is a matter of masks
 * (`ACTION_MASKS`), not of kinds.
 */
export type ObjectKind =
  'decoy' | 'raft' | 'barrel' | 'bomb' | 'trap' | 'nest' | 'ladder' | 'vehicle'

/** The game action that makes each kind. */
const KIND_ACTION: Readonly<Record<ObjectKind, string>> = {
  decoy: 'ACSEGNUELO',
  raft: 'ACZODIAC',
  barrel: 'ACBARRILEXPL',
  bomb: 'ACBOMBA',
  trap: 'ACCEPO',
  nest: 'ACNIDOMETRALLETA',
  ladder: 'ACESCALA',
  // Last: the raft has one too, and is a raft.
  vehicle: 'ACPILOTAJE',
}

/** The kind an entity's actions make it, or null: not an object the world models. */
export function objectKind(actions: readonly string[]): ObjectKind | null {
  const names = new Set(actions.map((a) => a.toUpperCase()))
  for (const [kind, action] of Object.entries(KIND_ACTION))
    if (names.has(action)) return kind as ObjectKind
  return null
}

/** What an element is taken or used as, or what a commando takes or uses (bits of the masks). */
export interface Masks {
  /** Taken with the hand: `elemento+0x238`, `comando+0x308`. */
  pick: number
  /** Used with a plain tap: `elemento+0x23c`, `comando+0x304`. */
  use: number
}

/**
 * The game's register of actions (`0x7af978`, 134 records of `0x24` bytes filled by
 * FUN_006cf7b0): each action brings two masks, `+0x18` (taken) and `+0x1c` (used), which are
 * or-ed into the bicho that gets it (an element's `+0x238` and `+0x23c`, FUN_0055d920; a
 * commando's `+0x308` and `+0x304`, FUN_00561f00). The hand compares the first ones
 * (FUN_00424ea0), the interface the second ones (FUN_005de3f0). Every record with a mask, by its
 * name in capitals.
 */
export const ACTION_MASKS: Readonly<Record<string, Masks>> = {
  // The elements.
  ACBOMBA: { pick: 0x1, use: 0 },
  ACZODIAC: { pick: 0x2, use: 0x2000 },
  ACSEGNUELO: { pick: 0x4, use: 0 },
  ACCEPO: { pick: 0x40, use: 0 },
  ACBARRILEXPL: { pick: 0x80, use: 0x80 },
  ACESCALA: { pick: 0, use: 0x101 },
  ACPILOTAJE: { pick: 0, use: 0x1000 },
  ACUNIFORME: { pick: 0, use: 0x40 },
  ACBARCAMADERA: { pick: 0, use: 0x2000 },
  ACBARRERA: { pick: 0, use: 0x1 },
  ACCASA: { pick: 0, use: 0x1 },
  ACINTERRUPTOR: { pick: 0, use: 0x1 },
  ACINTERRUPTOR12: { pick: 0, use: 0x1 },
  ACVALVULA15: { pick: 0, use: 0x1 },
  ACGRIFO12: { pick: 0, use: 0x1 },
  ACCONTROLCOMPUERTA: { pick: 0, use: 0x1 },
  ACPUERTACANDADO: { pick: 0, use: 0x1 },
  ACINTERFONO: { pick: 0, use: 0x1 },
  ACCARCELABIERTA: { pick: 0, use: 0x1 },
  // The commandos' actions.
  AUMANEJABOMBA: { pick: 0x101, use: 0x4000 },
  AUMANEJABALSA: { pick: 0x2, use: 0 },
  AUMANEJASEGNUELO: { pick: 0x4, use: 0 },
  AUMANEJACEPO: { pick: 0x40, use: 0 },
  AUCOGEBARRIL: { pick: 0x80, use: 0x80 },
  AUGARFIO: { pick: 0, use: 0x20 },
  AUUSAR: { pick: 0, use: 0x1 },
  AUUSARVEHICULO: { pick: 0, use: 0x8 },
}

/**
 * The actions whose first mask in that register (`+0x14`, or-ed into `bicho+0x234`) has the bit 1:
 * what the cursors of the weapons of the hand find (docs/motor/mirilla.md §1.5). Every one of them,
 * in capitals.
 */
const AIMABLE_ACTIONS: ReadonlySet<string> = new Set([
  'ACALEMAN',
  'ACBANPE1',
  'ACBANPE2',
  'ACBAP1',
  'ACBAP2',
  'ACBARRILEXPL',
  'ACBOMBA',
  'ACBUSCAAYUDA',
  'ACCABLEGRUA12',
  'ACCANON',
  'ACEXPLOTAVEH',
  'ACGASOLINA12',
  'ACINGENIERO10',
  'ACMETRALLERO',
  'ACMICCIONA',
  'ACMUERTE',
  'ACNIDOMETRALLETA',
  'ACPERRO',
  'ACPPATRULLERO',
  'ACPSARGENTO',
  'ACTANQUE',
])

/** The bits the hand hands over by (FUN_00424ea0). */
export const PICK = { bomb: 0x1, raft: 0x2, decoy: 0x4, trap: 0x40, barrel: 0x80 } as const
/** The bit a plain tap uses the barrel by (FUN_005de3f0, auUsar). */
export const USE_BARREL = 0x80
/**
 * The bit of a body (`bicho+0x23c`, set by acMuerte once it is one, FUN_005129d0) and of the
 * commando that carries bodies (`comando+0x304`, AuGarfio's): the hand hands a body over with it
 * (MSG_SOY_UN_MUERTO).
 */
export const USE_BODY = 0x20

/** The masks a bicho with these actions has: theirs, or-ed. */
export function masksOf(actions: readonly string[]): Masks {
  let pick = 0
  let use = 0
  for (const a of actions) {
    const m = ACTION_MASKS[a.toUpperCase()]
    if (!m) continue
    pick |= m.pick
    use |= m.use
  }
  return { pick, use }
}

/**
 * A commando's masks (FUN_00561f00): its actions', and `acSerEspia` adds `0x40` to what it uses
 * (the uniform).
 */
export function commandoMasks(actions: readonly string[]): Masks {
  const m = masksOf(actions)
  if (actions.some((a) => a.toUpperCase() === 'ACSERESPIA')) m.use |= 0x40
  return m
}

/**
 * The decoy's sequence on the ground. SEGNUELO.ANM starts with DEJASEGNUELO, which chains at
 * once (no duration) to SEGNUELO.
 */
export const DECOY_SEQUENCE = 'SEGNUELO'

/** BARRIL.ANM: the barrel on the ground, one frame. */
export const BARREL_SEQUENCE = 'BARRIL'

/** ARTEFACT.ANM: DEJABOMBA chains at once (no duration) to ARTEFACTO, one frame. */
export const BOMB_SEQUENCE = 'ARTEFACTO'

/**
 * The explosion (the bomb's FUN_004e5480, the barrel's FUN_004e42f0): the object is drawn with
 * EXPLOS1 and plays EXPLOSION1 once (14 frames in 20 ticks); then it leaves the world.
 */
export const EXPLOSION = { anim: 'EXPLOS1', sequence: 'EXPLOSION1' } as const

/**
 * The hole an explosion leaves (FUN_004e4c10, the barrel's FUN_004e3af0): BOQUETET.ANM, GRANDE,
 * or NADA (an empty sprite) when the bomb leaves none (`.SINSOCAVON`) or the object stands on
 * water (sector types 1 and 3) or on no sector.
 */
export const CRATER = { anim: 'BOQUETET', big: 'GRANDE', none: 'NADA' } as const

/**
 * The volume an exploded bomb or barrel is sorted with when drawn (FUN_00558d40(height, radius) on
 * its graphic's `+0x4c`): a circle. Making the hole (FUN_004e4c10, the barrel's FUN_004e3af0) sets
 * (20, 10), and the barrel's explosion (FUN_004e42f0) then (−1, 40); the bomb's keeps the first.
 */
export const EXPLOSION_SORT = {
  bomb: { height: 20, radius: 10 },
  barrel: { height: -1, radius: 40 },
} as const

/** The volume it is sorted with now: EXPLOSION_SORT once exploded, null otherwise (its body's). */
export function explosionSort(o: WorldObject): { height: number; radius: number } | null {
  if (!o.exploded) return null
  return o.kind === 'bomb' || o.kind === 'barrel' ? EXPLOSION_SORT[o.kind] : null
}

/** ClassAcBomba's `.RETARDO` when the MIS gives none (the factory's argument, `0x5c19b6`). */
export const DEFAULT_BOMB_DELAY = 150

/**
 * ClassAcBomba's `.RADIO` and `.POTENCIA` when the MIS gives none (the factory's values,
 * docs/motor/verbos.md §1.13): how far its explosion reaches (FUN_00575670) and how hard.
 */
export const DEFAULT_BLAST = { radius: 200, power: 250 } as const

/** ClassAcBomba's states (`+0x24`): 1 still, 2 counting. */
export const BOMB = { still: 1, counting: 2 } as const

/** acBarrilExpl's states (`+0x2c`): 0 still, 1 hit (it explodes on its tick). */
export const BARREL_STATE = { still: 0, hit: 1 } as const

/** CEPO.ANM: PILLAR, once, 3 frames in 4 ticks, from open (ZEPO0002) to shut (ZEPO0000). */
export const TRAP_SEQUENCE = 'PILLAR'

/** ClassAcCepo's states (`+0x24`): 3 armed (out of a container), 4 sprung. */
export const TRAP = { armed: 3, sprung: 4 } as const

/** The sequence each kind stands with. */
const KIND_SEQUENCE: Readonly<Record<ObjectKind, string>> = {
  decoy: DECOY_SEQUENCE,
  raft: 'ANDAR',
  barrel: BARREL_SEQUENCE,
  bomb: BOMB_SEQUENCE,
  trap: TRAP_SEQUENCE,
  nest: NEST_SEQ.still,
  ladder: LADDER_SEQUENCE,
  vehicle: 'ANDAR',
}

/** BARCA.ANM: the raft afloat, inflating (forwards) or folding (backwards), and punctured. */
export const RAFT_SEQUENCE = { afloat: 'ANDAR', inflate: 'INFLAR', punctured: 'PINCHAR' } as const
/**
 * How deep a punctured raft starts sinking on deep water (FUN_0053e6e0): its draw parameter
 * (`bicho+0x21c`) at 20, then one row less a tick, down to 1.
 */
export const RAFT_SINK_ROW = 20
/** FUN_0053e6b0 waits for the animation, but never more than this many ticks. */
const RAFT_WAIT_MAX = 40

/**
 * ClassAcZodiac's states (`+0x24`, its tick FUN_0053e790): 3 afloat; 4 inflating; 5 asked to
 * fold; 6 folding; 7 folded (in a container, or on the map before it goes in or out); 8
 * punctured.
 */
export const RAFT = {
  afloat: 3,
  inflating: 4,
  fold: 5,
  folding: 6,
  folded: 7,
  punctured: 8,
} as const

/**
 * How near the hand has to bring the body (`bicho+0x17c`, 2 in the bicho's constructor, `0x6de424`):
 * the gap between the two volumes (FUN_00439980) at most this, and less than 1 apart in height
 * (FUN_0055aca0).
 */
export const HAND_REACH = 2

/** A cylinder standing on the map: a character or an object. */
export interface Body {
  x: number
  y: number
  z: number
  radius: number
  height: number
}

export interface ObjectInit {
  /** Its token (`SEGNUELOUNO`, `BALSA`). */
  id: string
  /** The game's name (`bicho+0x14`): ClassAUManejaItem finds its object by its start. The id if none. */
  name?: string
  kind: ObjectKind
  macro: string
  /** Its actions (`acBarrilExpl`…), for its masks; without them, the action of its kind. */
  actions?: readonly string[]
  /** ANM it is drawn with, and its sequences. */
  anim: string
  sequences?: Readonly<Record<string, SequenceInfo>>
  /** `.VOLCOLISION`: the decoy's is 10 × 5, the raft's 30 × 40. */
  radius?: number
  height?: number
  /** The commando that carries it (its `.ELEMENTOS`, the game's container), or null: on the map. */
  holder: string | null
  /** Where it stands when it is on the map, and its facing (degrees, 0 east, clockwise). */
  x?: number
  y?: number
  angle?: number
  /** A bomb's `.RETARDO` (`+0x28`), ticks from armed to the explosion: DEFAULT_BOMB_DELAY if none. */
  delay?: number
  /** A bomb leaves a hole (`+0x44`, 1 unless `.SINSOCAVON`). Default true. */
  crater?: boolean
  /** A bomb's `.RADIO` and `.POTENCIA`: DEFAULT_BLAST if none. */
  blastRadius?: number
  blastPower?: number
  /** Its acPilotaje and `.MOTOR` (the raft's): the commandos get into it and drive it. */
  craft?: CraftParams | null
  /** Its AcPSTail (the raft's): the wake it leaves on deep water. */
  wake?: WakeParams | null
  /** Its acExplotaVeh (the truck's): it blows up. */
  wreck?: WreckInit | null
  /** Its `.BANDO`: 0 neutral (and by default), 1 German, 2 allied. */
  side?: 0 | 1 | 2
  /** Its AcNidoMetralleta (the machine-gun nest's): the gun its gunner fires. */
  nest?: NestParams | null
  /** Its acEscala (a rope ladder's): its points, and whether it starts unrolled. */
  ladder?: LadderParams | null
  /**
   * How many of the world's units the mission makes before it: its place among them in the
   * physics' list (`loadPhysics`). Without it, after them all.
   */
  unitsBefore?: number
}

/**
 * A rope ladder's acEscala (ClassAcEscala, docs/motor/escalar.md §9): its params, the wall it
 * found (`+0x28`…`+0x40`; null: state 5) and the box a tap takes it with once unrolled
 * (FUN_00527170 → FUN_0055aaa0, `bicho+0x144`; null: its sprite's). Its state (`+0x4c`, LADDER) is
 * the object's `state`.
 */
export interface LadderObject {
  readonly params: LadderParams
  wall: LadderWall | null
  box: readonly [number, number, number, number] | null
}

export interface WorldObject extends Body {
  readonly id: string
  readonly name: string
  readonly kind: ObjectKind
  readonly macro: string
  /** What it is taken (`+0x238`) and used (`+0x23c`) as. */
  readonly masks: Readonly<Masks>
  /** A weapon can be aimed at it (bit 1 of `+0x234`, `AIMABLE_ACTIONS`). */
  readonly aimable: boolean
  /** The ANM it is drawn with: an exploded bomb's changes to EXPLOS1. */
  anim: string
  readonly sequences: Readonly<Record<string, SequenceInfo>>
  /** Position at the start of the last tick, for the render to interpolate. */
  prevX: number
  prevY: number
  prevZ: number
  angle: number
  /** Sector under it, -1 if none (or carried). */
  sector: number
  /**
   * The commando whose container it is in (`objeto+0x134`), or null: on the map. Carried, it
   * goes with its holder and is not drawn.
   */
  holder: string | null
  /**
   * Drawn (`bicho+0x120`): a commando puts an object down hidden (FUN_00559340(0)) and shows it
   * once it has finished (FUN_00559340(1)).
   */
  shown: boolean
  /** Its animation: the sequence, its frame, its clock and which way it plays (1 or −1). */
  sequence: string
  frame: number
  timePos: number
  playback: number
  /**
   * Its game action's state: ClassAcZodiac `+0x24` (RAFT), ClassAcBomba `+0x24` (BOMB),
   * ClassAcCepo `+0x24` (TRAP), acBarrilExpl `+0x2c` (BARREL_STATE); 0 for the decoy.
   */
  state: number
  /** Ticks counted in its state (ClassAcZodiac `+0x28`, ClassAcBomba `+0x18`). */
  ticks: number
  /** A bomb's `.RETARDO`; 0 for the others. */
  readonly delay: number
  /** A bomb leaves a hole when it explodes. */
  readonly crater: boolean
  /**
   * Its explosion: the impact type, how far it reaches and how hard. A bomb's is a bomb's (1) with
   * its `.RADIO` and `.POTENCIA`; a barrel's, BARREL_BLAST; 0 for the others.
   */
  readonly blast: { readonly type: number; readonly radius: number; readonly power: number }
  /**
   * The bomb or the barrel has exploded (the bomb's `+0x3c`, the barrel's `+0x40`; `bicho+0x228`
   * with 0x1000): it plays the explosion and can no longer be taken.
   */
  exploded: boolean
  /** Out of the world's lists (the explosion over): not drawn, not touched, not ticked. */
  removed: boolean
  /**
   * It has just left a container or been touched (ClassAcZodiac `+0x38`): a folded raft inflates
   * on its next tick. Cleared after every tick.
   */
  freed: boolean
  /**
   * The decoy is on (acSegnuelo `+0x28`): it is in one of the world's lists (FUN_006195e0, bit 4
   * of `entidad+0x38`) and its sound plays. MSG_SEGNUELO_ONOFF switches it; leaving a container
   * (dropped) switches it off.
   */
  on: boolean
  /**
   * The order its commando dropped it in (AuManejaSegnuelo, `+0x28` of its entry, from the
   * counter `+0x34`): the switch acts on the first one dropped. 0 while carried.
   */
  dropped: number
  /** The sound it plays in a loop, or null. */
  sound: AttachedSound | null
  /** Its seats, passengers and motor (the raft's); null: nobody gets into it. */
  craft: CraftState | null
  /** Its AcNidoMetralleta's gun, null without one. */
  nest: NestState | null
  /** AcPSTail's particles (the world makes them), null without one. */
  wake: WakeState | null
  /** Its acEscala, null if it is not a ladder. */
  ladder: LadderObject | null
  /** Its acExplotaVeh, null without one. */
  wreck: Wreck | null
  /**
   * Its side (`bicho+0x108`, FUN_00559320): its `.BANDO`; a vehicle's changes with the passengers
   * it takes (`CraftState.side`, CHIVABANDO).
   */
  side: 0 | 1 | 2
  /**
   * The raft's marks of this tick (ClassAcZodiac `+0x2c`, `+0x30`): an MSGA_IMPACTO came, and its
   * acPilotaje said MSGA_ULTIMO_PASAJERO_MUERTO. Cleared after its tick.
   */
  impacted: boolean
  lastPassengerDead: boolean
  /** The punctured raft sinks (ClassAcZodiac `+0x34`): its draw parameter goes down. */
  sinking: boolean
  /**
   * Its draw parameter (`bicho+0x21c`): 0, drawn whole; from 1 on, the rows of its figure from
   * that one down are blended 50 % with what is behind (the punctured raft sinking).
   */
  sinkRow: number
}

export function createObject(init: ObjectInit): WorldObject {
  const x = init.x ?? 0
  const y = init.y ?? 0
  const carried = init.holder !== null
  const raft = init.kind === 'raft'
  const kind = init.kind
  const actions = init.actions ?? [KIND_ACTION[init.kind]]
  return {
    id: init.id,
    name: init.name ?? init.id,
    kind: init.kind,
    macro: init.macro.toUpperCase(),
    masks: masksOf(actions),
    // Without its actions, the truck's acExplotaVeh is what blows it up.
    aimable: init.wreck != null || actions.some((a) => AIMABLE_ACTIONS.has(a.toUpperCase())),
    anim: init.anim,
    sequences: init.sequences ?? {},
    radius: init.radius ?? 10,
    height: init.height ?? 5,
    x,
    y,
    z: 0,
    prevX: x,
    prevY: y,
    prevZ: 0,
    angle: init.angle ?? 0,
    sector: -1,
    holder: init.holder,
    shown: !carried,
    sequence: KIND_SEQUENCE[kind],
    frame: 0,
    timePos: 0,
    // The trap's animation stands still while it is armed (`+0x74` = 0, INFERRED); the ladder's
    // on its first frame (rolled up) until it unrolls (FUN_00527710: speed 1, then 0).
    playback: kind === 'trap' || kind === 'ladder' ? 0 : 1,
    // ASSUMPTION: a raft on the map starts afloat, one in a container folded; a bomb still; a
    // trap armed (out of a container it would be).
    state: raft
      ? carried
        ? RAFT.folded
        : RAFT.afloat
      : kind === 'bomb'
        ? BOMB.still
        : kind === 'trap'
          ? TRAP.armed
          : kind === 'ladder'
            ? LADDER.none
            : 0,
    ticks: 0,
    delay: kind === 'bomb' ? (init.delay ?? DEFAULT_BOMB_DELAY) : 0,
    crater: init.crater ?? true,
    blast:
      kind === 'bomb'
        ? {
            type: IMPACT.bomb,
            radius: init.blastRadius ?? DEFAULT_BLAST.radius,
            power: init.blastPower ?? DEFAULT_BLAST.power,
          }
        : kind === 'barrel'
          ? BARREL_BLAST
          : { type: 0, radius: 0, power: 0 },
    exploded: false,
    removed: false,
    freed: false,
    on: false,
    dropped: 0,
    sound: null,
    craft: init.craft ? createCraft(init.craft, init.side ?? 0) : null,
    nest: init.nest ? createNest(init.nest, { x, y, z: 0, angle: init.angle ?? 0 }) : null,
    wake: null,
    ladder:
      kind === 'ladder' && init.ladder ? { params: init.ladder, wall: null, box: null } : null,
    wreck: init.wreck ? createWreck(init.id, init.wreck) : null,
    side: init.side ?? 0,
    impacted: false,
    lastPassengerDead: false,
    sinking: false,
    sinkRow: 0,
  }
}

/**
 * Where it can be put down (OURS, from the game's data): the raft only on water, as its motor is
 * MotorBalsa `.SOBREAGUA 1` (INFERRED: its simulator would refuse land); anything else on the
 * ground a walker can stand on.
 */
export const onWater = (o: WorldObject) => o.kind === 'raft'

/**
 * Whether putting it down checks the obstacles and the characters too: FUN_00559ed0's last
 * argument, 1 for ClassAUManejaItem's object (FUN_0042dc90, the physics' phases 0x18) and 0 for
 * the decoy (FUN_00431430, only the walls).
 */
export const solidWhenPut = (o: WorldObject) => o.kind === 'raft'

/**
 * On the map for whoever looks at it: not carried, shown, and not a bomb or a barrel that has
 * exploded (it is out of the world's lists).
 */
export const lying = (o: WorldObject) => o.holder === null && o.shown && !o.exploded

/** The game's name starts with `prefix` (FUN_00557c40 and FUN_0042e380 compare with strncmp). */
export const namedLike = (o: WorldObject, prefix: string) =>
  prefix.length > 0 && o.name.toUpperCase().startsWith(prefix.toUpperCase())

/** Starts one of its sequences, forwards (1) or backwards (−1) (ClassAcZodiac FUN_0053e410). */
export function playObject(o: WorldObject, name: string, playback: number): void {
  o.sequence = name
  o.playback = playback
  o.timePos = playback < 0 ? Math.abs(o.sequences[name]?.duration ?? 0) : 0
  setObjectFrame(o)
}

function setObjectFrame(o: WorldObject): void {
  const seq = o.sequences[o.sequence]
  o.frame = seq ? frameAt(o.timePos, seq.duration, seq.frames, seq.loop) : 0
}

/** How long its animation lasts, capped as FUN_0053e6b0 caps it (`+0x7c`, at most 40). */
function waitTicks(o: WorldObject): number {
  return Math.min(Math.trunc(Math.abs(o.sequences[o.sequence]?.duration ?? 0)), RAFT_WAIT_MAX)
}

/**
 * The object leaves a container (MSGA_SALIDADECONTENEDOR): the decoy goes off (FUN_005289d0); the
 * raft is freed (`+0x38`), and folded it will inflate; a bomb stops counting (FUN_004e4e60: counter
 * 0, its tick-tock off, still); the trap is armed (FUN_004f35d0: state 3, its animation stopped on
 * its first frame, open).
 */
export function leaveContainer(o: WorldObject): void {
  o.holder = null
  o.on = false
  o.freed = true
  if (o.kind === 'bomb') stopBomb(o)
  if (o.kind === 'trap') {
    o.state = TRAP.armed
    playObject(o, TRAP_SEQUENCE, 0)
  }
}

/**
 * The object goes into `holder`'s container (FUN_00559d60, MSGA_ENTRADAENCONTENEDOR): carried and
 * not drawn; the decoy's sound stops, the raft is folded (state 7), a bomb stops counting: picking
 * up a bomb that counts disarms it.
 */
export function enterContainer(o: WorldObject, holder: string): void {
  o.holder = holder
  o.shown = false
  o.sound = null
  if (o.kind === 'raft') o.state = RAFT.folded
  // OURS: drawn whole again (nothing seen resets `bicho+0x21c`).
  o.sinking = false
  o.sinkRow = 0
  // MSGA_ENTRADAENCONTENEDOR unblocks its acPilotaje (FUN_0051de00).
  if (o.craft) o.craft.blocked = false
  if (o.craft) parkCraft(o.craft)
  if (o.kind === 'bomb') stopBomb(o)
}

/** ClassAcBomba in or out of a container: counter 0, the tick-tock off, still. */
function stopBomb(o: WorldObject): void {
  o.ticks = 0
  o.sound = null
  o.state = BOMB.still
}

/**
 * MSG_MANIPULA_BOMBA (FUN_004e4e60), what AuManejaBomba sends a time bomb it has just put down.
 * Not exploded: still (or with its delay already run out), it starts counting from 0, and its
 * tick-tock sounds on it if the delay is not 0; counting, it stops (nobody sends it then in
 * MAPA0001). It also goes into one of the world's lists (FUN_006195e0): nothing to do here.
 */
export function handleBomb(o: WorldObject): void {
  if (o.kind !== 'bomb' || o.exploded) return
  if (o.state !== BOMB.counting || o.ticks >= o.delay) {
    o.state = BOMB.counting
    o.ticks = 0
  } else o.state = BOMB.still
}

/**
 * MSGA_IMPACTO on a bomb that has not exploded (FUN_004e4e60): counting (state 2), its counter at
 * its delay: it explodes on its next tick, a chain. Returns whether it took it.
 */
export function impactBomb(o: WorldObject): boolean {
  if (o.kind !== 'bomb' || o.exploded) return false
  o.state = BOMB.counting
  o.ticks = o.delay
  return true
}

/**
 * acBarrilExpl's MSGA_IMPACTO (FUN_004e3ed0): a barrel not hit before (`+0x30`) and an impact of a
 * type that explodes it (`explodesBarrel`): hit, it explodes on its tick (FUN_004e4440). A
 * MSGA_IMPACTO_SALVAJE would explode it whatever the type; nothing sends one yet. Returns whether
 * it took it.
 */
export function impactBarrel(o: WorldObject, type: number): boolean {
  if (o.kind !== 'barrel' || o.exploded || o.state !== BARREL_STATE.still) return false
  if (!explodesBarrel(type)) return false
  o.state = BARREL_STATE.hit
  return true
}

/**
 * MSGA_COLISION_DINAMICA on an armed trap (FUN_004f35d0): it springs (state 4) and PILLAR plays
 * forwards (`+0x74` = 1): it shuts. Returns whether it sprang. The MSGA_IMPACTO it sends whoever
 * stepped on it is the world's to deal with.
 */
export function springTrap(o: WorldObject): boolean {
  if (o.kind !== 'trap' || o.state !== TRAP.armed) return false
  o.state = TRAP.sprung
  playObject(o, TRAP_SEQUENCE, 1)
  return true
}

/**
 * MSGA_OBJETO_RECOGER, a commando asks the raft to be picked up (FUN_0053de80). Afloat and with
 * nobody on board, it starts folding and says not yet; folded, yes; punctured, it is folded at
 * once (7, with no animation) and says yes. Anything else says no.
 */
export function askToPickUp(o: WorldObject): boolean {
  if (o.kind !== 'raft') return false
  if (o.state === RAFT.afloat) {
    if (o.craft && occupied(o.craft) > 0) return false
    o.state = RAFT.fold
    return false
  }
  if (o.state === RAFT.punctured) o.state = RAFT.folded
  return o.state === RAFT.folded
}

/**
 * The raft punctured (FUN_0053e540(8)): state 8, sinking (`+0x34`), PINCHAR forwards, and
 * MSGA_ESTOY_PINCHADA blocks its acPilotaje (`+0x48`): nobody gets in.
 */
function puncture(o: WorldObject): void {
  o.state = RAFT.punctured
  o.ticks = 0
  o.sinking = true
  playObject(o, RAFT_SEQUENCE.punctured, 1)
  if (o.craft) o.craft.blocked = true
}

/** What happened to an object in its tick, for the world to answer: a bomb or a barrel exploded. */
export type ObjectEvent = 'exploded' | null

/**
 * One tick of the object, after the characters. Carried, it goes with its holder. A barrel runs
 * acBarrilExpl's tick (FUN_004e4440, `barrelTick`). A decoy on the map and on plays its sound
 * (ClassAcSegnuelo's tick FUN_00528700 keeps it on the decoy). A trap plays PILLAR at its speed
 * (still while armed). A bomb runs ClassAcBomba's tick (FUN_004e55b0, `bombTick`). The raft
 * runs ClassAcZodiac's tick (FUN_0053e790), by its state:
 * - 7, folded: freed (it left a container), it inflates: INFLAR forwards; 4.
 * - 4, inflating: once INFLAR is over (FUN_0053e6b0, at most 40 ticks), afloat (ANDAR); 3.
 * - 5, asked to fold: INFLAR backwards; 6. With somebody on board, back to 3.
 * - 6, folding: once INFLAR is over, folded; 7.
 * - 3, afloat: with MSGA_ULTIMO_PASAJERO_MUERTO, or an impact with nobody on board (FUN_0053de20),
 *   it is punctured (`puncture`); 8.
 * - 8, punctured (FUN_0053e6e0): sinking on deep water (its sector of type 3, `deep`), its draw
 *   parameter goes to RAFT_SINK_ROW and then down one a tick to 1 (`+0x28` never reaches PINCHAR's
 *   length in this state, so it goes on). Touched (`freed`), it is afloat again: ANDAR, still
 *   (speed 0), and still blocked and drawn as it was.
 * Its marks of the tick (`impacted`, `lastPassengerDead`) are cleared after it.
 */
export function stepObject(o: WorldObject, holder: Body | null, deep = false): ObjectEvent {
  if (o.removed) return null
  if (holder) {
    o.x = holder.x
    o.y = holder.y
    o.z = holder.z
    o.sector = -1
  }
  let event: ObjectEvent = null
  if (o.kind === 'decoy') {
    o.sound = o.on && o.holder === null ? DECOY_SOUND : null
  } else if (o.kind === 'bomb') {
    event = bombTick(o)
  } else if (o.kind === 'barrel') {
    event = barrelTick(o)
  } else if (o.kind === 'trap' || o.kind === 'nest' || o.kind === 'ladder') {
    o.timePos += o.playback
    setObjectFrame(o)
  } else if (o.kind === 'raft') {
    o.timePos += o.playback
    setObjectFrame(o)
    switch (o.state) {
      case RAFT.folded:
        if (o.freed) {
          o.state = RAFT.inflating
          o.ticks = 0
          playObject(o, RAFT_SEQUENCE.inflate, 1)
        }
        break
      case RAFT.inflating:
        if (++o.ticks >= waitTicks(o)) {
          o.ticks = 0
          o.state = RAFT.afloat
          playObject(o, RAFT_SEQUENCE.afloat, 1)
        }
        break
      case RAFT.fold:
        if (o.craft && occupied(o.craft) > 0) {
          o.state = RAFT.afloat
          break
        }
        o.state = RAFT.folding
        o.ticks = 0
        playObject(o, RAFT_SEQUENCE.inflate, -1)
        break
      case RAFT.folding:
        if (++o.ticks >= waitTicks(o)) {
          o.ticks = 0
          o.state = RAFT.folded
        }
        break
      case RAFT.afloat:
        if (o.lastPassengerDead || (o.impacted && (!o.craft || occupied(o.craft) === 0)))
          puncture(o)
        break
      case RAFT.punctured:
        if (o.sinking && deep) {
          if (o.sinkRow === 0) o.sinkRow = RAFT_SINK_ROW
          if (o.sinkRow > 1) o.sinkRow--
        }
        if (o.freed) {
          o.state = RAFT.afloat
          o.ticks = 0
          playObject(o, RAFT_SEQUENCE.afloat, 0)
        }
        break
    }
    o.impacted = false
    o.lastPassengerDead = false
  }
  o.freed = false
  return event
}

/**
 * ClassAcBomba's tick (FUN_004e55b0). Exploded, it plays EXPLOSION1 and, once it is over
 * (FUN_00553d00), leaves the world's lists: removed. Counting, the counter goes up (the clock of
 * `.RELOJ`, FUN_00592930, is not modelled) and, at the delay, the tick-tock stops and it explodes
 * (FUN_004e5480): drawn with EXPLOS1 from now on. Its tick-tock (TKTK) sounds while it counts on
 * the map, if the delay is not 0.
 */
function bombTick(o: WorldObject): ObjectEvent {
  if (o.exploded) return explosionPlays(o)
  if (o.state !== BOMB.counting || o.holder !== null) {
    o.sound = null
    return null
  }
  if (++o.ticks < o.delay) {
    o.sound = o.delay > 0 ? TICKTOCK_SOUND : null
    return null
  }
  o.sound = null
  return explode(o)
}

/**
 * acBarrilExpl's tick (FUN_004e4440): hit (state 1), it explodes (FUN_004e42f0: EXPLOS1, `+0x40`,
 * out of the world's lists); then, once EXPLOSION1 is over (FUN_004e37f0), it is hidden: removed.
 */
function barrelTick(o: WorldObject): ObjectEvent {
  if (o.exploded) return explosionPlays(o)
  if (o.state !== BARREL_STATE.hit || o.holder !== null) return null
  o.state = BARREL_STATE.still
  return explode(o)
}

/** It explodes: drawn with EXPLOS1 from now on, playing EXPLOSION1. */
function explode(o: WorldObject): ObjectEvent {
  o.exploded = true
  o.anim = EXPLOSION.anim
  playObject(o, EXPLOSION.sequence, 1)
  return 'exploded'
}

/** Its explosion plays; once it is over (FUN_00553d00), it leaves the world: removed. */
function explosionPlays(o: WorldObject): ObjectEvent {
  o.timePos += 1
  setObjectFrame(o)
  const seq = o.sequences[o.sequence]
  if (!seq || finished(seq, 0, o.timePos)) o.removed = true
  return null
}

/**
 * FUN_0055aca0: `body` can take `object` with the hand. The gap between the two cylinders is at
 * most HAND_REACH, and they are less than 1 apart in height (INFERRED: what the second value of
 * FUN_00616ee0 measures has not been read).
 */
export function inReach(body: Body, object: Body): boolean {
  const gap = Math.hypot(object.x - body.x, object.y - body.y) - body.radius - object.radius
  const below = object.z - (body.z + body.height)
  const above = body.z - (object.z + object.height)
  return gap <= HAND_REACH && Math.max(below, above) < 1
}

/**
 * Where an object goes when `body` puts it down at `angle` (FUN_00559ed0): just in front, the two
 * volumes 1 apart (the radii plus 1 from the centre).
 */
export function dropPoint(body: Body, object: Body, angle: number): [number, number] {
  const d = body.radius + object.radius + 1
  const a = (angle * Math.PI) / 180
  return [body.x + Math.cos(a) * d, body.y + Math.sin(a) * d]
}

/** The tries of FUN_00431430 (the decoy): from straight ahead, every 22.5° clockwise. */
export const DROP_ANGLES = Array.from({ length: 16 }, (_, k) => k * 22.5)

/**
 * MSGA_ESCALA_SET_ESCALABLE (FUN_00527450), at the start: the ladder finds its wall
 * (`ladderWall`, from its `.PUNTOALTO` to its `.PUNTOBAJO`) and stands at its foot, rolled up
 * (state 4), with a body of LADDER_RADIUS and LADDER_HEIGHT_SCALE times the wall's height
 * (`bicho+0x54`, `+0x58`); without a wall it stays where it is, in state 5 (nobody climbs it).
 * Then `.DESENRROLLADA` unrolls it (`unrollLadder`). Its sector is the one there at its height.
 */
export function placeLadder(o: WorldObject, wall: LadderWall | null, sector: number): void {
  const ladder = o.ladder
  if (!ladder) return
  ladder.wall = wall
  ladder.box = null
  o.state = LADDER.none
  if (!wall) return
  o.x = o.prevX = wall.x
  o.y = o.prevY = wall.y
  o.z = o.prevZ = wall.z
  o.sector = sector
  o.radius = LADDER_RADIUS
  o.height = wall.height * LADDER_HEIGHT_SCALE
  o.state = LADDER.rolled
  if (ladder.params.unrolled) unrollLadder(o)
}

/**
 * FUN_00527170: a ladder rolled up (state 4) on a wall taller than 10 unrolls: ESCALERA plays
 * forwards once (`+0x1e0` = 1; its frames slide it down the wall) and stays on its last frame, and
 * from now on a tap takes it by the box of the hanging ladder (`ladderBox`). It can be climbed at
 * once: state 2 (the count of state 0, `+0x48` and `+0x50`, is never used). Returns whether it
 * unrolled.
 */
export function unrollLadder(o: WorldObject): boolean {
  const ladder = o.ladder
  const wall = ladder?.wall
  if (!ladder || !wall || o.state !== LADDER.rolled || !(wall.height > 10)) return false
  ladder.box = ladderBox(wall)
  o.state = LADDER.unrolled
  playObject(o, LADDER_SEQUENCE, 1)
  return true
}
