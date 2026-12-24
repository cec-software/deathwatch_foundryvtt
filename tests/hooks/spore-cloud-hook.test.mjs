import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { SporeCloudHook } from '../../src/module/hooks/spore-cloud-hook.mjs';

const venomthrope = JSON.parse(readFileSync(new URL(
  '../../src/packs-source/enemies/tyranid/venomthrope.json', import.meta.url
), 'utf8'));
const cloud = venomthrope.items.find(item => item.name === 'Spore Cloud');

describe('Spore Cloud token aura', () => {
  let events;
  let token;
  let ring;
  let sequence;

  beforeEach(() => {
    events = new Map();
    token = {
      id: 'venomthrope',
      actor: { items: [cloud], statuses: new Set() },
      isVisible: true,
      addChildAt: jest.fn(),
      w: 180,
      h: 180
    };
    ring = {
      lineStyle: jest.fn(),
      beginFill: jest.fn(),
      drawCircle: jest.fn(),
      endFill: jest.fn(),
      destroy: jest.fn(),
      position: { set: jest.fn() }
    };
    sequence = { play: jest.fn().mockResolvedValue(undefined) };
    for (const method of [
      'effect', 'file', 'name', 'attachTo', 'size', 'tint', 'opacity', 'belowTokens', 'persist', 'temporary'
    ]) {
      sequence[method] = jest.fn().mockReturnValue(sequence);
    }
    globalThis.Hooks = { on: (event, handler) => events.set(event, handler) };
    globalThis.PIXI = { Graphics: jest.fn().mockReturnValue(ring) };
    globalThis.canvas = {
      ready: true,
      grid: { size: 90, distance: 3 },
      tokens: { get: () => token, placeables: [token] }
    };
    globalThis.game = { modules: new Map(), user: { id: 'gm' } };
    globalThis.Sequence = jest.fn().mockReturnValue(sequence);
    globalThis.Sequencer = {
      Database: { entryExists: jest.fn().mockReturnValue(true) },
      EffectManager: { endEffects: jest.fn().mockResolvedValue(undefined) }
    };
    SporeCloudHook.register();
  });

  afterEach(() => {
    events.get('canvasTearDown')();
  });

  test('draws a single centered 10 m ring without animation modules and removes it when hidden', () => {
    events.get('canvasReady')();
    events.get('refreshToken')(token);
    expect(ring.drawCircle).toHaveBeenCalledWith(0, 0, 300);
    expect(ring.position.set).toHaveBeenLastCalledWith(90, 90);
    expect(token.addChildAt).toHaveBeenCalledTimes(1);
    expect(Sequence).not.toHaveBeenCalled();

    token.isVisible = false;
    events.get('refreshToken')(token);
    expect(ring.destroy).toHaveBeenCalledTimes(1);
  });

  test('plays one local JB2A mist and cleans it up when the trait is removed', () => {
    game.modules.set('sequencer', { active: true });
    game.modules.set('JB2A_DnD5e', { active: true });
    events.get('canvasReady')();
    events.get('refreshToken')(token);
    expect(sequence.attachTo).toHaveBeenCalledWith(token, { followRotation: false });
    expect(sequence.size).toHaveBeenCalledWith(600);
    expect(sequence.play).toHaveBeenCalledTimes(1);
    expect(sequence.play).toHaveBeenCalledWith({ local: true });

    token.actor.items = [];
    events.get('deleteItem')({ ...cloud, actor: token.actor });
    expect(ring.destroy).toHaveBeenCalledTimes(1);
    expect(Sequencer.EffectManager.endEffects).toHaveBeenCalledWith(
      { name: sequence.name.mock.calls[0][0] }, false
    );
  });

  test('retains the native ring when JB2A is active without the fog asset', () => {
    game.modules.set('sequencer', { active: true });
    game.modules.set('jb2a_patreon', { active: true });
    Sequencer.Database.entryExists.mockReturnValue(false);
    events.get('canvasReady')();
    expect(ring.drawCircle).toHaveBeenCalledWith(0, 0, 300);
    expect(Sequence).not.toHaveBeenCalled();
  });
});
