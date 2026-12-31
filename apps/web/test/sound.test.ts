// A graph that only remembers who is connected to whom: enough to see what starts, what is left and what reaches the way out.
import { describe, expect, it } from 'vitest';
import type { SoundName } from '../src/sound/kit.js';
import { soundKit } from '../src/sound/kit.js';
import { createSound } from '../src/sound/sound.js';

const EVERY: Record<SoundName, true> = {
  dice: true,
  step: true,
  buy: true,
  coinsIn: true,
  coinsOut: true,
  rentIn: true,
  rentOut: true,
  district: true,
  tow: true,
  good: true,
  bad: true,
  proposal: true,
  agreed: true,
  refused: true,
  turn: true,
  open: true,
  close: true,
  tap: true,
  win: true,
  winBot: true,
  clap: true,
  boom: true,
  bird: true,
  cricket: true,
  train: true,
  plane: true,
  rain: true,
  splash: true,
  bell: true,
};
const NAMES = Object.keys(EVERY) as SoundName[];

// The tests of the root are compiled without the browser's types, so these come from the module itself.
type Ctx = ReturnType<Parameters<typeof createSound>[0]['context']>;
type Out = Parameters<typeof soundKit>[1];

class Node {
  to = new Set<Partial<Node>>();
  onended: (() => void) | null = null;
  stopped = false;
  gain = param();
  frequency = param();
  Q = param();
  buffer: unknown = null;
  loop = false;
  type = '';
  curve: unknown = null;
  connect(node: Partial<Node>) {
    this.to.add(node);
  }
  disconnect() {
    this.to.clear();
  }
  start() {}
  stop(at?: number) {
    if (at === undefined) this.stopped = true;
  }
}

function param() {
  const nothing = () => {};
  const made = {
    value: 0,
    setValueAtTime: nothing,
    linearRampToValueAtTime: nothing,
    exponentialRampToValueAtTime: nothing,
    setTargetAtTime: (value: number) => {
      made.value = value;
    },
    cancelScheduledValues: nothing,
  };
  return made;
}

function fake() {
  const nodes: Node[] = [];
  const sources: Node[] = [];
  const node = () => {
    const made = new Node();
    nodes.push(made);
    return made;
  };
  const source = () => {
    const made = node();
    sources.push(made);
    return made;
  };
  const ac = {
    state: 'suspended',
    currentTime: 0,
    sampleRate: 100,
    destination: new Node(),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: node,
    createWaveShaper: node,
    createBiquadFilter: node,
    createOscillator: source,
    createBufferSource: source,
    resume: async () => {
      ac.state = 'running';
    },
    suspend: async () => {
      ac.state = 'suspended';
    },
    close: async () => {
      ac.state = 'closed';
    },
  };
  const reaches = (from: Partial<Node>): boolean =>
    [...(from.to ?? [])].some((next) => next === ac.destination || reaches(next));
  return {
    ac,
    nodes,
    sources,
    heard: () => nodes.filter(reaches).length,
    gains: () => nodes.filter(reaches).map((from) => from.gain.value),
    playing: () => sources.filter((from) => !from.stopped && reaches(from)).length,
  };
}

function page() {
  const audio = fake();
  let made = 0;
  const sound = createSound({
    context: () => {
      made++;
      return audio.ac as unknown as Ctx;
    },
    random: () => 0.5,
  });
  return { sound, audio, made: () => made };
}

describe('sound', () => {
  it('has the sounds its types name', () => {
    const { ac } = fake();
    const kit = soundKit(ac as unknown as Ctx, ac.destination as unknown as Out, () => 0.5);
    expect([...kit.names].sort()).toEqual([...NAMES].sort());
  });

  it('starts nothing before resume', () => {
    const { sound, audio, made } = page();
    sound.play('dice', { ms: 500 });
    sound.playCity('bird');
    sound.air(1);
    sound.setVolume('fx', 100);
    sound.mute();
    sound.suspend();
    sound.close();
    expect(made()).toBe(0);
    expect(audio.nodes).toHaveLength(0);
  });

  it('plays every sound and takes it out of the graph when it has ended', () => {
    const { sound, audio } = page();
    sound.resume();
    const desk = audio.heard();
    for (const name of NAMES) sound.play(name);
    expect(sound.live).toBe(NAMES.length);
    for (const source of audio.sources) source.onended?.();
    expect(sound.live).toBe(0);
    expect(audio.heard()).toBe(desk);
  });

  it('closes without leaving anything in the graph or sounding', () => {
    const { sound, audio } = page();
    sound.resume();
    for (const name of NAMES) sound.play(name);
    sound.playCity('train');
    sound.air(0.5);
    sound.close();
    expect(audio.heard()).toBe(0);
    expect(audio.sources.filter((source) => !source.stopped)).toEqual([]);
    expect(audio.ac.state).toBe('closed');
    expect(sound.live).toBe(0);
  });

  it('is silent while muted, and a bus at volume 0 plays nothing', () => {
    const { sound } = page();
    sound.resume();
    sound.mute();
    sound.play('tap');
    expect(sound.live).toBe(0);
    sound.resume();
    sound.setVolume('city', 0);
    sound.playCity('bird');
    expect(sound.live).toBe(0);
    sound.play('tap');
    expect(sound.live).toBe(1);
  });

  it('saves nothing up while the browser holds the audio back', () => {
    const { sound, audio } = page();
    const { resume } = audio.ac;
    audio.ac.resume = async () => {};
    sound.resume();
    for (const state of ['suspended', 'interrupted']) {
      audio.ac.state = state;
      sound.play('tap');
      sound.playCity('bird');
      expect(sound.live).toBe(0);
    }
    audio.ac.resume = resume;
    sound.resume();
    sound.play('tap');
    sound.playCity('bird');
    expect(sound.live).toBe(2);
  });

  it('starts the air on resume at the level set before it', () => {
    const { sound, audio } = page();
    sound.air(0.3);
    sound.resume();
    expect(audio.playing()).toBeGreaterThan(0);
    expect(audio.gains()).toContain(0.3);
  });

  it('brings the air back after a mute at the level set meanwhile', () => {
    const { sound, audio } = page();
    sound.resume();
    sound.air(0.3);
    sound.mute();
    sound.air(0.9);
    expect(audio.playing()).toBe(0);
    sound.resume();
    expect(audio.playing()).toBeGreaterThan(0);
    expect(audio.gains()).toContain(0.9);
  });

  it('takes the air away at city volume 0 and brings it back with the volume', () => {
    const { sound, audio } = page();
    sound.resume();
    sound.air(0.3);
    sound.setVolume('city', 0);
    expect(audio.playing()).toBe(0);
    sound.setVolume('city', 50);
    expect(audio.playing()).toBeGreaterThan(0);
    expect(audio.gains()).toContain(0.3);
    sound.air(0);
    sound.setVolume('city', 80);
    expect(audio.playing()).toBe(0);
  });

  it('goes on without audio', () => {
    const sound = createSound({
      context: () => {
        throw new Error('no audio here');
      },
      random: () => 0.5,
    });
    expect(() => {
      sound.resume();
      sound.play('buy');
      sound.air(1);
      sound.close();
    }).not.toThrow();
  });

  it('does not compile with a sound or an option that is not there', () => {
    const { sound } = page();
    const never = () => {
      // @ts-expect-error: not a sound
      sound.play('jingle');
      // @ts-expect-error: not a piece
      sound.play('step', { kind: 'boot' });
      // @ts-expect-error: not an option of this sound
      sound.play('buy', { n: 2 });
    };
    expect(never).toBeTypeOf('function');
  });
});
