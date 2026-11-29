import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SOUND_PREFS, loadSoundPrefs, sanitizeSoundPrefs, saveSoundPrefs, SOUND_STORAGE_KEY, SoundEngine,
} from '../sound'
import type {
  Cue, ContextLike, FilterLike, GainLike, NodeLike, OscillatorLike, ParamLike, SourceLike,
} from '../sound'

/* A recording stand-in for the Web Audio API: enough shape for the engine, no device. */

class Recorder {
  created = 0
  started = 0
  stopped = 0
  connected = 0
  resumed = 0
  state = 'suspended'
}

class FakeParam implements ParamLike {
  value = 0
  setValueAtTime(value: number) { this.value = value; return this }
  linearRampToValueAtTime(value: number) { this.value = value; return this }
  exponentialRampToValueAtTime(value: number) { this.value = value; return this }
}

class FakeNode implements NodeLike {
  constructor(protected readonly log: Recorder) {}
  connect(): unknown { this.log.connected += 1; return this }
}

class FakeGain extends FakeNode implements GainLike {
  readonly gain = new FakeParam()
}

class FakeFilter extends FakeNode implements FilterLike {
  type = 'lowpass'
  readonly frequency = new FakeParam()
  readonly Q = new FakeParam()
}

class FakeVoice extends FakeNode {
  constructor(log: Recorder) { super(log); log.created += 1 }
  start(): unknown { this.log.started += 1; return undefined }
  stop(): unknown { this.log.stopped += 1; return undefined }
}

class FakeOscillator extends FakeVoice implements OscillatorLike {
  type = 'sine'
  readonly frequency = new FakeParam()
}

class FakeSource extends FakeVoice implements SourceLike {
  buffer: unknown = null
}

class FakeContext implements ContextLike {
  readonly log = new Recorder()
  currentTime = 0
  sampleRate = 48000
  readonly destination: NodeLike = new FakeNode(this.log)
  get state() { return this.log.state }
  resume(): Promise<unknown> { this.log.resumed += 1; this.log.state = 'running'; return Promise.resolve() }
  createGain(): GainLike { return new FakeGain(this.log) }
  createBiquadFilter(): FilterLike { return new FakeFilter(this.log) }
  createOscillator(): OscillatorLike { return new FakeOscillator(this.log) }
  createBufferSource(): SourceLike { return new FakeSource(this.log) }
  createBuffer(_channels: number, length: number, _sampleRate: number) {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
}

const CUES: readonly Cue[] = ['deal', 'chip', 'win', 'blackjack', 'lose']

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
  }
}

describe('sound preference persistence', () => {
  it('round-trips a muted flag', () => {
    const storage = memoryStorage()
    expect(saveSoundPrefs({ muted: true }, storage)).toBe(true)
    expect(storage.data.has(SOUND_STORAGE_KEY)).toBe(true)
    expect(loadSoundPrefs(storage)).toEqual({ muted: true })
  })

  it('defaults to sound on when nothing is stored or storage is unavailable', () => {
    expect(loadSoundPrefs(memoryStorage())).toEqual(DEFAULT_SOUND_PREFS)
    expect(DEFAULT_SOUND_PREFS.muted).toBe(false)
    expect(loadSoundPrefs(null)).toEqual(DEFAULT_SOUND_PREFS)
    expect(saveSoundPrefs({ muted: true }, null)).toBe(false)
  })

  it('survives invalid JSON and throwing storage', () => {
    expect(loadSoundPrefs(memoryStorage({ [SOUND_STORAGE_KEY]: '{not json' }))).toEqual(DEFAULT_SOUND_PREFS)
    expect(loadSoundPrefs({ getItem: () => { throw new Error('blocked') } })).toEqual(DEFAULT_SOUND_PREFS)
    expect(saveSoundPrefs({ muted: true }, { setItem: () => { throw new Error('quota') } })).toBe(false)
  })

  it('only treats an explicit true as muted', () => {
    expect(sanitizeSoundPrefs({ muted: true })).toEqual({ muted: true })
    expect(sanitizeSoundPrefs({ muted: 'yes' })).toEqual({ muted: false })
    expect(sanitizeSoundPrefs({ muted: 1 })).toEqual({ muted: false })
  })

  it.each([null, 42, 'text', [], undefined, true])('returns sound-on for non-object input %j', raw => {
    expect(sanitizeSoundPrefs(raw)).toEqual(DEFAULT_SOUND_PREFS)
  })

  it('writes only the muted flag', () => {
    const storage = memoryStorage()
    saveSoundPrefs({ muted: true }, storage)
    expect(Object.keys(JSON.parse(storage.data.get(SOUND_STORAGE_KEY)!))).toEqual(['muted'])
  })
})

