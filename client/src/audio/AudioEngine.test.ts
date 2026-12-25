import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '@heist/shared';
import { FakeAudioContext, FakeGain, type FakeNode } from '../testing/FakeAudioContext';
import type { Acoustics } from './acoustics';
import { AudioEngine, distanceGain } from './AudioEngine';
import { SynthSoundBank } from './SoundBank';

const s = DEFAULT_AUDIO_SETTINGS;

/** Up to which pitch (Hz) a sound is let through. */
function toneOf(source: FakeNode | undefined): number {
  let node = source;
  while (node && node.kind !== 'filter') node = node.outputs[0];
  return (node as unknown as { frequency: { value: number } }).frequency.value;
}

function setup(settings = s, acoustics?: Acoustics) {
  const ctx = new FakeAudioContext();
  const bank = new SynthSoundBank(ctx, ['step-concrete', 'shot-pistol', 'engine', 'wind']);
  const engine = new AudioEngine(ctx.asContext(), bank, settings, acoustics);
  engine.setListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
  return { ctx, engine };
}

describe('distanceGain', () => {
  it('is full volume up close and fades with distance', () => {
    expect(distanceGain(0, s)).toBe(1);
    expect(distanceGain(s.refDistance, s)).toBe(1);
    expect(distanceGain(30, s)).toBeLessThan(distanceGain(10, s));
    expect(distanceGain(200, s)).toBeGreaterThan(0);
  });
});

describe('AudioEngine', () => {
  it('plays a sound where it happens, through a panner, to the speakers', () => {
    const { ctx, engine } = setup();
    engine.play('step-concrete', { at: { x: 5, y: 0, z: 2 }, range: 30 });
    const [source] = ctx.playing;
    expect(source).toBeDefined();
    const panner = ctx.panners[0];
    expect([panner?.positionX.value, panner?.positionZ.value]).toEqual([5, 2]);
    expect(source?.reaches(ctx.destination)).toBe(true);
    expect(source?.reaches(panner as FakeNode)).toBe(true);
  });

  it('plays sounds without a place in the listener’s head (no panner)', () => {
    const { ctx, engine } = setup();
    engine.play('shot-pistol');
    expect(ctx.playing).toHaveLength(1);
    expect(ctx.panners).toHaveLength(0);
  });

  it('does not play what is out of earshot', () => {
    const { ctx, engine } = setup();
    engine.play('step-concrete', { at: { x: 40, y: 0, z: 0 }, range: 30 });
    expect(ctx.sources).toHaveLength(0);
  });

  it('lets the place you stand in answer gunshots, and plain sounds more softly', () => {
    const { ctx, engine } = setup();
    engine.play('shot-pistol', { at: { x: 10, y: 0, z: 0 }, echo: true });
    engine.play('step-concrete', { at: { x: 2, y: 0, z: 0 } });
    const [shot, step] = ctx.sources;
    /** How loud what goes into the echoes is, beside the sound itself. */
    const answered = (n: FakeNode | undefined, gain = 1): number => {
      if (!n) return 0;
      if (n.kind === 'echo') return gain;
      const own = n instanceof FakeGain ? n.gain.value : 1;
      return Math.max(0, ...n.outputs.map((o) => answered(o, gain * own)));
    };
    expect(answered(shot)).toBeGreaterThan(0);
    expect(answered(step)).toBeGreaterThan(0);
    expect(answered(step)).toBeLessThan(answered(shot));
  });

  it('is heard later and duller the farther off it is', () => {
    const { ctx, engine } = setup();
    engine.play('shot-pistol', { at: { x: 5, y: 0, z: 0 } });
    engine.play('shot-pistol', { at: { x: 171.5, y: 0, z: 0 } });
    const [near, far] = ctx.sources;
    expect(near?.startsAt).toBeLessThan(0.02);
    expect(far?.startsAt).toBeCloseTo(0.5);
    expect(toneOf(far)).toBeLessThan(toneOf(near) / 2);
  });

  it('comes through a wall dull and soft, and follows a sound out from behind it', () => {
    let wall = true;
    const { ctx, engine } = setup(s, { spaceAt: () => 'street', walled: () => wall });
    const loop = engine.loop('engine', { at: { x: 9, y: 0, z: 0 } });
    expect(toneOf(ctx.sources[0])).toBeLessThan(1000);
    wall = false;
    ctx.currentTime = 1;
    loop?.move({ x: 9, y: 0, z: 4 });
    expect(toneOf(ctx.sources[0])).toBeGreaterThan(10_000);
  });

  it('answers as the place the listener has walked into does', () => {
    const { ctx, engine } = setup(s, {
      spaceAt: (at) => (at.x > 50 ? 'vault' : 'open'),
      walled: () => false,
    });
    const listen = (x: number) =>
      engine.setListener({ x, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 });
    const open = () => ctx.places().map((g) => g.gain.value);
    ctx.currentTime = 1;
    listen(0);
    expect(open()).toEqual([1, 0, 0, 0]);
    ctx.currentTime = 2;
    listen(60);
    expect(open()).toEqual([0, 0, 0, 1]);
  });

  it('keeps to the voice limit: louder sounds push out the quietest, quieter ones are dropped', () => {
    const { ctx, engine } = setup({ ...s, maxVoices: 3 });
    for (const x of [20, 10, 5]) engine.play('step-concrete', { at: { x, y: 0, z: 0 } });
    expect(ctx.playing).toHaveLength(3);
    engine.play('step-concrete', { at: { x: 25, y: 0, z: 0 } }); // quieter than all: dropped
    expect(ctx.sources).toHaveLength(3);
    engine.play('shot-pistol'); // in your own hands: loudest
    expect(ctx.playing).toHaveLength(3);
    expect(ctx.sources[0]?.stoppedAt).toBeDefined(); // the one 20 m away made room
    // Finished sounds free their voice.
    ctx.currentTime = 10;
    engine.play('step-concrete', { at: { x: 25, y: 0, z: 0 } });
    expect(ctx.sources).toHaveLength(5);
  });

  it('loops until stopped, and can be moved, re-pitched and faded', () => {
    const { ctx, engine } = setup();
    const loop = engine.loop('engine', { at: { x: 3, y: 0, z: 0 } });
    const source = ctx.sources[0];
    expect(source?.loop).toBe(true);
    loop?.move({ x: 8, y: 0, z: 1 });
    expect(ctx.panners[0]?.positionX.value).toBe(8);
    loop?.setRate(1.8);
    expect(source?.playbackRate.value).toBe(1.8);
    loop?.stop();
    loop?.stop();
    expect(source?.stoppedAt).toBeGreaterThan(0); // after a short fade
  });

  it('mutes and unmutes everything', () => {
    const { engine } = setup();
    engine.setMuted(true);
    expect(engine.muted).toBe(true);
    engine.setMuted(false);
    expect(engine.muted).toBe(false);
  });

  it('follows the camera as the listener', () => {
    const { ctx, engine } = setup();
    engine.setListener({ x: 1, y: 2, z: 3 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(ctx.listener.positionY.value).toBe(2);
    expect(ctx.listener.forwardX.value).toBe(1);
  });
});
