<script setup lang="ts">
import { ref } from 'vue'

import {
  SIM_SPEEDS,
  type DebugLayer,
  type MissionReport,
  type MoveMode,
  type ShotReport,
  type VerbOutcome,
  type WeaponState,
} from '@/bridge/bus'
import { useDebugStore } from '@/stores/debug'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'

const debug = useDebugStore()
const game = useGameStore()
const ui = useUiStore()
const open = ref(false)

const LABELS: Record<DebugLayer, string> = {
  volOutlines: 'Contornos VOL',
  secNavmesh: 'Navmesh SEC',
  choqObstacles: 'Obstáculos CHOQ',
  hiddenTiles: 'Tiles ocultos (-)',
  tilePicker: 'Info de tile al tocar',
  entities: 'Entidades',
  entityMarkers: 'Marcadores de entidad (.XYZ)',
  navRoute: 'Ruta y sectores del comando',
  footprints: 'Pisadas en la nieve',
  water: 'Agua animada',
  noises: 'Ruidos y quién los oye',
}
const layers = Object.keys(LABELS) as DebugLayer[]

/** The 8 directions of the ANMs: 0 east, clockwise on screen. */
const DIRECTIONS = ['E', 'SE', 'S (cámara)', 'SO', 'O', 'NO', 'N (espaldas)', 'NE']

const MODES: Record<MoveMode, string> = { walk: 'andar', run: 'correr', crawl: 'arrastrarse' }

const OUTCOMES: Record<VerbOutcome, string> = {
  running: 'en curso',
  held: 'activo hasta otra orden',
  done: 'hecho',
  pending: 'pendiente (sin efecto aún)',
  NM: 'fallo NM',
  IM: 'fallo IM',
}

/** ClassAUDisparar's states, as the panel names them. */
const WEAPON: Record<WeaponState, string> = {
  drawing: 'desenfundando',
  out: 'con el arma fuera',
  aiming: 'apuntando',
  burst: 'ráfaga',
  cooling: 'enfriando',
}

/** How a shot went. */
const SHOTS: Record<ShotReport['outcome'], string> = {
  hit: 'alcanzado',
  miss: 'fallo',
  burst: 'ráfaga',
  range: 'sin tiro: fuera de alcance',
  line: 'sin tiro: sin línea',
}

/** The ends of the mission and its warnings (docs/motor/mision.md §4). */
const MISSION_RESULTS: Record<MissionReport['result'], string> = {
  won: 'victoria',
  lost: 'derrota',
  warning: 'aviso',
}
const MISSION_CODES: Record<MissionReport['code'], string> = {
  1: 'misión cumplida',
  2: 'todo hecho, pero falta alguien',
  3: 'todos en la huida, quedan objetivos',
  4: 'han muerto todos',
  5: 'sin vehículo, quedan objetivos',
  6: 'sin vehículo',
  7: 'objetivos cumplidos sin vehículo',
  8: 'ha muerto un comando',
}

/** The brain's states and events, with the game's names (FUN_004db7e0). */
const BRAIN_STATES: Record<number, string> = {
  3: 'inicializando',
  4: 'patrullando',
  6: 'girando',
  7: 'con objetivos',
  8: 'escaneando',
  9: 'escaneando media vuelta',
  0xa: 'escaneando andando',
  0xc: 'escaneando cuatro lados',
  0xf: 'disparando',
  0x10: 'disparando al suelo',
  0x11: 'buscando pisadas',
  0x12: 'volviendo a la patrulla',
  0x13: 'muerto',
}
const BRAIN_EVENTS: Record<number, string> = {
  0: 'ninguno',
  1: 'charlatán',
  2: 'pisada',
  3: 'cadáver',
  4: 'sonido',
  5: 'alemán atacando',
  6: 'casa con aliado',
  7: 'enemigo',
}
const SIGHT: Record<string, string> = {
  ok: 'lo ve',
  mask: 'máscara',
  range: 'lejos',
  angle: 'fuera del cono',
  line: 'tapado',
  hidden: 'camuflado',
}
const GUN_MODES = ['enfundada', 'apuntando', 'disparando']

