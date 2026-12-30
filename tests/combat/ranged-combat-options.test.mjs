import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { RangedCombatHelper } from '../../src/module/helpers/combat/ranged-combat.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { RATE_OF_FIRE_MODIFIERS, AIM_MODIFIERS, COMBAT_PENALTIES } from "../../src/module/helpers/constants/index.mjs";

function makeActor(bs = 40) {
  return {
    type: 'character',
    system: { characteristics: { bs: { value: bs } } },
    items: { get: jest.fn(() => null) }
  };
}

function setupQualityPack(qualityKeys = []) {
  const mockPack = {
    getDocument: jest.fn(async (id) => {
      if (qualityKeys.includes(id)) {
        return { _id: id, system: { key: id } };
      }
      return null;
    })
  };
  global.game.packs = new Map([['deathwatch.weapon-qualities', mockPack]]);
}

function makeWeapon(overrides = {}) {
  return {
    name: 'Bolter',
    system: {
      class: 'Basic',
      dmg: '1d10+5',
      dmgType: 'Explosive',
      penetration: '4',
      range: '100',
      rof: 'S/3/6',
      clip: '28',
      loadedAmmo: null,
      attachedQualities: [],
      attachedUpgrades: [],
      ...overrides
    }
  };
}

function baseOptions(overrides = {}) {
  return {
    hitValue: 30,
    aim: 0,
    autoFire: RATE_OF_FIRE_MODIFIERS.SINGLE,
    calledShot: 0,
    runningTarget: 0,
    miscModifier: 0,
    rangeMod: 0,
    rangeLabel: 'Normal',
    rofParts: ['S', '3', '6'],
    ...overrides
  };
}

