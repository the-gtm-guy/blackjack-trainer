/**
 * Casino cues synthesized in the browser with the Web Audio API.
 *
 * Nothing is downloaded and no audio files ship with the app: each cue is a handful of
 * oscillators and one short noise burst, so the whole kit costs a few hundred bytes and the
 * offline cache stays free of media. Every entry point degrades to a no-op where Web Audio is
 * missing (tests, SSR, old browsers), and the engine builds its context lazily so importing
 * the app never opens an audio device on its own.
 *
 * Browsers refuse to start audio outside a user gesture, so the app calls `unlock()` from the
 * first pointer or key event; `play()` also resumes a context a browser left suspended.
 */

export type Cue = 'deal' | 'chip' | 'win' | 'blackjack' | 'lose'

export interface SoundPrefs {
  readonly muted: boolean
}

export const SOUND_STORAGE_KEY = 'blackjack-trainer:sound:v1'
export const DEFAULT_SOUND_PREFS: SoundPrefs = { muted: false }

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Anything that is not an explicit `muted: true` means sound is on. */
export function sanitizeSoundPrefs(raw: unknown): SoundPrefs {
  return { muted: isRecord(raw) && raw.muted === true }
}

/** Never throws: storage can be missing, blocked or hold invalid JSON. */
export function loadSoundPrefs(storage: Reader | null | undefined = defaultStorage()): SoundPrefs {
  if (!storage) return DEFAULT_SOUND_PREFS
  try {
    const text = storage.getItem(SOUND_STORAGE_KEY)
    return text ? sanitizeSoundPrefs(JSON.parse(text)) : DEFAULT_SOUND_PREFS
  } catch { return DEFAULT_SOUND_PREFS }
}

/** Returns false when the write failed. */
export function saveSoundPrefs(prefs: SoundPrefs, storage: Writer | null | undefined = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(SOUND_STORAGE_KEY, JSON.stringify({ muted: prefs.muted === true }))
    return true
  } catch { return false }
}

function defaultStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

/* -------------------------------------------------------------------------- *
 * The slice of Web Audio this module uses, typed structurally so a test can
 * hand in a recorder instead of a real AudioContext.
 * -------------------------------------------------------------------------- */

export interface ParamLike {
  value: number
  setValueAtTime(value: number, startTime: number): unknown
  linearRampToValueAtTime(value: number, endTime: number): unknown
  exponentialRampToValueAtTime(value: number, endTime: number): unknown
}

export interface NodeLike {
  connect(target: NodeLike): unknown
}

export interface GainLike extends NodeLike {
  readonly gain: ParamLike
}

export interface FilterLike extends NodeLike {
  type: string
  readonly frequency: ParamLike
  readonly Q: ParamLike
}

export interface OscillatorLike extends NodeLike {
  type: string
  readonly frequency: ParamLike
  start(when?: number): unknown
  stop(when?: number): unknown
}

export interface SourceLike extends NodeLike {
  buffer: unknown
  start(when?: number): unknown
  stop(when?: number): unknown
}

export interface ContextLike {
  readonly state: string
  readonly currentTime: number
  readonly sampleRate: number
  readonly destination: NodeLike
  resume(): Promise<unknown>
  createGain(): GainLike
  createBiquadFilter(): FilterLike
  createOscillator(): OscillatorLike
  createBufferSource(): SourceLike
  createBuffer(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): Float32Array }
}

interface AudioContextConstructor { new (): unknown }

function defaultContext(): ContextLike | null {
  try {
    const scope = globalThis as {
      AudioContext?: AudioContextConstructor
      webkitAudioContext?: AudioContextConstructor
    }
    const Ctor = scope.AudioContext ?? scope.webkitAudioContext
    return Ctor ? new Ctor() as ContextLike : null
  } catch { return null }
}

/* -------------------------------------------------------------------------- *
 * Voices
 * -------------------------------------------------------------------------- */

const NOISE_SECONDS = 0.4

/** One noise buffer per context, reused by every cue that needs a transient. */
const noiseCache = new WeakMap<object, unknown>()

function noise(ctx: ContextLike): unknown {
  const key = ctx as unknown as object
  const cached = noiseCache.get(key)
  if (cached) return cached
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  noiseCache.set(key, buffer)
  return buffer
}

interface ToneOptions {
  type: 'sine' | 'triangle' | 'square' | 'sawtooth'
  freq: number
  gain: number
  /** Seconds after the cue starts. */
  start: number
  duration: number
  /** Glide target; gives the low cues their falling pitch. */
  endFreq?: number
}

