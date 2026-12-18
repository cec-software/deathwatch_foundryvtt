import { jest } from '@jest/globals';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { DamageCard } from '../../src/module/helpers/ui/damage-card.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';

describe('weapon damage cards', () => {
  test('publishes one private damage card for a five-hit burst with successful and failed Fury', async () => {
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
      const weapon = { name: 'Boltgun', system: { dmg: '1d10 + 12', class: 'Basic', penetration: 5 } };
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
      expect(message.rolls).toHaveLength(11);
    } finally {
      global.Roll = originalRoll;
      game.user = originalUser;
      wait.mockRestore();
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
});
