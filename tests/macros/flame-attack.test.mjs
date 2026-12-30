import { jest } from '@jest/globals';
import { flameAttack, getRecentFlamerDamageRolls } from '../../src/module/macros/flame-attack.mjs';
import { handleFlameDodgePrompt } from '../../src/module/init/socket.mjs';
import * as CombatHelperModule from '../../src/module/helpers/combat/combat.mjs';
import * as FireHelperModule from '../../src/module/helpers/combat/fire-helper.mjs';

const CombatHelper = CombatHelperModule.CombatHelper;
const FireHelper = FireHelperModule.FireHelper;

describe('flameAttack', () => {
  let mockDialogElement;
  let mockDialog;
  let mockTargetActor;
  let mockTargetToken;
  let mockRoll;

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock animation modules
    global.game = {
      modules: {
        get: jest.fn((id) => {
          if (id === 'sequencer') return { active: false };
          if (id === 'jb2a_patreon') return { active: false };
          if (id === 'JB2A_DnD5e') return { active: false };
          return null;
        })
      },
      user: {
        targets: {
          first: jest.fn(() => mockTargetToken)
        },
        isGM: false
      },
      settings: {
        get: jest.fn(() => 'roll')
      },
      messages: {
        contents: []
      },
      actors: {
        get: jest.fn((id) => {
          const mockActors = {
            'actor-gaius': { name: 'Brother Gaius' },
            'actor-marcus': { name: 'Brother Marcus' }
          };
          return mockActors[id] || null;
        })
      },
      scenes: {
        get: jest.fn((sceneId) => {
          if (sceneId === 'scene1') {
            return {
              tokens: {
                get: jest.fn((tokenId) => {
                  if (tokenId === 'token1') return { actor: mockTargetActor, object: mockTargetToken };
                  if (tokenId === 'token2') return { actor: mockTargetActor, object: mockTargetToken };
                  return null;
                })
              }
            };
          }
          return null;
        })
      },
      socket: {
        emit: jest.fn()
      }
    };

    global.canvas = {
      tokens: {
        controlled: [mockTargetToken],
        get: jest.fn(() => null)
      }
    };

    // Mock DOM elements
    mockDialogElement = {
      querySelector: jest.fn((selector) => {
        const elements = {
          '#flameDamage': { value: '1d10+4' },
          '#flamePen': { value: '4' },
          '#flameDmgType': { value: 'Energy' },
          '#flameRange': { value: '20' },
          '#dodgeMod': { value: '0' }
        };
        return elements[selector] || { value: '' };
      })
    };

    mockDialog = {
      element: mockDialogElement
    };

    mockTargetActor = {
      name: 'Test Target',
      type: 'character',
      system: {
        characteristics: {
          ag: { value: 40 }
        },
        receiveBatchDamage: jest.fn().mockResolvedValue({})
      },
      setCondition: jest.fn().mockResolvedValue({})
    };

    mockTargetToken = {
      actor: mockTargetActor
    };

    mockRoll = {
      total: 50,
      evaluate: jest.fn(function() { return Promise.resolve(this); }),
      toMessage: jest.fn().mockResolvedValue({})
    };

    // Roll must be a proper constructor
    global.Roll = jest.fn(function(formula) {
      const roll = {
        formula,
        total: 50,
        evaluate: jest.fn(function() { return Promise.resolve(this); }),
        toMessage: jest.fn().mockResolvedValue({})
      };
      return roll;
    });
    global.ChatMessage = {
      getSpeaker: jest.fn(() => ({ alias: 'GM', token: null })),
      create: jest.fn().mockResolvedValue({})
    };
    global.ui = {
      notifications: {
        warn: jest.fn(),
        info: jest.fn()
      }
    };
    global.foundry = {
      utils: { escapeHTML: text => text },
      applications: {
        api: {
          DialogV2: {
            wait: jest.fn()
          }
        }
      }
    };

    // Mock helper functions
    CombatHelper.determineHitLocation = jest.fn(() => 'Body');
    CombatHelper.applyDamage = jest.fn().mockResolvedValue({});
    FireHelper.resolveDodgeFlameTest = jest.fn(() => ({ success: false, dos: -2 }));
    FireHelper.buildDodgeFlameFlavor = jest.fn(() => '<div>Dodge Failed</div>');
    FireHelper.resolveCatchFireTest = jest.fn(() => ({ success: false }));
    FireHelper.buildCatchFireFlavor = jest.fn(() => '<div>Caught Fire</div>');
  });

  describe('dialog initialization', () => {
    it('opens dialog with flame attack options', async () => {
      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      expect(waitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          window: { title: '🔥 Flame Attack' },
          content: expect.stringContaining('Damage:'),
          buttons: expect.arrayContaining([
            expect.objectContaining({ label: '🔥 Burn', action: 'burn' }),
            expect.objectContaining({ label: 'Cancel', action: 'cancel' })
          ])
        })
      );
    });

    it('includes damage, penetration, damage type, and range inputs', async () => {
      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      const call = waitMock.mock.calls[0][0];
      expect(call.content).toContain('flameDamage');
      expect(call.content).toContain('flamePen');
      expect(call.content).toContain('flameDmgType');
      expect(call.content).toContain('flameRange');
    });
  });

  describe('input validation', () => {
    it('warns when no damage formula provided', async () => {
      mockDialogElement.querySelector = jest.fn((selector) => {
        if (selector === '#flameDamage') return { value: '' };
        return { value: '0' };
      });

      const waitMock = jest.fn(async (config) => {
        const burnButton = config.buttons.find(b => b.action === 'burn');
        await burnButton.callback({}, {}, mockDialog);
      });
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      expect(global.ui.notifications.warn).toHaveBeenCalledWith('Enter a damage formula.');
    });

    it('warns when no token selected', async () => {
      global.canvas.tokens.controlled = [];

      const waitMock = jest.fn(async (config) => {
        const burnButton = config.buttons.find(b => b.action === 'burn');
        await burnButton.callback({}, {}, mockDialog);
      });
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      expect(global.ui.notifications.warn).toHaveBeenCalledWith('Select at least one token before clicking Burn.');
    });

    it('sends the weapon’s Toxic prompt with the flame attack for each selected target', async () => {
      const mockToken2 = {
        actor: {
          id: 'actor2',
          name: 'Target 2',
          type: 'enemy',
          system: { characteristics: { ag: { value: 40 } } }
        },
        id: 'token2',
        scene: { id: 'scene1' }
      };

      mockTargetToken.id = 'token1';
      mockTargetToken.scene = { id: 'scene1' };

      global.canvas.tokens.controlled = [mockTargetToken, mockToken2];
      global.game.user.isGM = false; // Use socket path to avoid nested dialog complexity

      let burnCallback;
      const waitMock = jest.fn(async (config) => {
        const burnButton = config.buttons.find(b => b.action === 'burn');
        if (burnButton && !burnCallback) {
          // Capture callback for first (main) dialog only
          burnCallback = burnButton.callback;
        }
      });
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack({ system: { dmg: '1d10+4', attachedQualities: ['flame', 'toxic'] } });

      // Manually trigger burn callback to test multi-token iteration
      if (burnCallback) {
        await burnCallback({}, {}, mockDialog);
      }

      // Should emit socket for both targets and show notification
      expect(global.game.socket.emit).toHaveBeenCalledTimes(2);
      for (const [, request] of global.game.socket.emit.mock.calls) {
        expect(request.toxicTest).toEqual({ damageFormula: '1d10' });
      }
      expect(global.ui.notifications.info).toHaveBeenCalledWith('Flame attack processed for 2 target(s).');
    });

    it('skips tokens with no actor during multi-token processing', async () => {
      const tokenNoActor = { actor: null, id: 'token-invalid' };
      mockTargetToken.id = 'token1';
      mockTargetToken.scene = { id: 'scene1' };

      global.canvas.tokens.controlled = [mockTargetToken, tokenNoActor];
      global.game.user.isGM = false;

      let burnCallback;
      const waitMock = jest.fn(async (config) => {
        const burnButton = config.buttons.find(b => b.action === 'burn');
        if (burnButton && !burnCallback) {
          burnCallback = burnButton.callback;
        }
      });
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      if (burnCallback) {
        await burnCallback({}, {}, mockDialog);
      }

      // Should emit socket only for valid token (skips null actor)
      expect(global.game.socket.emit).toHaveBeenCalledTimes(1);
      expect(global.ui.notifications.info).toHaveBeenCalledWith('Flame attack processed for 2 target(s).');
    });
  });

  describe('horde flame attack workflow', () => {
    it('passes the weapon’s Devastating rating on every Horde hit', async () => {
      mockTargetActor.type = 'horde';
      global.canvas.tokens.controlled = [mockTargetToken];
      global.Roll.mockImplementation(() => ({
        total: 1,
        evaluate() { return Promise.resolve(this); },
        toMessage: jest.fn()
      }));
      const weapon = {
        name: 'Heavy Flamer',
        actor: { items: [{ type: 'talent', name: 'Storm of Iron' }] },
        system: { attachedQualities: [{ id: 'devastating', value: '1' }] }
      };

      await flameAttack(weapon);
      const [config] = foundry.applications.api.DialogV2.wait.mock.calls[0];
      await config.buttons.find(button => button.action === 'burn').callback({}, {}, mockDialog);

      const [hits] = mockTargetActor.system.receiveBatchDamage.mock.calls[0];
      expect(hits.every(hit => hit.stormOfIron === true)).toBe(true);
      expect(hits.map(hit => hit.devastatingRating)).toEqual([1, 1, 1, 1, 1, 1]);
    });

    it('identifies horde targets correctly', async () => {
      mockTargetActor.type = 'horde';

      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      expect(waitMock).toHaveBeenCalled();
      const config = waitMock.mock.calls[0][0];
      expect(config.window.title).toBe('🔥 Flame Attack');
    });
  });

  describe('individual flame attack workflow', () => {
    async function rollDodge(overrides = {}) {
      await handleFlameDodgePrompt({
        sceneId: 'scene1', sourceTokenId: 'token1', targetTokenId: 'token2',
        targetName: mockTargetActor.name, damageFormula: '1d10', damageType: 'Impact', penetration: 0,
        ...overrides
      });
      const [dialog] = foundry.applications.api.DialogV2.wait.mock.calls[0];
      await dialog.buttons.find(button => button.action === 'roll').callback({}, {}, mockDialog);
    }

    it('applies Strangleweb Impact damage and posts the GM instructions without rolling to catch fire', async () => {
      await rollDodge({ canIgnite: false, deadlySnare: true });

      expect(CombatHelper.applyDamage).toHaveBeenCalledWith(mockTargetActor, expect.objectContaining({
        damage: 50, damageType: 'Impact', penetration: 0
      }));
      expect(Roll.mock.calls.map(([formula]) => formula)).toEqual(['1d100', '1d10', '1d100']);
      expect(FireHelper.resolveCatchFireTest).not.toHaveBeenCalled();
      expect(mockTargetActor.setCondition).not.toHaveBeenCalled();
      const content = Roll.mock.results[1].value.toMessage.mock.calls[0][0].flavor;
      expect(content).toContain('Deadly Snare');
      expect(content).toContain('Agility Test');
      expect(content).toContain('Strength');
      expect(content).toContain('1d10 Impact');
      expect(content).toContain('Escaping ends the effect');
    });

    it('skips damage and the Snare prompt when a target dodges Strangleweb', async () => {
      FireHelper.resolveDodgeFlameTest.mockReturnValue({ success: true });
      await rollDodge({ canIgnite: false, deadlySnare: true });

      expect(CombatHelper.applyDamage).not.toHaveBeenCalled();
      expect(Roll).toHaveBeenCalledTimes(1);
      expect(mockTargetActor.setCondition).not.toHaveBeenCalled();
    });

    it.each([[true, true], [true, false], [undefined, false]])(
      'runs a catch-fire test with canIgnite %s and test success %s', async (canIgnite, success) => {
        FireHelper.resolveCatchFireTest.mockReturnValue({ success });
        await rollDodge(canIgnite === undefined ? {} : { canIgnite });

        expect(FireHelper.resolveCatchFireTest).toHaveBeenCalledTimes(1);
        if (success) expect(mockTargetActor.setCondition).not.toHaveBeenCalled();
        else expect(mockTargetActor.setCondition).toHaveBeenCalledWith('on-fire', true);
      }
    );

    it('identifies individual targets correctly', async () => {
      mockTargetActor.type = 'character';

      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      expect(waitMock).toHaveBeenCalled();
      const config = waitMock.mock.calls[0][0];
      expect(config.window.title).toBe('🔥 Flame Attack');
    });
  });

  describe('damage source dropdown', () => {
    it('routes the selected Strangleweb card and clears its effects when switching to an older card', async () => {
      mockTargetToken.id = 'token1';
      mockTargetToken.scene = { id: 'scene1' };
      const profile = { penetration: 0, damageType: 'Impact', range: 30 };
      for (const damageProfile of [profile, { ...profile, formula: '1d10', canIgnite: false, deadlySnare: true }]) {
        game.messages.contents.push({ getFlag: () => ({ actorId: 'actor-gaius', damage: 7, damageProfile }) });
      }
      const inputs = new Map(['#flameDamage', '#flamePen', '#flameDmgType', '#flameRange'].map(id => [id, { value: '' }]));
      const dropdown = { addEventListener: jest.fn() };
      const element = { querySelector: id => id === '#damageSource' ? dropdown : inputs.get(id) };

      await flameAttack();
      const [dialog] = foundry.applications.api.DialogV2.wait.mock.calls[0];
      dialog.render(null, { element });
      const [, change] = dropdown.addEventListener.mock.calls[0];
      const burn = dialog.buttons.find(button => button.action === 'burn').callback;
      change({ target: { value: '0' } });
      await burn(null, null, { element });
      change({ target: { value: '1' } });
      await burn(null, null, { element });

      expect(game.socket.emit.mock.calls[0][1]).toMatchObject({
        damageFormula: '1d10', canIgnite: false, deadlySnare: true
      });
      const [, olderRequest] = game.socket.emit.mock.calls[1];
      expect(olderRequest.damageFormula).toBe('7');
      expect(olderRequest.canIgnite).toBeUndefined();
      expect(olderRequest.deadlySnare).toBeUndefined();
    });

    it('includes damage source dropdown in dialog', async () => {
      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      const config = waitMock.mock.calls[0][0];
      expect(config.content).toContain('damageSource');
      expect(config.content).toContain('Select Recent Damage Source');
    });

    it('populates dropdown with recent flamer damage rolls', async () => {
      global.game.messages = {
        contents: [
          {
            content: '<div data-flamer-damage="1d10+4" data-flamer-pen="6" data-flamer-type="Energy" data-actor-id="actor-gaius">Flame hit</div>'
          },
          {
            content: '<div data-flamer-damage="1d10+8" data-flamer-pen="10" data-flamer-type="Energy" data-actor-id="actor-marcus">Flame hit</div>'
          }
        ]
      };

      // Mock DOMParser
      global.DOMParser = class DOMParser {
        parseFromString(html, mimeType) {
          return {
            querySelector: jest.fn((selector) => {
              if (html.includes('data-flamer-damage')) {
                const damageMatch = html.match(/data-flamer-damage="([^"]+)"/);
                const penMatch = html.match(/data-flamer-pen="([^"]+)"/);
                const typeMatch = html.match(/data-flamer-type="([^"]+)"/);
                const actorIdMatch = html.match(/data-actor-id="([^"]+)"/);

                return {
                  dataset: {
                    flamerDamage: damageMatch?.[1] || '',
                    flamerPen: penMatch?.[1] || '',
                    flamerType: typeMatch?.[1] || '',
                    actorId: actorIdMatch?.[1] || ''
                  }
                };
              }
              return null;
            })
          };
        }
      };

      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      const config = waitMock.mock.calls[0][0];
      expect(config.content).toContain('Brother Marcus');
      expect(config.content).toContain('Brother Gaius');
      expect(config.content).toContain('1d10+8');
      expect(config.content).toContain('1d10+4');
    });

    it('pre-fills damage fields with most recent roll', async () => {
      global.game.messages = {
        contents: [
          {
            content: '<div data-flamer-damage="1d10+8" data-flamer-pen="10" data-flamer-type="Energy" data-actor-id="actor-marcus">Flame hit</div>'
          }
        ]
      };

      global.DOMParser = class DOMParser {
        parseFromString(html, mimeType) {
          return {
            querySelector: jest.fn((selector) => {
              if (html.includes('data-flamer-damage')) {
                return {
                  dataset: {
                    flamerDamage: '1d10+8',
                    flamerPen: '10',
                    flamerType: 'Energy',
                    actorId: 'actor-marcus'
                  }
                };
              }
              return null;
            })
          };
        }
      };

      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      const config = waitMock.mock.calls[0][0];
      // Check that default values are set in the HTML
      expect(config.content).toContain('value="1d10+8"');
      expect(config.content).toContain('value="10"');
      expect(config.content).toContain('value="Energy"');
    });

    it('leaves fields empty when no recent rolls found', async () => {
      global.game.messages = {
        contents: []
      };

      const waitMock = jest.fn().mockResolvedValue(null);
      global.foundry.applications.api.DialogV2.wait = waitMock;

      await flameAttack();

      const config = waitMock.mock.calls[0][0];
      // Should have empty default values
      expect(config.content).toContain('value=""');
    });
  });

});

