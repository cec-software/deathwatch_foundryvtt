import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { DamageCardActions } from '../../src/module/chat/damage-card-actions.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { DamageCard } from '../../src/module/helpers/ui/damage-card.mjs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';

describe('weapon damage cards', () => {
  test.each([
    ['basic', 'single', 10, 4, '1d10min4 + 2d10'],
    ['basic', 'single', 20, 2, '1d10min2 + 1d10'],
    ['basic', 'single', 10, 6, '1d10min6 + 2d10'],
    ['pistol', 'single', 10, 4, '1d10min4'],
    ['basic', 'semi', 10, 4, '1d10min4'],
    ['basic', 'single', 0, 4, '1d10min4']
  ])('uses the recorded %s %s attack with effective Aim %i and %i DoS', async (weaponClass, fireMode, effectiveAim, degreesOfSuccess, formula) => {
    const originalRoll = global.Roll;
    global.Roll = jest.fn(expression => ({
      formula: expression, evaluate: async function () { return { formula: this.formula, total: 7, dice: [] }; }
    }));
    const wait = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
      buttons[0].callback(null, null, { element: {
        querySelector: selector => ({ value: selector === '#numHits' ? '1' : '' }), querySelectorAll: () => []
      } }));
    try {
      await CombatHelper.weaponDamageRoll({ items: [], system: { characteristics: {} } }, {
        name: 'Changed weapon', system: { class: 'Heavy', dmg: '3d10', range: '40' }
      }, {
        attackResult: {
          roll: 30, targetNumber: 30 + degreesOfSuccess * 10, hits: 1, aim: 10, effectiveAim,
          fireMode, degreesOfSuccess, distance: 30,
          damageProfile: { formula: '1d10', weaponClass, range: 100, penetration: 5, qualities: ['accurate', 'melta', 'felling'], felling: 3 }
        },
        targetToken: { id: 'token', parent: { id: 'scene' }, actor: { id: 'target', name: 'Target' } },
        visibility: { whisper: [] }
      });
      expect(global.Roll).toHaveBeenCalledWith(formula);
      const [message] = ChatMessage.create.mock.calls.at(-1);
      expect(message.flags.deathwatch.damageCard.hits[0]).toMatchObject({ penetration: 5, isMeltaRange: true, felling: 3 });
    } finally {
      wait.mockRestore();
      global.Roll = originalRoll;
    }
  });
  test.each([
    ['explicit Toxic damage', { id: 'toxic', formula: '2d10' }, { damageFormula: '2d10' }],
    ['unrated Toxic', 'toxic', { damageFormula: '1d10' }],
    ['numeric Toxic value', { id: 'toxic', value: '2' }, { damageFormula: '1d10', fixedPenalty: 20 }],
    ['legacy dice value', { id: 'toxic', value: '2d10' }, { damageFormula: '2d10' }],
    ['legacy Toxic rating', { id: 'toxic', rating: 2 }, { damageFormula: '1d10', fixedPenalty: 20 }]
  ])('publishes a private five-hit damage card with %s and Fury results', async (_label, quality, toxicTest) => {
    const values = {
      '#attackRoll': '24', '#targetNumber': '50', '#numHits': '5', '#miscDamageModifier': ''
    };
    const wait = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
      buttons[0].callback(null, null, { element: {
        querySelector: selector => ({ value: values[selector] }), querySelectorAll: () => []
      } }));
    const faces = [10, 40, 10, 5, 3, 10, 90, 10, 23, 6, 2];
    const originalRoll = global.Roll;
    const originalUser = game.user;
    const originalPacks = game.packs;
    game.packs = new Map([['deathwatch.weapon-qualities', {
      getDocument: async id => id === 'toxic' ? { system: { key: 'toxic' } } : null
    }]]);
    ChatMessage.create.mockClear();
    global.Roll = class {
      constructor(formula) { this.formula = formula; }
      async evaluate() {
        const face = faces.shift();
        const count = this.formula.includes('12') ? 12 : 0;
        this.total = face + count;
        this.dice = [{ faces: this.formula === '1d100' ? 100 : 10, results: [{ result: face }] }];
        return this;
      }
    };
    game.user = { ...game.user, id: 'caster', isGM: false };
    try {
      const actors = { items: [], system: { characteristics: {}, canRighteousFury: () => true } };
      const targetToken = { parent: { id: 'scene' }, id: 'original', actor: { id: 'enemy', name: 'Renegade', type: 'enemy' } };
      const weapon = { name: 'Boltgun', system: {
        dmg: '1d10 + 12', class: 'Basic', penetration: 5, attachedQualities: [quality]
      } };
      await CombatHelper.weaponDamageRoll(actors, weapon, {
        attackResult: { roll: 24, targetNumber: 50, hits: 5 }, targetToken,
        visibility: { whisper: ['gm'], blind: true }
      });
      expect(ChatMessage.create).toHaveBeenCalledTimes(1);
      const [message, options] = ChatMessage.create.mock.calls[0];
      expect(options).toMatchObject({ scroll: false });
      expect(message).toMatchObject({ whisper: ['gm'], blind: true });
      expect(message.content.match(/class="dw-apply-hit"/g)).toHaveLength(5);
      expect(message.content).toContain('37 damage · Fury +15');
      expect(message.content).toContain('22 damage · Fury failed');
      expect(message.content).toContain('<details><summary>Roll details</summary>');
      expect(message.flags.deathwatch.damageCard.hits.map(hit => hit.damage)).toEqual([37, 15, 22, 28, 14]);
      expect(message.flags.deathwatch.damageCard.hits).toMatchObject(
        Array(5).fill({ toxicTest })
      );
      expect(message.rolls).toHaveLength(11);
    } finally {
      global.Roll = originalRoll;
      game.user = originalUser;
      game.packs = originalPacks;
      wait.mockRestore();
    }
  });

  test.each([
    ['Warrior against a player-owned actor', false, true, true, 23],
    ['Warrior against a GM-owned actor', false, false, false, 23],
    ['Horde with Gauss enabled', true, true, true, 23],
    ['Horde with Gauss disabled', true, false, true, 17]
  ])('%s records and applies each hit separately', async (_name, horde, setting, playerOwnsTarget, firstDamage) => {
    const file = horde ? 'necron-warrior-horde' : 'necron-warrior';
    const readPack = path => JSON.parse(readFileSync(new URL(`../../src/packs-source/${path}.json`, import.meta.url), 'utf8'));
    const actor = readPack(`enemies/necron/${file}`);
    const Model = horde ? DeathwatchHorde : DeathwatchEnemy;
    actor.system = Object.assign(new Model(), actor.system);
    actor.system.parent = actor;
    if (horde) actor.system.wounds.value = actor.system.wounds.max - 5;
    const weapon = actor.items.find(item => item.name === 'Gauss Flayer');
    const gauss = readPack('weapon-qualities/gauss');
    const author = { id: 'attacker', isGM: false };
    const gm = { id: 'gm', isGM: true };
    const receiveDamage = jest.fn();
    const target = {
      id: 'victim', type: 'enemy', name: 'Defender', system: { receiveDamage },
      testUserPermission: user => user.isGM || (user.id === author.id && playerOwnsTarget)
    };
    const targetToken = { id: 'defender', parent: { id: 'scene' }, actor: target };
    const originalGame = global.game;
    const originalRoll = global.Roll;
    const getSetting = jest.fn((_scope, key) => key === 'gaussRighteousFuryForHordes' ? setting : undefined);
    const getQualityDocument = jest.fn(async id => id === gauss._id ? gauss : null);
    global.game = {
      ...originalGame, user: author, users: { activeGM: playerOwnsTarget ? null : gm },
      settings: { ...originalGame.settings, get: getSetting },
      packs: new Map([['deathwatch.weapon-qualities', { getDocument: getQualityDocument }]]),
      scenes: new Map([['scene', { tokens: new Map([[targetToken.id, targetToken]]) }]]),
      messages: new Map()
    };
    const faces = [9, 8];
    global.Roll = class {
      constructor(formula) { this.formula = formula; }
      async evaluate() {
        const face = faces.shift();
        this.total = face + 8;
        this.dice = [{ faces: 10, results: [{ result: face, active: true }] }];
        return this;
      }
    };
    const wait = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
      buttons[0].callback(null, null, { element: {
        querySelector: selector => ({ value: selector === '#numHits' ? '2' : '' }), querySelectorAll: () => []
      } }));
    const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll')
      .mockResolvedValueOnce({ total: 30 }).mockResolvedValueOnce({ total: 6 });
    ChatMessage.create.mockClear();

    try {
      await CombatHelper.weaponDamageRoll(actor, weapon, {
        attackResult: { roll: 24, targetNumber: 50, hits: 2 }, targetToken, visibility: { whisper: [] }
      });
      expect(ChatMessage.create).toHaveBeenCalledTimes(1);
      const [posted] = ChatMessage.create.mock.calls[0];
      expect(posted.flags.deathwatch.damageCard.hits).toMatchObject([
        { damage: firstDamage, penetration: '5' }, { damage: 16, penetration: '5' }
      ]);
      expect(evaluate.mock.calls).toEqual(firstDamage === 23 ? [['1d100'], ['1d10']] : []);
      if (horde) expect(getSetting).toHaveBeenCalledWith('deathwatch', 'gaussRighteousFuryForHordes');

      const states = {};
      const message = {
        ...posted, author, id: 'gauss-damage',
        getFlag: (_scope, key) => key === 'damageCardState' ? states : posted.flags.deathwatch[key],
        update: async changes => {
          for (const [key, value] of Object.entries(changes)) states[key.split('.').at(-1)] = value;
        }
      };
      game.messages.set(message.id, message);
      if (!playerOwnsTarget) game.user = gm;
      await DamageCardActions.request(message, 0);
      await DamageCardActions.request(message, 0);
      await DamageCardActions.request(message, 1);
      expect(receiveDamage).toHaveBeenCalledTimes(2);
      expect(receiveDamage.mock.calls.map(([hit]) => [hit.damage, hit.penetration]))
        .toEqual([[firstDamage, '5'], [16, '5']]);
      // Cover checks Blast and Warp Weapon. Resolution checks presence, Toxic, Proven and Devastating.
      expect(getQualityDocument.mock.calls).toEqual(Array(6).fill([gauss._id]));
    } finally {
      wait.mockRestore();
      evaluate.mockRestore();
      global.Roll = originalRoll;
      global.game = originalGame;
    }
  });

  test('folds Fury into the automatic Horde summary and reports the actual Magnitude lost', async () => {
    const horde = new DeathwatchHorde();
    const actor = { id: 'horde', name: 'Cult Mob', type: 'horde', system: horde, update: jest.fn() };
    const token = { id: 'mob', parent: { id: 'scene' }, actor };
    horde.parent = actor;
    horde.wounds = { value: 1, max: 2 };
    horde.characteristics = { tg: { baseMod: 3 } };
    const options = { penetration: 3, damageType: 'Impact', location: 'Body' };
    const roll = { formula: '1d10+12', total: 22, dice: [] };
    const hit = DamageCard.hit(options, roll, {
      confirmation: { confirmed: true, reason: 'Volatile' }, totalDamage: 5, bonusRolls: [{ total: 5 }]
    });
    ChatMessage.create.mockClear();

    await DamageCard.publish({}, 'Boltgun', token, { sceneId: 'scene', tokenId: 'mob' }, [hit, hit], { whisper: [] });

    expect(actor.update).toHaveBeenCalledTimes(1);
    expect(ChatMessage.create).toHaveBeenCalledTimes(1);
    const [{ content }] = ChatMessage.create.mock.calls[0];
    expect(content).toContain('Loses 1 Magnitude (0/2)');
    expect(content).toContain('27 damage · Fury +5');
    expect(content).toContain('Bonus dice 5');
    expect(content).not.toContain('Apply Damage');
  });

  test('labels Storm of Iron only on hits that cause Magnitude loss', async () => {
    const horde = new DeathwatchHorde();
    const actor = { id: 'horde', name: 'Cult Mob', type: 'horde', system: horde, update: jest.fn() };
    horde.parent = actor;
    horde.wounds = { value: 0, max: 10 };
    horde.characteristics = { tg: { baseMod: 3 } };
    const hits = [3, 4].map(total => DamageCard.hit({
      penetration: 0, damageType: 'Impact', location: 'Body', stormOfIron: true
    }, { total }));
    ChatMessage.create.mockClear();

    await DamageCard.publish({}, 'Burst', { actor }, null, hits, { whisper: [] });

    const [{ content }] = ChatMessage.create.mock.calls[0];
    expect(content).toContain('Absorbed</li>');
    expect(content).toContain('Penetrated · Storm of Iron ×2');
  });

  test('applies Devastating to absorbed Horde hits and gates other bonuses on damage', async () => {
    const horde = new DeathwatchHorde();
    const actor = { id: 'horde', name: 'Cult Mob', type: 'horde', system: horde, update: jest.fn() };
    horde.parent = actor;
    horde.wounds = { value: 0, max: 10 };
    horde.characteristics = { tg: { baseMod: 3 } };
    const options = {
      penetration: 0, damageType: 'Impact', location: 'Body', devastatingRating: 2, magnitudeBonusDamage: 1
    };
    const hits = [3, 4].map(total => DamageCard.hit(options, { total }));
    ChatMessage.create.mockClear();

    await DamageCard.publish({}, 'Devastating weapon', { actor }, null, hits, { whisper: [] });

    expect(actor.update).toHaveBeenCalledWith({ 'system.wounds.value': 6 });
    const [{ content }] = ChatMessage.create.mock.calls[0];
    expect(content).toContain('Absorbed · Devastating +2 Magnitude damage');
    expect(content).toContain('Penetrated · Devastating +2 Magnitude damage');
  });

  test.each(['squad', 'solo'])('shows manual Cohesion damage only for a %s mode target', async mode => {
    const actor = { id: 'marine', name: 'Battle-Brother', type: 'character', system: { mode } };
    const hit = DamageCard.hit({ location: 'Body', damageType: 'Impact', devastatingRating: 3 }, { total: 0 });
    const notice = 'Devastating: 1 Cohesion damage (apply manually)';
    ChatMessage.create.mockClear();

    await DamageCard.publish({}, 'Devastating weapon', { actor }, { sceneId: 'scene', tokenId: 'marine' }, [hit], { whisper: [] });

    const [{ content }] = ChatMessage.create.mock.calls[0];
    expect(content.includes(notice)).toBe(mode === 'squad');
  });
});
