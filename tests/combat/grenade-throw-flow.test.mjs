import { jest } from '@jest/globals';
import { GrenadeHelper } from '../../src/module/helpers/combat/grenade-helper.mjs';
import { RangedCombatHelper } from '../../src/module/helpers/combat/ranged-combat.mjs';

describe('Grenade Throw Flow Integration', () => {
  let mockActor;
  let fragGrenade;
  let krakGrenade;

  beforeEach(() => {
    jest.clearAllMocks();

    mockActor = {
      id: 'actor-1',
      name: 'Brother Thaddeus',
      type: 'character',
      getActiveTokens: jest.fn().mockReturnValue([{
        id: 'token-1',
        center: { x: 200, y: 200 }
      }]),
      system: {
        characteristics: {
          str: { mod: 5 },
          bs: { value: 45 }
        }
      }
    };

    fragGrenade = {
      id: 'frag-1',
      name: 'Frag Grenade',
      type: 'weapon',
      system: {
        class: 'Thrown',
        range: 'SBx3',
        rof: 'S/-/-',
        clip: '1',
        key: 'frag-grenade',
        attachedQualities: [{ id: 'blast', value: '4' }]
      }
    };

    krakGrenade = {
      id: 'krak-1',
      name: 'Krak Grenade',
      type: 'weapon',
      system: {
        class: 'Thrown',
        range: 'SBx3',
        rof: 'S/-/-',
        clip: '1',
        key: 'krak-grenade',
        attachedQualities: []
      }
    };

    global.canvas = {
      grid: { size: 100, distance: 3 },
      scene: { createEmbeddedDocuments: jest.fn().mockResolvedValue([]) },
      regions: { activate: jest.fn() }
    };
    global.ui = { notifications: { info: jest.fn(), warn: jest.fn() } };
    global.game = {
      user: { id: 'user-1' },
      combat: { current: { turn: 1, round: 2 } }
    };
  });

  afterEach(() => {
    delete global.canvas;
    delete global.ui;
    delete global.game;
    GrenadeHelper._setMocks(null);
  });

  it('should complete full hit flow: target → roll → animate → region', async () => {
    GrenadeHelper._setMocks({
      CanvasTargeting: {
        selectLocation: jest.fn().mockResolvedValue({ x: 500, y: 400 })
      },
      RangedCombatHelper: {
        attackDialog: jest.fn().mockResolvedValue({ hitsTotal: 1, hitValue: 30, targetNumber: 50 }),
        rollScatter: jest.fn(),
        scatterToPixelOffset: jest.fn()
      },
      AnimationHelper: {
        areAnimationLibrariesAvailable: jest.fn().mockReturnValue(true),
        playGrenadeAnimation: jest.fn().mockResolvedValue(undefined)
      }
    });

    await GrenadeHelper.executeGrenadeThrow(mockActor, fragGrenade);

    const mocks = GrenadeHelper._mocks;
    expect(mocks.RangedCombatHelper.rollScatter).not.toHaveBeenCalled();
    expect(mocks.AnimationHelper.playGrenadeAnimation).toHaveBeenCalledWith(
      mockActor.getActiveTokens()[0],
      { x: 500, y: 400 },
      fragGrenade
    );
    expect(global.canvas.scene.createEmbeddedDocuments).toHaveBeenCalledWith(
      'Region',
      [expect.objectContaining({
        name: 'Frag Grenade Blast',
        shapes: [expect.objectContaining({ x: 500, y: 400, radius: expect.any(Number) })]
      })]
    );
  });

  it('should complete full miss flow with scatter offset', async () => {
    GrenadeHelper._setMocks({
      CanvasTargeting: {
        selectLocation: jest.fn().mockResolvedValue({ x: 500, y: 400 })
      },
      RangedCombatHelper: {
        attackDialog: jest.fn().mockResolvedValue({ hitsTotal: 0, hitValue: 85, targetNumber: 50 }),
        rollScatter: jest.fn().mockResolvedValue({ direction: 'Right', distance: 3 }),
        scatterToPixelOffset: jest.fn().mockReturnValue({ dx: 100, dy: 0 })
      },
      AnimationHelper: {
        areAnimationLibrariesAvailable: jest.fn().mockReturnValue(true),
        playGrenadeAnimation: jest.fn().mockResolvedValue(undefined)
      }
    });

    await GrenadeHelper.executeGrenadeThrow(mockActor, fragGrenade);

    const mocks = GrenadeHelper._mocks;
    expect(mocks.AnimationHelper.playGrenadeAnimation).toHaveBeenCalledWith(
      mockActor.getActiveTokens()[0],
      { x: 600, y: 400 },
      fragGrenade
    );
    expect(global.canvas.scene.createEmbeddedDocuments).toHaveBeenCalledWith(
      'Region',
      [expect.objectContaining({
        shapes: [expect.objectContaining({ x: 600, y: 400 })]
      })]
    );
  });

  it('skips scatter, animation and the blast region if a thrown weapon overheats', async () => {
    GrenadeHelper._setMocks({
      CanvasTargeting: { selectLocation: async () => ({ x: 500, y: 400 }) },
      RangedCombatHelper: {
        attackDialog: async () => ({ hitsTotal: 0, isOverheated: true }),
        rollScatter: jest.fn()
      },
      AnimationHelper: {
        areAnimationLibrariesAvailable: () => true,
        playGrenadeAnimation: jest.fn()
      }
    });

    await GrenadeHelper.executeGrenadeThrow(mockActor, fragGrenade);

    expect(GrenadeHelper._mocks.RangedCombatHelper.rollScatter).not.toHaveBeenCalled();
    expect(GrenadeHelper._mocks.AnimationHelper.playGrenadeAnimation).not.toHaveBeenCalled();
    expect(canvas.scene.createEmbeddedDocuments).not.toHaveBeenCalled();
  });

  it('should skip Region for krak grenade (no blast quality)', async () => {
    GrenadeHelper._setMocks({
      CanvasTargeting: {
        selectLocation: jest.fn().mockResolvedValue({ x: 300, y: 300 })
      },
      RangedCombatHelper: {
        attackDialog: jest.fn().mockResolvedValue({ hitsTotal: 1 }),
        rollScatter: jest.fn(),
        scatterToPixelOffset: jest.fn()
      },
      AnimationHelper: {
        areAnimationLibrariesAvailable: jest.fn().mockReturnValue(true),
        playGrenadeAnimation: jest.fn().mockResolvedValue(undefined)
      }
    });

    await GrenadeHelper.executeGrenadeThrow(mockActor, krakGrenade);

    expect(global.canvas.scene.createEmbeddedDocuments).not.toHaveBeenCalled();
  });

  it.each([
    ['grenade throw with blast placement', true],
    ['standalone ranged attack', false]
  ])('rolls and posts scatter once on a miss for a %s', async (_label, placeBlast) => {
    GrenadeHelper._setMocks({
      CanvasTargeting: { selectLocation: async () => ({ x: 500, y: 400 }) },
      RangedCombatHelper,
      AnimationHelper: { areAnimationLibrariesAvailable: () => false }
    });
    mockActor.items = new Map();
    fragGrenade.system.clip = '-';
    game.user.targets = { first: () => null };
    game.packs = new Map();
    game.settings = { get: () => 'publicroll' };
    const draw = jest.fn()
      .mockResolvedValueOnce({ results: [{ name: 'Right' }] })
      .mockResolvedValue({ results: [{ name: 'Left' }] });
    game.tables = { getName: () => ({ draw }) };
    Roll.mockImplementation(formula => ({
      evaluate: async () => ({ total: formula === '1d100' ? 95 : 3, render: async () => '' })
    }));
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
      buttons[0].callback(null, null, { element: {
        querySelector: () => ({ value: '0', checked: false })
      } }));

    try {
      if (placeBlast) await GrenadeHelper.executeGrenadeThrow(mockActor, fragGrenade);
      else await RangedCombatHelper.attackDialog(mockActor, fragGrenade, { targetLocation: { x: 500, y: 400 } });

      expect(draw).toHaveBeenCalledTimes(1);
      const scatterCards = ChatMessage.create.mock.calls.filter(([message]) => message.content.includes('Thrown Weapon Scatter'));
      expect(scatterCards).toHaveLength(1);
      expect(scatterCards[0][0].content).toContain('3m right');
      if (placeBlast) {
        expect(canvas.scene.createEmbeddedDocuments).toHaveBeenCalledWith('Region', [expect.objectContaining({
          shapes: [expect.objectContaining({ x: 600, y: 400 })]
        })]);
      } else {
        expect(canvas.scene.createEmbeddedDocuments).not.toHaveBeenCalled();
      }
    } finally {
      dialog.mockRestore();
      Roll.mockReset();
    }
  });

  it('should work without animation libraries', async () => {
    GrenadeHelper._setMocks({
      CanvasTargeting: {
        selectLocation: jest.fn().mockResolvedValue({ x: 400, y: 400 })
      },
      RangedCombatHelper: {
        attackDialog: jest.fn().mockResolvedValue({ hitsTotal: 1 }),
        rollScatter: jest.fn(),
        scatterToPixelOffset: jest.fn()
      },
      AnimationHelper: {
        areAnimationLibrariesAvailable: jest.fn().mockReturnValue(false),
        playGrenadeAnimation: jest.fn()
      }
    });

    await GrenadeHelper.executeGrenadeThrow(mockActor, fragGrenade);

    const mocks = GrenadeHelper._mocks;
    expect(mocks.AnimationHelper.playGrenadeAnimation).not.toHaveBeenCalled();
    expect(global.canvas.scene.createEmbeddedDocuments).toHaveBeenCalled();
  });
});
