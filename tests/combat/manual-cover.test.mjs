import { jest } from '@jest/globals';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { ChatMessageBuilder } from '../../src/module/helpers/ui/chat-message-builder.mjs';

describe('manual ranged cover', () => {
  it.each([[{ penetration: 8 }, 8], [undefined, 5]])('uses recorded penetration when present', async (damageProfile, pen) => {
    const wait = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockResolvedValue();
    ChatMessage.create.mockClear();
    const originalRoll = global.Roll;
    global.Roll = jest.fn(() => ({ evaluate: async () => ({ total: 12, toMessage: jest.fn() }) }));
    const actor = { items: [], system: { characteristics: {}, canRighteousFury: () => false } };
    const weapon = { name: 'Bolter', system: { dmg: '1d10', class: 'Basic', penetration: 5 } };
    try {
      await CombatHelper.weaponDamageRoll(actor, weapon, { attackResult: { hits: 1, damageProfile } });
      const values = { '#attackRoll': '24', '#targetNumber': '50', '#numHits': '1' };
      await wait.mock.calls[0][0].buttons[0].callback(null, null, {
        element: { querySelector: selector => ({ value: values[selector] }) }
      });
      expect(ChatMessage.create.mock.calls[0][0].content).toContain("Pen " + pen);
    } finally {
      global.Roll = originalRoll;
      wait.mockRestore();
    }
  });

  test('applies penetration once to the combined protection', () => {
    const result = CombatDialogHelper.calculateDamageResult({
      damage: 18, armorValue: 8, coverArmorPoints: 4, penetration: 5, toughnessBonus: 4
    });
    expect(result).toMatchObject({ effectiveArmor: 7, woundsTaken: 7 });
  });

  test('doubles armour and cover for Scatter at long range', () => {
    const result = CombatDialogHelper.calculateDamageResult({
      damage: 25, armorValue: 6, coverArmorPoints: 4, penetration: 2,
      isScatter: true, isLongOrExtremeRange: true
    });
    expect(result.effectiveArmor).toBe(18);
  });

  test('keeps the GM-entered cover AP when applying the Primitive worn armour multiplier', () => {
    const result = CombatDialogHelper.calculateDamageResult({
      damage: 25, armorValue: 6, coverArmorPoints: 4, penetration: 2, isPrimitive: true
    });
    expect(result.effectiveArmor).toBe(14);
  });

  test('shows cover on the protected hit and carries it into Apply Damage', () => {
    const button = ChatMessageBuilder.createDamageApplyButton({
      damage: 18, penetration: 5, location: 'Left Leg', targetId: 'target', coverArmorPoints: 4
    });
    const covered = ChatMessageBuilder.createDamageFlavor('Bolter', 2, 2, 'Left Leg', 2, 5, false, 0, button, 4);
    const exposed = ChatMessageBuilder.createDamageFlavor('Bolter', 1, 2, 'Body', 2, 5, false, 0);

    expect(covered).toContain('Left Leg · +4 AP from cover');
    expect(covered).toContain('data-cover-armor-points="4"');
    expect(exposed).not.toContain('from cover');
  });

  test('uses the collapsed damage dialog to apply cover only to the matching burst hit', async () => {
    const wait = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockResolvedValue();
    ChatMessage.create.mockClear();
    const originalRoll = global.Roll;
    global.Roll = class {
      async evaluate() { return { total: 18 }; }
    };
    const targetToken = { id: 'marine-token', parent: { id: 'gate' }, actor: { id: 'marine', name: 'Marine', type: 'character' } };
    const actor = { items: [], system: { characteristics: {}, canRighteousFury: () => false } };
    const weapon = { name: 'Bolter', system: { dmg: '1d10', class: 'Basic' } };
    try {
      await CombatHelper.weaponDamageRoll(actor, weapon, {
        targetToken, attackResult: { roll: 24, targetNumber: 50, hits: 3, calledShotLocation: 'Left Leg' }
      });
      const { content, buttons } = wait.mock.calls[0][0];
      expect(content).toContain('<details>');
      expect(content.match(/data-cover-location=/g)).toHaveLength(6);
      expect(content).toMatch(/<label for="cover-ap-\d+">Left Leg<\/label>/);
      const values = { '#attackRoll': '24', '#targetNumber': '50', '#numHits': '3', '#miscDamageModifier': '' };
      await buttons[0].callback(null, null, { element: {
        querySelector: selector => ({ value: values[selector] }),
        querySelectorAll: () => [{ dataset: { coverLocation: 'Left Leg' }, validity: {}, value: '4' }]
      } });
      expect(ChatMessage.create).toHaveBeenCalledTimes(1);
      const { content: card, flags } = ChatMessage.create.mock.calls[0][0];
      expect(card.match(/class="dw-apply-hit"/g)).toHaveLength(3);
      expect(card).toContain('Cover 4 AP');
      expect(flags.deathwatch.damageCard.tokenInfo).toEqual({ sceneId: 'gate', tokenId: 'marine-token' });
      expect(flags.deathwatch.damageCard.hits.map(hit => hit.coverArmorPoints)).toEqual([4, 0, 0]);

      await CombatHelper.weaponDamageRoll(actor, weapon, {
        targetToken: { actor: { id: 'horde', name: 'Horde', type: 'horde' } }
      });
      expect(wait.mock.calls[1][0].content).not.toContain('<summary>Cover</summary>');
    } finally {
      global.Roll = originalRoll;
      wait.mockRestore();
    }
  });
});