/** acMuerte's states, as the panel names them. */
const DEATH: Record<string, string> = {
  dying: 'herido de muerte',
  falling: 'cayendo',
  dead: 'muerto',
  body: 'cuerpo',
}

const SECTOR_TYPES: Record<string, string> = {
  ground: 'tierra',
  shallowWater: 'agua poco profunda',
  snowOrSand: 'nieve o arena',
  deepWater: 'agua profunda',
  conveyor: 'cinta',
}

function onDirection(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  debug.setEntityDirection(value === '' ? null : Number(value))
}
</script>

<template>
  <div class="debug-panel">
    <button
      type="button"
      class="toggle"
      :aria-expanded="open"
      aria-controls="debug-layers"
      title="Capas de depuración"
      @click="open = !open"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5" />
      </svg>
      <span class="sr-only">Capas de depuración</span>
    </button>

    <div v-if="debug.mapStatus !== 'loaded'" class="status" role="status">
      {{ debug.mapStatus === 'loading' ? 'Cargando mapa…' : `Error: ${debug.mapError}` }}
    </div>

    <ul v-show="open" id="debug-layers" class="layers">
      <li v-for="layer in layers" :key="layer">
        <label>
          <input
            type="checkbox"
            :checked="debug.layers[layer]"
            @change="debug.setLayer(layer, ($event.target as HTMLInputElement).checked)"
          />
          {{ LABELS[layer] }}
        </label>
      </li>
      <li v-if="game.sim" class="sim">
        <div class="sim-controls">
          <button type="button" :aria-pressed="ui.isPaused" @click="ui.togglePause()">
            {{ ui.isPaused ? 'Reanudar' : 'Pausa' }}
          </button>
          <button type="button" :disabled="!ui.isPaused" @click="game.step()">+1 tick</button>
          <select
            :value="game.simSpeed"
            aria-label="Velocidad de la simulación"
            @change="game.setSimSpeed(Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="speed in SIM_SPEEDS" :key="speed" :value="speed">×{{ speed }}</option>
          </select>
        </div>
        <dl class="sim-info">
          <dt>Tick</dt>
          <dd>{{ game.sim.tick }} ({{ game.sim.ticksPerSecond }}/s)</dd>
          <template v-if="game.sim.lastShot">
            <dt>Último tiro</dt>
            <dd>
              {{ game.sim.lastShot.shooter }} → {{ game.sim.lastShot.target ?? 'suelo' }} ·
              {{ SHOTS[game.sim.lastShot.outcome] }} · tick {{ game.sim.lastShot.tick }}
            </dd>
          </template>
          <dt>Alarma</dt>
          <dd>{{ game.alarm ? 'encendida' : 'apagada' }}</dd>
          <template v-if="game.sim.lastCode">
            <dt>Último código</dt>
            <dd>
              {{ game.sim.lastCode.code }} de {{ game.sim.lastCode.from ?? '—' }} ·
              {{ game.sim.lastCode.alarm ? 'con sirena' : 'sin sirena' }} · tick
              {{ game.sim.lastCode.tick }}
            </dd>
          </template>
          <template v-if="game.objectives.length">
            <dt>Objetivos</dt>
            <dd>
              {{ game.objectives.map((o) => `${o.name} ${o.met ? 'cumplido' : '—'}`).join(' · ') }}
            </dd>
          </template>
          <template v-if="game.mission">
            <dt>Misión</dt>
            <dd>
              {{ MISSION_RESULTS[game.mission.result] }} {{ game.mission.code }}:
              {{ MISSION_CODES[game.mission.code] }} · tick {{ game.mission.score.ticks }} · energía
              −{{ game.mission.score.lost }} · tiempo {{ game.mission.stars.time }}, daños
              {{ game.mission.stars.damage }}
            </dd>
          </template>
        </dl>
      </li>
      <li v-if="game.unit" class="sim">
        <dl class="sim-info">
          <dt>Modo</dt>
          <dd>{{ MODES[game.unit.mode] }}{{ game.unit.moving ? '' : ' (parado)' }}</dd>
          <dt>Velocidad</dt>
          <dd>{{ game.unit.speed.toFixed(1) }} u/s</dd>
          <dt>Sector</dt>
          <dd>
            {{ game.unit.sector }}
            {{
              game.unit.sectorType
                ? `· ${SECTOR_TYPES[game.unit.sectorType] ?? game.unit.sectorType}`
                : ''
            }}
          </dd>
          <dt>Ruta</dt>
          <dd>{{ game.unit.routeSectors }} sectores</dd>
          <dt>XYZ</dt>
          <dd>{{ game.unit.position.map((v) => Math.round(v)).join(' ') }}</dd>
          <template v-if="game.unit.weapon">
            <dt>Pistola</dt>
            <dd>{{ WEAPON[game.unit.weapon] }}</dd>
          </template>
          <template v-if="game.unit.carrying">
            <dt>A cuestas</dt>
            <dd>{{ game.unit.carrying }}</dd>
          </template>
          <template v-if="game.unit.verb">
            <dt>Verbo</dt>
            <dd>
              {{ game.unit.verb.verb }}
              <template v-if="game.unit.verb.target">
                → {{ game.unit.verb.target.map((v) => Math.round(v)).join(' ')
                }}{{ game.unit.verb.targetUnit ? ` (${game.unit.verb.targetUnit})` : '' }}
              </template>
              · {{ OUTCOMES[game.unit.verb.outcome] }} · tick {{ game.unit.verb.tick }}
            </dd>
          </template>
        </dl>
      </li>
      <li v-if="game.watched" class="sim">
        <dl class="sim-info">
          <dt>Vigilado</dt>
          <dd>
            {{ game.watched.token }} · energía {{ game.watched.energy }}
            {{ game.watched.death ? `· ${DEATH[game.watched.death] ?? game.watched.death}` : '' }}
          </dd>
          <template v-if="game.watched.brain">
            <dt>Cerebro</dt>
            <dd>
              {{ game.watched.brain.state.toString(16) }} ·
              {{ BRAIN_STATES[game.watched.brain.state] ?? '' }} · evento
              {{ BRAIN_EVENTS[game.watched.brain.event] ?? game.watched.brain.event }}
            </dd>
            <dt>Alerta</dt>
            <dd>{{ game.watched.brain.alert }} / NERV {{ game.watched.brain.nerv }}</dd>
          </template>
          <dt>Ve</dt>
          <dd>{{ game.watched.sees.join(', ') || '—' }}</dd>
          <template v-if="game.watched.commandos.length">
            <dt>Comandos</dt>
            <dd>
              {{
                game.watched.commandos
                  .map((c) => `${c.token} ${SIGHT[c.result] ?? c.result}`)
                  .join(' · ')
              }}
            </dd>
          </template>
          <template v-if="game.watched.gun">
            <dt>Arma</dt>
            <dd>
              {{ GUN_MODES[game.watched.gun.mode] ?? game.watched.gun.mode }} · fase
              {{ game.watched.gun.phase }} · recarga {{ game.watched.gun.count }}
            </dd>
          </template>
        </dl>
      </li>
      <li>
        <label>
          Dirección
          <select :value="debug.entityDirection ?? ''" @change="onDirection">
            <option value="">Según .ANGULO</option>
            <option v-for="(name, dir) in DIRECTIONS" :key="dir" :value="dir">
              {{ dir }} · {{ name }}
            </option>
          </select>
        </label>
      </li>
    </ul>

    <dl v-if="debug.layers.tilePicker && debug.pickedTile" class="tile-info">
      <dt>Sprite</dt>
      <dd>{{ debug.pickedTile.sprite }}</dd>
      <dt>Polígono</dt>
      <dd>{{ debug.pickedTile.polyName }}</dd>
      <dt>Destino</dt>
      <dd>
        {{ debug.pickedTile.x }},{{ debug.pickedTile.y }} · {{ debug.pickedTile.width }}×{{
          debug.pickedTile.height
        }}
      </dd>
      <dt>Recorte</dt>
      <dd>{{ debug.pickedTile.offsetX }},{{ debug.pickedTile.offsetY }}</dd>
      <dt>TRANSF</dt>
      <dd>"{{ debug.pickedTile.transform }}"</dd>
    </dl>

    <dl v-if="debug.layers.entityMarkers && debug.pickedEntity" class="tile-info">
      <dt>Token</dt>
      <dd>{{ debug.pickedEntity.token }}</dd>
      <dt>Clase</dt>
      <dd>
        {{ debug.pickedEntity.class
        }}{{ debug.pickedEntity.macro ? ` · ${debug.pickedEntity.macro}.MAC` : '' }}
      </dd>
      <dt>Bando</dt>
      <dd>{{ debug.pickedEntity.side ?? '—' }}</dd>
      <dt>.XYZ</dt>
      <dd>
        {{ debug.pickedEntity.position.map((v) => Math.round(v)).join(' ') }}
        <template v-if="debug.pickedEntity.positionAssumed"> (supuesta)</template>
      </dd>
      <dt>Ángulo</dt>
      <dd>{{ Math.round(debug.pickedEntity.angle) }}° ({{ debug.pickedEntity.angleSource }})</dd>
      <dt>Radio</dt>
      <dd>{{ debug.pickedEntity.collisionRadius }}</dd>
      <template v-for="g in debug.pickedEntity.graphics" :key="g.anim">
        <dt>{{ g.anim }}</dt>
        <dd>{{ g.sequence }} · dir {{ g.dir }}/{{ g.directions }}</dd>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.debug-panel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-height: 100%;
  overflow: auto;
  font-size: 14px;
}