describe('Ranged Combat with Preset Options', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupQualityPack([]);
  });

  function setupSelectorAttack() {
    const actor = makeActor();
    const standard = { type: 'ammunition', system: { capacity: { value: 12 } }, update: jest.fn() };
    const kraken = { type: 'ammunition', system: { capacity: { value: 8 } }, update: jest.fn() };
    actor.items = new Map([
      ['standard', standard], ['kraken', kraken],
      ['selector', { type: 'weapon-upgrade', system: { key: 'fire-selector' } }]
    ]);
    actor.sheet = { render: jest.fn() };
    const weapon = makeWeapon({
      loadedAmmo: 'kraken', effectivePenetration: 8, effectiveRange: 150,
      attachedUpgrades: [{ id: 'selector' }], fireSelectorAmmoIds: ['standard', 'kraken']
    });
    const switchMagazine = () => Object.assign(weapon.system, {
      loadedAmmo: 'standard', effectivePenetration: 5, effectiveRange: 100
    });
    return { actor, weapon, standard, kraken, switchMagazine };
  }

  describe('Overheats', () => {
    let previousCombat;
    let impactRoll;

    beforeEach(() => {
      previousCombat = game.combat;
      game.combat = { id: 'encounter', started: true, round: 3 };
      setupQualityPack(['overheats']);
      impactRoll = { total: 9, toMessage: jest.fn() };
      jest.spyOn(global, 'Roll').mockImplementation(formula => ({
        evaluate: async () => formula === '1d100' ? { total: 96 } : impactRoll
      }));
      jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
      jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
      jest.spyOn(CombatHelper, 'applyDamage').mockResolvedValue();
    });

    afterEach(() => {
      game.combat = previousCombat;
      jest.restoreAllMocks();
    });

    function makeOverheatingWeapon() {
      const weapon = makeWeapon({ clip: '—', equipped: true, attachedQualities: [{ id: 'overheats' }] });
      const flags = new Map();
      weapon.getFlag = (_scope, key) => flags.get(key);
      weapon.update = jest.fn(async changes => {
        for (const [path, value] of Object.entries(changes)) {
          if (path.startsWith('flags.deathwatch.')) flags.set(path.split('.').at(-1), value);
          if (path.startsWith('system.')) weapon.system[path.split('.').at(-1)] = value;
        }
      });
      return weapon;
    }

    it.each([
      [false, 'left', 'Left Arm'],
      [true, 'both', 'Right Arm']
    ])('applies Pen 0 Energy damage to the chosen or random arm (preset %s)', async (skipDialog, choice, location) => {
      const actor = makeActor();
      const weapon = makeOverheatingWeapon();
      jest.spyOn(Math, 'random').mockReturnValue(0.25);
      jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) => {
        const attack = buttons.find(button => button.action === 'attack');
        if (attack) {
          return attack.callback(null, null, {
            element: { querySelector: () => ({ value: '0', checked: false }) }
          });
        }
        return buttons.find(button => button.action === choice).callback();
      });

      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog });

      expect(CombatHelper.applyDamage).toHaveBeenCalledWith(actor, {
        damage: 9, damageType: 'Energy', penetration: 0, location
      });
      expect(global.Roll).toHaveBeenCalledWith('1d10+5');
      expect(CombatHelper.createAttackChatMessage.mock.lastCall[5].attackResult.hits).toBe(0);
      expect(weapon.system.jammed).toBeUndefined();

      global.Roll.mockClear();
      await RangedCombatHelper.attackDialog(actor, weapon);
      game.combat.round = 4;
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true });
      expect(global.Roll).not.toHaveBeenCalled();
      expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(false);
      game.combat.round = 5;
      expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(true);
      game.combat = { id: 'other-encounter', started: true, round: 3 };
      expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(true);
    });

    it('unequips a dropped weapon without damage and requires recovery after cooldown', async () => {
      const actor = makeActor();
      const weapon = makeOverheatingWeapon();
      jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) => (
        buttons.find(button => button.action === 'drop').callback()
      ));

      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true });

      expect(CombatHelper.applyDamage).not.toHaveBeenCalled();
      expect(global.Roll).toHaveBeenCalledTimes(1);
      expect(weapon.system.equipped).toBe(false);
      game.combat.round = 5;
      expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).message).toMatch(/recover/i);
      weapon.system.equipped = true;
      expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(true);
    });

    it('keeps an installed weapon mounted and leaves out-of-combat cooldown to the table', async () => {
      game.combat = null;
      setupQualityPack(['overheats', 'arm-weapon-mounting']);
      const actor = makeActor();
      const weapon = makeOverheatingWeapon();
      weapon.system.attachedQualities.push({ id: 'arm-weapon-mounting' });
      jest.replaceProperty(game, 'user', { ...game.user, id: 'player', isGM: false });
      CombatHelper.createAttackChatMessage.mockResolvedValue({ whisper: ['gm'], blind: true });
      jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) => {
        expect(buttons.map(button => button.action)).toEqual(['right', 'left', 'both']);
        return null;
      });

      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true });

      expect(weapon.update).not.toHaveBeenCalled();
      expect(CombatHelper.applyDamage).not.toHaveBeenCalled();
      expect(ChatMessage.create).toHaveBeenLastCalledWith(expect.objectContaining({
        whisper: ['gm'],
        blind: true,
        content: expect.stringContaining('second round after overheating')
      }));
    });
  });

  it.each([
    ['plasma-rifle', 90, 0], ['missile-pod', 90, 1], ['burst-cannon', 60, 2]
  ])('fires the Tau %s at its listed range using untracked ammunition', async (key, range, rof) => {
    const weapon = JSON.parse(readFileSync(new URL(`../../src/packs-source/weapons/tau/${key}.json`, import.meta.url)));
    setupQualityPack(['arm-weapon-mounting', 'tearing']);
    const actor = makeActor();
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({
      attackerToken: {}, targetToken: {}
    });
    const distance = jest.spyOn(CombatHelper, 'getTokenDistance').mockReturnValue(range);
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const roll = jest.spyOn(global, 'Roll').mockImplementation(() => ({ evaluate: async () => ({ total: 20 }) }));
    try {
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, rof });
      expect(weapon.system).toMatchObject({ clip: '—', reload: '—' });
      expect(chat.mock.lastCall[5].attackResult).toMatchObject({
        targetNumber: 40 + 10 * rof,
        damageProfile: { range, qualities: expect.arrayContaining(['arm-weapon-mounting']) }
      });
    } finally {
      for (const spy of [tokens, distance, chat, roll]) spy.mockRestore();
    }
  });

  it('rejects a stale selector dialog before rolling or deducting ammo', async () => {
    const { actor, weapon, standard, kraken, switchMagazine } = setupSelectorAttack();
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) => {
      switchMagazine();
      await buttons[0].callback(null, null, {
        element: { querySelector: () => ({ value: '0', checked: false }) }
      });
    });
    const originalRoll = global.Roll;
    global.Roll = jest.fn();
    try {
      await RangedCombatHelper.attackDialog(actor, weapon);
      expect(ui.notifications.warn).toHaveBeenCalledWith('The active magazine changed. Reopen the attack dialog.');
      expect(global.Roll).not.toHaveBeenCalled();
      expect(kraken.update).not.toHaveBeenCalled();
      expect(standard.update).not.toHaveBeenCalled();
    } finally {
      global.Roll = originalRoll;
      dialog.mockRestore();
    }
  });

  it.each([[0, false], [1, true], [2, true]])('captures Storm of Iron for fire option %i', async (rof, expected) => {
    const { actor, weapon } = setupSelectorAttack();
    actor.items.set('talent', { type: 'talent', name: 'Storm of Iron' });
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    const roll = jest.spyOn(global, 'Roll').mockImplementation(() => ({ evaluate: async () => ({ total: 20 }) }));
    try {
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, rof });
      const profile = chat.mock.calls[0][5].attackResult.damageProfile;
      expect(Boolean(profile.stormOfIron)).toBe(expected);
    } finally {
      for (const spy of [tokens, chat, roll]) spy.mockRestore();
    }
  });

  it('keeps the attack profile and deducts from Kraken after a switch during the roll', async () => {
    const { actor, weapon, standard, kraken, switchMagazine } = setupSelectorAttack();
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    const originalRoll = global.Roll;
    global.Roll = jest.fn(() => ({ evaluate: async () => {
      switchMagazine();
      return { total: 30 };
    } }));
    try {
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true });
      expect(chat.mock.calls[0][5].attackResult.damageProfile).toMatchObject({ penetration: 8, range: 150 });
      expect(kraken.update).toHaveBeenCalledWith({ 'system.capacity.value': 7 });
      expect(standard.update).not.toHaveBeenCalled();
    } finally {
      global.Roll = originalRoll;
      chat.mockRestore();
      tokens.mockRestore();
    }
  });

  it('records the original shot and weapon profile for an ordinary ranged attack', async () => {
    setupQualityPack(['accurate']);
    const actor = makeActor(60);
    const hellfire = JSON.parse(readFileSync(new URL('../../src/packs-source/ammunition/clip-hellfire.json', import.meta.url)));
    hellfire.update = jest.fn();
    const standard = { type: 'ammunition', system: { capacity: { value: 8 } }, update: jest.fn() };
    actor.items = new Map([[hellfire._id, hellfire], ['standard', standard]]);
    actor.sheet = { render: jest.fn() };
    const weapon = makeWeapon({
      loadedAmmo: hellfire._id, effectivePenetration: 8, attachedQualities: [{ id: 'accurate' }]
    });
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    const originalRoll = global.Roll;
    global.Roll = jest.fn(() => ({ evaluate: async () => {
      Object.assign(weapon.system, { loadedAmmo: 'standard', effectivePenetration: 4, attachedQualities: [] });
      return { total: 40, render: async () => '' };
    } }));
    try {
      ChatMessage.create.mockClear();
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, aim: 1 });
      const [{ flags }] = ChatMessage.create.mock.calls.at(-1);
      expect(flags.deathwatch.attackResult).toMatchObject({
        fireMode: 'single', effectiveAim: 10, degreesOfSuccess: 4, targetNumber: 80,
        damageProfile: {
          weaponClass: 'basic', penetration: 8, qualities: ['accurate'],
          furyThreshold: 9, ignoresNaturalArmour: true, magnitudeModifierBonus: 1
        }
      });
      expect(hellfire.update).toHaveBeenCalledWith({ 'system.capacity.value': 11 });
      expect(standard.update).not.toHaveBeenCalled();
    } finally {
      global.Roll = originalRoll;
      tokens.mockRestore();
    }
  });

  describe('Deathwatch Suspensor', () => {
    const suspensor = JSON.parse(readFileSync(new URL(
      '../../src/packs-source/weapon-upgrades/deathwatch-suspensor.json', import.meta.url
    ), 'utf8'));

    function setupSuspensorAttack() {
      const actor = makeActor();
      const ammo = { type: 'ammunition', system: { capacity: { value: 12 } }, update: jest.fn() };
      actor.items = new Map([['ammo', ammo], ['suspensor', suspensor]]);
      actor.sheet = { render: jest.fn() };
      const weapon = makeWeapon({ class: 'Heavy', loadedAmmo: 'ammo', attachedUpgrades: [{ id: 'suspensor' }] });
      weapon.parent = actor;
      return { actor, weapon };
    }

    it.each([
      ['semi-auto', 1, 50, 40],
      ['full-auto', 2, 60, 30]
    ])('preserves the full %s bonus while moving only for the upgraded Heavy weapon', async (_mode, rof, bracedTarget, movingTarget) => {
      const { actor, weapon } = setupSuspensorAttack();
      const unupgraded = { ...weapon, system: { ...weapon.system, attachedUpgrades: [] } };
      const basic = { ...weapon, system: { ...weapon.system, class: 'Basic' } };
      const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
      const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
      const originalRoll = global.Roll;
      global.Roll = jest.fn(() => ({ evaluate: async () => ({ total: 25 }) }));

      try {
        for (const [firedWeapon, moving, targetNumber] of [
          [weapon, false, bracedTarget], [weapon, true, bracedTarget],
          [unupgraded, true, movingTarget], [basic, true, movingTarget]
        ]) {
          await RangedCombatHelper.attackDialog(actor, firedWeapon, { skipDialog: true, rof, moving });
          expect(chat).toHaveBeenCalledTimes(1);
          expect(chat.mock.lastCall[5].attackResult.targetNumber).toBe(targetNumber);
          chat.mockClear();
        }
      } finally {
        global.Roll = originalRoll;
        chat.mockRestore();
        tokens.mockRestore();
      }
    });

    it('shows automatic bracing and Half Action bursts and enables preset movement in the dialog', async () => {
      const { actor, weapon } = setupSuspensorAttack();
      const moving = { checked: false, disabled: false };
      const movingLabel = {};
      const elements = {
        '#autoFire': { value: '0', addEventListener: jest.fn() },
        '#moving': moving,
        '#movingGroup': { style: {}, querySelector: () => movingLabel },
        '#movingPenalty': {},
        '#movingIcon': { classList: { replace: jest.fn() } }
      };
      const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ content, render }) => {
        expect(content).toContain('Counts as braced');
        expect(content).toMatch(/Semi-Auto[^<]*Half Action/);
        expect(content).toMatch(/Full-Auto[^<]*Half Action/);
        render(null, { element: { querySelector: selector => elements[selector] ?? null } });
        expect(moving).toMatchObject({ checked: true, disabled: false });
        expect(elements['#movingPenalty'].textContent).toBe('(no penalty)');
      });

      try {
        await RangedCombatHelper.attackDialog(actor, weapon, { rof: 2, moving: true });
        expect(dialog).toHaveBeenCalledTimes(1);
      } finally {
        dialog.mockRestore();
      }
    });
  });

  describe.each([
    ['without a Fire Selector', []],
    ['with a Fire Selector', [{ id: 'selector' }]]
  ])('sight bonuses %s', (_setup, selectorUpgrades) => {
    const readSight = key => JSON.parse(readFileSync(
      new URL(`../../src/packs-source/weapon-upgrades/${key}.json`, import.meta.url), 'utf8'
    ));
    const redDot = readSight('red-dot-laser-sight');
    const motionPredictor = readSight('motion-predictor');

    it.each([
      ['single shot', 0, 'S/3/6', 8, 1, 50, 40],
      ['semi-auto', 1, 'S/3/6', 8, 3, 50, 60],
      ['full-auto', 2, 'S/3/6', 8, 6, 60, 70],
      ['semi-auto firing the last round', 1, 'S/1/6', 1, 1, 50, 60],
      ['full-auto firing the last round', 2, 'S/3/1', 1, 1, 60, 70]
    ])('use the selected mode for %s', async (_mode, rofOption, rof, capacity, rounds, redDotTarget, motionTarget) => {
      const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
      const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
      const originalRoll = global.Roll;
      global.Roll = jest.fn(() => ({ evaluate: async () => ({ total: 30 }) }));

      try {
        for (const [sight, targetNumber] of [[redDot, redDotTarget], [motionPredictor, motionTarget]]) {
          const { actor, weapon, kraken } = setupSelectorAttack();
          kraken.system.capacity.value = capacity;
          actor.items.set(sight._id, sight);
          weapon.system.rof = rof;
          weapon.system.attachedUpgrades = [...selectorUpgrades, { id: sight._id }];

          await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, rof: rofOption });

          expect(chat).toHaveBeenCalledTimes(1);
          expect(chat.mock.lastCall[5]).toMatchObject({ roundsFired: rounds, attackResult: { targetNumber } });
          expect(kraken.update).toHaveBeenCalledWith({ 'system.capacity.value': capacity - rounds });
          chat.mockClear();
        }
      } finally {
        global.Roll = originalRoll;
        chat.mockRestore();
        tokens.mockRestore();
      }
    });
  });

  it.each([
    ['magazine', 20],
    ['backpack', 250]
  ])('loses one round from a %s on a full-auto jam, even at a high attack target', async (_supply, capacity) => {
    const actor = makeActor(80);
    const ammo = { system: { capacity: { value: capacity } }, update: jest.fn() };
    actor.items.get.mockReturnValue(ammo);
    actor.sheet = { render: jest.fn() };
    const weapon = makeWeapon({ loadedAmmo: 'ammo' });
    weapon.update = jest.fn();
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    const originalRoll = global.Roll;
    global.Roll = jest.fn(() => ({ evaluate: async () => ({ total: 96 }) }));

    try {
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, rof: 2 });

      expect(weapon.update).toHaveBeenCalledWith({
        'system.jammed': true, 'system.jammedAmmoId': 'ammo', 'flags.deathwatch.jammedBurstSize': 6
      });
      expect(ammo.update.mock.calls).toEqual([[{ 'system.capacity.value': capacity - 1 }]]);
      expect(chat.mock.calls[0][5].attackResult.hits).toBe(0);
    } finally {
      global.Roll = originalRoll;
      chat.mockRestore();
      tokens.mockRestore();
    }
  });

  it.each([
    ['successful attack', false, false],
    ['jam and premature detonation', true, true]
  ])('finalizes a %s once through either entry point', async (_label, isJammed, hasPrematureDetonation) => {
    const actor = makeActor();
    const ammo = { system: { capacity: { value: 8 } }, update: jest.fn() };
    actor.items.get.mockReturnValue(ammo);
    actor.sheet = { render: jest.fn() };
    const weapon = makeWeapon({ loadedAmmo: 'ammo' });
    weapon.update = jest.fn();
    const roll = { total: 30, toMessage: jest.fn() };
    const resolve = jest.spyOn(RangedCombatHelper, 'resolveRangedAttack').mockResolvedValue({
      hitsTotal: isJammed ? 0 : 1, targetNumber: 40, isJammed, hasPrematureDetonation,
      roundsFired: 1, ammoExpended: 1, modifierParts: [], hitsParts: []
    });
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const damage = jest.spyOn(CombatHelper, 'applyDamage').mockResolvedValue();
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) => {
      await buttons[0].callback(null, null, {
        element: { querySelector: () => ({ value: '0', checked: false }) }
      });
    });
    const rollClass = global.Roll;
    global.Roll = jest.fn(() => ({ evaluate: async () => roll }));

    try {
      await RangedCombatHelper.attackDialog(actor, weapon);
      const dialogChat = chat.mock.calls[0];
      expect(chat).toHaveBeenCalledTimes(1);
      expect(ammo.update).toHaveBeenCalledTimes(1);
      expect(ammo.update).toHaveBeenCalledWith({ 'system.capacity.value': 7 });
      expect(weapon.update).toHaveBeenCalledTimes(isJammed ? 1 : 0);
      expect(damage).toHaveBeenCalledTimes(hasPrematureDetonation ? 1 : 0);

      jest.clearAllMocks();
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true });
      expect(chat.mock.calls).toEqual([dialogChat]);
      expect(ammo.update.mock.calls).toEqual([[{ 'system.capacity.value': 7 }]]);
      expect(weapon.update).toHaveBeenCalledTimes(isJammed ? 1 : 0);
      expect(damage).toHaveBeenCalledTimes(hasPrematureDetonation ? 1 : 0);
    } finally {
      global.Roll = rollClass;
      for (const spy of [resolve, tokens, chat, damage, dialog]) spy.mockRestore();
    }
  });

  describe('Option mapping to resolveRangedAttack', () => {
    it('maps rof: 0 to SINGLE', async () => {
      const autoFire = CombatDialogHelper.mapRofOption(0);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ autoFire })
      );
      expect(result.roundsFired).toBe(1);
    });

    it('maps rof: 1 to SEMI_AUTO', async () => {
      const autoFire = CombatDialogHelper.mapRofOption(1);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ hitValue: 10, autoFire })
      );
      expect(result.roundsFired).toBe(3);
      expect(result.targetNumber).toBe(50); // 40 BS + 10 Semi-Auto
    });

    it('maps rof: 2 to FULL_AUTO', async () => {
      const autoFire = CombatDialogHelper.mapRofOption(2);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ hitValue: 10, autoFire })
      );
      expect(result.roundsFired).toBe(6);
      expect(result.targetNumber).toBe(60); // 40 BS + 20 Full-Auto
    });

    it('maps aim: 1 to HALF aim', async () => {
      const aim = CombatDialogHelper.mapAimOption(1);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ aim })
      );
      expect(result.targetNumber).toBe(50); // 40 BS + 10 Half Aim
    });

    it('maps aim: 2 to FULL aim', async () => {
      const aim = CombatDialogHelper.mapAimOption(2);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ aim })
      );
      expect(result.targetNumber).toBe(60); // 40 BS + 20 Full Aim
    });

    it('applies calledShot penalty', async () => {
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ calledShot: COMBAT_PENALTIES.CALLED_SHOT })
      );
      expect(result.targetNumber).toBe(20); // 40 BS - 20 Called Shot
    });

    it('applies runningTarget penalty', async () => {
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ runningTarget: COMBAT_PENALTIES.RUNNING_TARGET })
      );
      expect(result.targetNumber).toBe(20); // 40 BS - 20 Running Target
    });

    it('applies miscModifier', async () => {
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({ miscModifier: 30 })
      );
      expect(result.targetNumber).toBe(70); // 40 BS + 30 Misc
    });

    it('combines multiple options', async () => {
      const aim = CombatDialogHelper.mapAimOption(2);
      const autoFire = CombatDialogHelper.mapRofOption(1);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({
          aim,
          autoFire,
          calledShot: COMBAT_PENALTIES.CALLED_SHOT,
          miscModifier: 10
        })
      );
      // 40 BS + 20 Full Aim + 10 Semi-Auto - 20 Called Shot + 10 Misc = 60
      expect(result.targetNumber).toBe(60);
    });
  });

  describe('RoF validation', () => {
    it('rejects Full-Auto on S/3/- weapon', () => {
      const weapon = makeWeapon({ rof: 'S/3/-' });
      const result = CombatDialogHelper.validateRofOption(2, weapon, makeActor());
      expect(result.valid).toBe(false);
    });

    it('accepts Single on any weapon', () => {
      const weapon = makeWeapon({ rof: 'S/-/-' });
      const result = CombatDialogHelper.validateRofOption(0, weapon, makeActor());
      expect(result.valid).toBe(true);
    });
  });

  describe('Modifier parts with preset options', () => {
    it('includes all preset modifiers in breakdown', async () => {
      const aim = CombatDialogHelper.mapAimOption(1);
      const autoFire = CombatDialogHelper.mapRofOption(1);
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(40), makeWeapon(), baseOptions({
          aim, autoFire, calledShot: COMBAT_PENALTIES.CALLED_SHOT,
          runningTarget: COMBAT_PENALTIES.RUNNING_TARGET, miscModifier: 15
        })
      );
      expect(result.modifierParts).toContain('40 Base BS');
      expect(result.modifierParts.some(p => p.includes('Aim'))).toBe(true);
      expect(result.modifierParts.some(p => p.includes('Rate of Fire'))).toBe(true);
      expect(result.modifierParts.some(p => p.includes('Called Shot'))).toBe(true);
      expect(result.modifierParts.some(p => p.includes('Running Target'))).toBe(true);
      expect(result.modifierParts.some(p => p.includes('Misc'))).toBe(true);
    });
  });

  describe('Semi-Auto hits with preset', () => {
    it('calculates correct hits on semi-auto preset', async () => {
      const autoFire = CombatDialogHelper.mapRofOption(1);
      // BS 60, hitValue 10 → target 70, DoS = 6, semi = 1 + 3 = 4, capped at 3
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(60), makeWeapon({ rof: 'S/3/-' }), baseOptions({
          hitValue: 10, autoFire, rofParts: ['S', '3', '-']
        })
      );
      expect(result.roundsFired).toBe(3);
      expect(result.hitsTotal).toBe(3);
    });
  });

  describe('Full-Auto hits with preset', () => {
    it('calculates correct hits on full-auto preset', async () => {
      const autoFire = CombatDialogHelper.mapRofOption(2);
      // BS 60, hitValue 10 → target 80, DoS = 7, full = 1 + 7 = 8, capped at 6
      const result = await RangedCombatHelper.resolveRangedAttack(
        makeActor(60), makeWeapon({ rof: 'S/3/6' }), baseOptions({
          hitValue: 10, autoFire, rofParts: ['S', '3', '6']
        })
      );
      expect(result.roundsFired).toBe(6);
      expect(result.hitsTotal).toBe(6);
    });
  });
});
