// The objects the commandos carry, put down and pick up (docs/motor/objetos.md): the decoy, which
// the green beret drops and switches on and off, and the raft, which the marine deploys and folds.
// Each kind keeps the state of its game action (ClassAcSegnuelo, ClassAcZodiac), plays its own
// animation and answers the messages a commando sends it. Pure: the world owns them and moves them.

import { frameAt, type SequenceInfo } from './animation'

/**
 * What an object is, from the action of its macro: `acSegnuelo` (the decoy, SEGNUELO) or
 * `acZodiac` (the raft, ZODIAC). The hand hands it over by this (FUN_00424ea0: bit 4 a decoy,
 * bit 2 the raft, of `elemento+0x238`).
 */
export type ObjectKind = 'decoy' | 'raft'

/** The kind an entity's actions make it, or null: not an object the world models. */
export function objectKind(actions: readonly string[]): ObjectKind | null {
  const has = (name: string) => actions.some((a) => a.toUpperCase() === name)
  if (has('ACSEGNUELO')) return 'decoy'
  if (has('ACZODIAC')) return 'raft'
  return null
}

/**
 * The decoy's sequence on the ground. SEGNUELO.ANM starts with DEJASEGNUELO, which chains at
 * once (no duration) to SEGNUELO.
 */
export const DECOY_SEQUENCE = 'SEGNUELO'
/** ClassAcSegnuelo's sound while it is on (SEGNUELO.WAV, `DCOY` in the table at 0x770c00). */
export const DECOY_SOUND = 'DCOY'

/** BARCA.ANM: the raft afloat, and inflating (forwards) or folding (backwards). */
export const RAFT_SEQUENCE = { afloat: 'ANDAR', inflate: 'INFLAR' } as const
/** FUN_0053e6b0 waits for the animation, but never more than this many ticks. */
const RAFT_WAIT_MAX = 40

/**
 * ClassAcZodiac's states (`+0x24`, its tick FUN_0053e790): 3 afloat; 4 inflating; 5 asked to
 * fold; 6 folding; 7 folded (in a container, or on the map before it goes in or out).
 */
export const RAFT = { afloat: 3, inflating: 4, fold: 5, folding: 6, folded: 7 } as const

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
}

export interface WorldObject extends Body {
  readonly id: string
  readonly name: string
  readonly kind: ObjectKind
  readonly macro: string
  readonly anim: string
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
  /** Its game action's state (ClassAcZodiac `+0x24`, RAFT); 0 for the decoy. */
  state: number
  /** Ticks counted in its state (ClassAcZodiac `+0x28`). */
  ticks: number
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
  /** The sound it plays in a loop, by its code (EFFECTS), or null. */
  sound: string | null
}

export function createObject(init: ObjectInit): WorldObject {
  const x = init.x ?? 0
  const y = init.y ?? 0
  const carried = init.holder !== null
  const raft = init.kind === 'raft'
  return {
    id: init.id,
    name: init.name ?? init.id,
    kind: init.kind,
    macro: init.macro.toUpperCase(),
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
    sequence: raft ? RAFT_SEQUENCE.afloat : DECOY_SEQUENCE,
    frame: 0,
    timePos: 0,
    playback: 1,
    // ASSUMPTION: a raft on the map starts afloat, one in a container folded.
    state: raft ? (carried ? RAFT.folded : RAFT.afloat) : 0,
    ticks: 0,
    freed: false,
    on: false,
    dropped: 0,
    sound: null,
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
 * raft is freed (`+0x38`), and folded it will inflate.
 */
export function leaveContainer(o: WorldObject): void {
  o.holder = null
  o.on = false
  o.freed = true
}

/**
 * The object goes into `holder`'s container (FUN_00559d60, MSGA_ENTRADAENCONTENEDOR): carried and
 * not drawn; the decoy's sound stops, the raft is folded (state 7).
 */
export function enterContainer(o: WorldObject, holder: string): void {
  o.holder = holder
  o.shown = false
  o.sound = null
  if (o.kind === 'raft') o.state = RAFT.folded
}

/**
 * MSGA_OBJETO_RECOGER, a commando asks the raft to be picked up (FUN_0053de80). Afloat (and with
 * nobody on board: always, as nobody boards yet), it starts folding and says not yet; folded, yes.
 * Anything else says no.
 */
export function askToPickUp(o: WorldObject): boolean {
  if (o.kind !== 'raft') return false
  if (o.state === RAFT.afloat) {
    o.state = RAFT.fold
    return false
  }
  return o.state === RAFT.folded
}

/**
 * One tick of the object, after the characters. Carried, it goes with its holder. A decoy on the
 * map and on plays its sound (ClassAcSegnuelo's tick FUN_00528700 keeps it on the decoy). The raft
 * runs ClassAcZodiac's tick (FUN_0053e790), by its state:
 * - 7, folded: freed (it left a container), it inflates: INFLAR forwards; 4.
 * - 4, inflating: once INFLAR is over (FUN_0053e6b0, at most 40 ticks), afloat (ANDAR); 3.
 * - 5, asked to fold: INFLAR backwards; 6. (With somebody on board it would go back to 3.)
 * - 6, folding: once INFLAR is over, folded; 7.
 */
export function stepObject(o: WorldObject, holder: Body | null): void {
  if (holder) {
    o.x = holder.x
    o.y = holder.y
    o.z = holder.z
    o.sector = -1
  }
  if (o.kind === 'decoy') {
    o.sound = o.on && o.holder === null ? DECOY_SOUND : null
  } else {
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
    }
  }
  o.freed = false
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