/** A single decaying partial. Exponential ramps never touch zero, so the floor is 1e-4. */
function tone(ctx: ContextLike, out: NodeLike, o: ToneOptions): void {
  const at = ctx.currentTime + o.start
  const osc = ctx.createOscillator()
  osc.type = o.type
  osc.frequency.setValueAtTime(o.freq, at)
  if (o.endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(o.endFreq, at + o.duration)
  const env = ctx.createGain()
  env.gain.setValueAtTime(0.0001, at)
  env.gain.exponentialRampToValueAtTime(o.gain, at + Math.min(0.012, o.duration * 0.2))
  env.gain.exponentialRampToValueAtTime(0.0001, at + o.duration)
  osc.connect(env)
  env.connect(out)
  osc.start(at)
  osc.stop(at + o.duration + 0.02)
}

interface BurstOptions {
  type: 'bandpass' | 'lowpass' | 'highpass'
  freq: number
  gain: number
  duration: number
  q?: number
  endFreq?: number
  start?: number
}

/** A filtered noise transient: the card, the click, the thump. */
function burst(ctx: ContextLike, out: NodeLike, o: BurstOptions): void {
  const at = ctx.currentTime + (o.start ?? 0)
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  const filter = ctx.createBiquadFilter()
  filter.type = o.type
  filter.Q.value = o.q ?? 0.8
  filter.frequency.setValueAtTime(o.freq, at)
  if (o.endFreq !== undefined) filter.frequency.exponentialRampToValueAtTime(o.endFreq, at + o.duration)
  const env = ctx.createGain()
  env.gain.setValueAtTime(o.gain, at)
  env.gain.exponentialRampToValueAtTime(0.0001, at + o.duration)
  src.connect(filter)
  filter.connect(env)
  env.connect(out)
  src.start(at)
  src.stop(at + o.duration + 0.02)
}

/** Card leaving the shoe: a short slide, not a click, so the filter sweeps downward. */
function cueDeal(ctx: ContextLike, out: NodeLike): void {
  burst(ctx, out, { type: 'bandpass', freq: 3400, endFreq: 1250, gain: 0.2, duration: 0.12, q: 0.9 })
}

/** Chip landing on felt: bright inharmonic partials over a tiny click. */
function cueChip(ctx: ContextLike, out: NodeLike): void {
  tone(ctx, out, { type: 'sine', freq: 1870, gain: 0.13, start: 0, duration: 0.11 })
  tone(ctx, out, { type: 'sine', freq: 2790, gain: 0.085, start: 0.004, duration: 0.09 })
  tone(ctx, out, { type: 'triangle', freq: 4210, gain: 0.03, start: 0.002, duration: 0.06 })
  burst(ctx, out, { type: 'highpass', freq: 5200, gain: 0.09, duration: 0.03 })
}

/** Soft rising chime for a winning hand. */
function cueWin(ctx: ContextLike, out: NodeLike): void {
  const notes = [1046.5, 1318.5, 1568] as const
  notes.forEach((freq, i) => {
    tone(ctx, out, { type: 'sine', freq, gain: 0.12, start: i * 0.085, duration: 0.55 - i * 0.06 })
    tone(ctx, out, { type: 'sine', freq: freq * 2, gain: 0.028, start: i * 0.085, duration: 0.34 })
  })
}

/** Brighter, longer fanfare so a natural is unmistakable next to an ordinary win. */
function cueBlackjack(ctx: ContextLike, out: NodeLike): void {
  const notes = [784, 987.8, 1174.7, 1568, 2093] as const
  notes.forEach((freq, i) => {
    tone(ctx, out, { type: 'triangle', freq, gain: 0.11, start: i * 0.075, duration: 0.6 - i * 0.05 })
  })
  tone(ctx, out, { type: 'sine', freq: 3136, gain: 0.045, start: 0.3, duration: 0.7 })
}

/** Low thud when the hand is lost. */
function cueLose(ctx: ContextLike, out: NodeLike): void {
  tone(ctx, out, { type: 'sine', freq: 150, endFreq: 58, gain: 0.25, start: 0, duration: 0.3 })
  burst(ctx, out, { type: 'lowpass', freq: 320, gain: 0.16, duration: 0.22 })
}

const VOICES: Record<Cue, (ctx: ContextLike, out: NodeLike) => void> = {
  deal: cueDeal, chip: cueChip, win: cueWin, blackjack: cueBlackjack, lose: cueLose,
}

/* -------------------------------------------------------------------------- *
 * Engine
 * -------------------------------------------------------------------------- */

export interface SoundEngineOptions {
  /** Factory so tests, and browsers without Web Audio, can supply (or refuse) a context. */
  createContext?: () => ContextLike | null
  muted?: boolean
  /** Fired on every mute change, so the caller can persist it. */
  onMutedChange?: (muted: boolean) => void
}

export class SoundEngine {
  #context: ContextLike | null = null
  #master: GainLike | null = null
  #muted: boolean
  readonly #create: () => ContextLike | null
  readonly #onMutedChange: (muted: boolean) => void

  constructor(options: SoundEngineOptions = {}) {
    this.#create = options.createContext ?? defaultContext
    this.#muted = options.muted === true
    this.#onMutedChange = options.onMutedChange ?? (() => {})
  }

  get muted(): boolean { return this.#muted }

  setMuted(muted: boolean): void {
    const next = muted === true
    if (next === this.#muted) return
    this.#muted = next
    if (this.#master) this.#master.gain.value = next ? 0 : 1
    this.#onMutedChange(next)
  }

  toggle(): boolean {
    this.setMuted(!this.#muted)
    return this.#muted
  }

  /** Call from a user gesture: browsers refuse to start audio otherwise. */
  unlock(): void {
    const ctx = this.#ensure()
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  play(cue: Cue): void {
    if (this.#muted) return
    const ctx = this.#ensure()
    const master = this.#master
    if (!ctx || !master) return
    // A context the browser left suspended would swallow the cue, so nudge it back.
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    VOICES[cue](ctx, master)
  }

  #ensure(): ContextLike | null {
    if (this.#context) return this.#context
    const ctx = this.#create()
    if (!ctx) return null
    const master = ctx.createGain()
    master.gain.value = this.#muted ? 0 : 1
    master.connect(ctx.destination)
    this.#context = ctx
    this.#master = master
    return ctx
  }
}

/**
 * The app-wide engine. Mute lives under its own storage key, separate from the table
 * preferences, so a corrupt prefs blob can never take the sound setting down with it.
 */
export const sound = new SoundEngine({
  muted: loadSoundPrefs().muted,
  onMutedChange: muted => { saveSoundPrefs({ muted }) },
})