describe('getRecentFlamerDamageRolls', () => {
  beforeEach(() => {
    // Mock game.messages collection and actors
    global.game = {
      messages: {
        contents: []
      },
      actors: {
        get: jest.fn((id) => {
          const mockActors = {
            'actor-gaius': { name: 'Brother Gaius' },
            'actor-marcus': { name: 'Brother Marcus' }
          };
          return mockActors[id] || null;
        })
      }
    };

    // Mock DOMParser
    global.DOMParser = class DOMParser {
      parseFromString(html, mimeType) {
        // Simple mock - return object with querySelector
        return {
          querySelector: jest.fn((selector) => {
            if (html.includes(selector.replace(/[\[\]]/g, ''))) {
              // Extract data attributes from the HTML string
              const match = html.match(/data-flamer-damage="([^"]+)"/);
              const damageMatch = html.match(/data-flamer-damage="([^"]+)"/);
              const penMatch = html.match(/data-flamer-pen="([^"]+)"/);
              const typeMatch = html.match(/data-flamer-type="([^"]+)"/);
              const actorIdMatch = html.match(/data-actor-id="([^"]+)"/);

              if (match) {
                return {
                  dataset: {
                    flamerDamage: damageMatch?.[1] || '',
                    flamerPen: penMatch?.[1] || '',
                    flamerType: typeMatch?.[1] || '',
                    actorId: actorIdMatch?.[1] || ''
                  }
                };
              }
            }
            return null;
          })
        };
      }
    };
  });

  it('returns empty array when no flamer damage messages found', () => {
    global.game.messages.contents = [
      { content: '<div>Regular message</div>' },
      { content: '<div>Another message</div>' }
    ];

    const result = getRecentFlamerDamageRolls();

    expect(result).toEqual([]);
  });

  it('parses flamer damage messages correctly', () => {
    global.game.messages.contents = [
      {
        content: '<div data-flamer-damage="1d10+4" data-flamer-pen="6" data-flamer-type="Energy" data-actor-id="actor-gaius">Flame hit</div>'
      },
      {
        content: '<div data-flamer-damage="1d10+8" data-flamer-pen="10" data-flamer-type="Energy" data-actor-id="actor-marcus">Flame hit</div>'
      }
    ];

    const result = getRecentFlamerDamageRolls();

    expect(result).toEqual([
      { damage: '1d10+8', pen: 10, damageType: 'Energy', attackerName: 'Brother Marcus' },
      { damage: '1d10+4', pen: 6, damageType: 'Energy', attackerName: 'Brother Gaius' }
    ]);
  });

  it('reads a structured flame attack without parsing its chat content', () => {
    const toxicTest = { damageFormula: '1d10' };
    global.game.messages.contents = [{
      content: '<div>Flame damage</div>',
      getFlag: (_scope, key) => key === 'flameAttack' ? {
        actorId: 'actor-gaius', damage: 14,
        damageProfile: { penetration: 6, damageType: 'Energy', range: 30, toxicTest, devastatingRating: 2, stormOfIron: true }
      } : undefined
    }];

    expect(getRecentFlamerDamageRolls()).toEqual([
      { damage: '14', pen: 6, damageType: 'Energy', range: 30, attackerName: 'Brother Gaius', toxicTest, devastatingRating: 2, stormOfIron: true }
    ]);
  });

  it('limits results to most recent 20 messages', () => {
    // Add mock actors for this test
    const mockActors = {};
    for (let i = 0; i < 30; i++) {
      mockActors[`actor-${i}`] = { name: `Brother ${i}` };
    }
    global.game.actors.get = jest.fn((id) => mockActors[id] || null);

    const messages = [];
    for (let i = 0; i < 30; i++) {
      messages.push({
        content: `<div data-flamer-damage="1d10+${i}" data-flamer-pen="${i}" data-flamer-type="Energy" data-actor-id="actor-${i}">Flame ${i}</div>`
      });
    }
    global.game.messages.contents = messages;

    const result = getRecentFlamerDamageRolls();

    // Should only get last 20
    expect(result.length).toBe(20);
    // Most recent should be last message (index 29), reverse order
    expect(result[0].damage).toBe('1d10+29');
    expect(result[19].damage).toBe('1d10+10');
  });

  it('reads the Strangleweb roll formula and effects from a saved card', () => {
    global.game.messages.contents = [{
      getFlag: () => ({ actorId: 'actor-gaius', damage: 7, damageProfile: {
        formula: '1d10', penetration: 0, damageType: 'Impact', range: 30,
        canIgnite: false, deadlySnare: true, devastatingRating: 1
      } })
    }];

    expect(getRecentFlamerDamageRolls()).toEqual([expect.objectContaining({
      damage: '1d10', canIgnite: false, deadlySnare: true, devastatingRating: 1
    })]);
  });
});