describe('sound engine', () => {
  it('is silent, and never throws, where Web Audio is missing', () => {
    const engine = new SoundEngine({ createContext: () => null })
    expect(() => {
      engine.unlock()
      for (const cue of CUES) engine.play(cue)
    }).not.toThrow()
  })

  it('opens no audio device until something asks for one', () => {
    const ctx = new FakeContext()
    let built = 0
    const engine = new SoundEngine({ createContext: () => { built += 1; return ctx } })
    expect(built).toBe(0)
    engine.play('deal')
    expect(built).toBe(1)
    engine.play('deal')
    expect(built).toBe(1)
  })

  it('resumes a context the browser left suspended', () => {
    const ctx = new FakeContext()
    const engine = new SoundEngine({ createContext: () => ctx })
    engine.unlock()
    expect(ctx.log.resumed).toBe(1)
    ctx.log.state = 'suspended'
    engine.play('lose')
    expect(ctx.log.resumed).toBe(2)
  })

  it('plays nothing while muted and sounds again once unmuted', () => {
    const ctx = new FakeContext()
    const seen: boolean[] = []
    const engine = new SoundEngine({ createContext: () => ctx, onMutedChange: m => seen.push(m) })
    engine.play('chip')
    const whileOn = ctx.log.created
    expect(whileOn).toBeGreaterThan(0)

    engine.setMuted(true)
    engine.play('chip')
    expect(ctx.log.created).toBe(whileOn)

    engine.setMuted(false)
    engine.play('chip')
    expect(ctx.log.created).toBeGreaterThan(whileOn)
    expect(seen).toEqual([true, false])
  })

  it('toggles and reports the new state', () => {
    const engine = new SoundEngine({ createContext: () => null })
    expect(engine.muted).toBe(false)
    expect(engine.toggle()).toBe(true)
    expect(engine.muted).toBe(true)
    expect(engine.toggle()).toBe(false)
  })

  it('does not fire the change callback when the state is unchanged', () => {
    const seen: boolean[] = []
    const engine = new SoundEngine({ createContext: () => null, onMutedChange: m => seen.push(m) })
    engine.setMuted(false)
    engine.setMuted(false)
    expect(seen).toEqual([])
  })

  it('silences an already-built context when muted', () => {
    const ctx = new FakeContext()
    const gains: FakeGain[] = []
    const original = ctx.createGain.bind(ctx)
    ctx.createGain = () => { const g = original() as FakeGain; gains.push(g); return g }
    const engine = new SoundEngine({ createContext: () => ctx })
    engine.play('deal')
    expect(gains[0]!.gain.value).toBe(1)
    engine.setMuted(true)
    expect(gains[0]!.gain.value).toBe(0)
  })

  it.each(CUES)('schedules %s and leaves nothing running', cue => {
    const ctx = new FakeContext()
    const engine = new SoundEngine({ createContext: () => ctx })
    engine.unlock()
    engine.play(cue)
    expect(ctx.log.started).toBeGreaterThan(0)
    expect(ctx.log.stopped).toBe(ctx.log.started)
    expect(ctx.log.connected).toBeGreaterThan(0)
  })

  it('reuses one noise buffer per context', () => {
    const ctx = new FakeContext()
    let buffers = 0
    const original = ctx.createBuffer.bind(ctx)
    ctx.createBuffer = (c: number, l: number, r: number) => { buffers += 1; return original(c, l, r) }
    const engine = new SoundEngine({ createContext: () => ctx })
    engine.play('deal')
    engine.play('chip')
    engine.play('lose')
    expect(buffers).toBe(1)
  })
})