.toggle,
.layers,
.tile-info {
  pointer-events: auto;
  border: 1px solid rgb(255 255 255 / 0.25);
  border-radius: 10px;
  background: rgb(0 0 0 / 0.6);
  color: #fff;
}

.toggle {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  cursor: pointer;
}

.toggle[aria-expanded='true'] {
  background: rgb(0 0 0 / 0.8);
  border-color: rgb(255 255 255 / 0.6);
}

.toggle:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
}

.status {
  padding: 4px 8px;
  border-radius: 6px;
  background: rgb(0 0 0 / 0.6);
}

.layers {
  margin: 0;
  padding: 4px 0;
  list-style: none;
}

label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 0 14px;
  cursor: pointer;
}

input {
  width: 18px;
  height: 18px;
  margin: 0;
}

select {
  min-height: 32px;
  font: inherit;
}

.sim {
  padding: 6px 14px;
  border-top: 1px solid rgb(255 255 255 / 0.2);
}

.sim-controls {
  display: flex;
  gap: 6px;
}

.sim-controls button {
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid rgb(255 255 255 / 0.35);
  border-radius: 8px;
  background: rgb(255 255 255 / 0.1);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.sim-controls button:disabled {
  opacity: 0.4;
  cursor: default;
}

.sim-info {
  display: grid;
  grid-template-columns: auto auto;
  gap: 2px 10px;
  margin: 8px 0 0;
  font-variant-numeric: tabular-nums;
}

.tile-info {
  display: grid;
  grid-template-columns: auto auto;
  gap: 2px 10px;
  margin: 0;
  padding: 8px 12px;
  font-variant-numeric: tabular-nums;
}

dt {
  opacity: 0.7;
}

dd {
  margin: 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
