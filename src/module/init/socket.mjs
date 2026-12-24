import { CohesionPanel } from "../ui/cohesion-panel.mjs";
import { ModeHelper } from "../helpers/mode-helper.mjs";
import { NecronReanimation } from "../helpers/combat/necron-reanimation.mjs";
import { FoundryAdapter } from "../helpers/foundry-adapter.mjs";
import { FireHelper } from "../helpers/combat/fire-helper.mjs";
import { Logger } from "../helpers/logger.mjs";
import { RollExecutor } from "../helpers/roll-executor.mjs";
import { SkillHelper } from "../helpers/character/skill-helper.mjs";
import { DWConfig } from "../helpers/config.mjs";
import { CombatHelper } from "../helpers/combat/combat.mjs";
import { CombatRouter } from "../helpers/combat/combat-router.mjs";
import { ForceChannel } from "../helpers/combat/force-channel.mjs";
import { ErrorHandler } from "../helpers/error-handler.mjs";
import { Sanitizer } from "../helpers/sanitizer.mjs";
import { DamageCard } from "../helpers/ui/damage-card.mjs";
import { CHARACTERISTICS, CHARACTERISTIC_LABELS } from "../helpers/constants/characteristic-constants.mjs";

/**
 * Handles socket communication for player-initiated world setting changes.
 */
export class SocketHandler {
  /**
   * Initialize socket communication
   */
  static initialize() {
    // Register socket namespace
    if (game.deathwatch) {
      game.deathwatch.socket = `system.deathwatch`;
    }

    // Register socket listener
    this._registerSocketListener();
    this._registerForceChannelHook();

    // Register hooks for settings changes
    this._registerSettingsHooks();

    // Register hooks for actor updates
    this._registerActorUpdateHooks();

    this._registerRecoveryTurnHook();
  }

  /**
   * Listen for socket messages (GM processes player requests)
   */
  static _registerSocketListener() {
    game.socket.on('system.deathwatch', async (data) => {
      if (data.type === 'activateSquadAbility' && game.user.isGM) {
        const actor = game.actors.get(data.actorId);
        const ability = actor?.items.get(data.abilityId);
        if (actor && ability) {
          await CohesionPanel.activateSquadAbility(actor, ability);
        }
      }

      if (data.type === 'deactivateSquadAbility' && game.user.isGM) {
        const active = game.settings.get('deathwatch', 'activeSquadAbilities') || [];
        if (data.index >= 0 && data.index < active.length) {
          const removed = active[data.index];
          active.splice(data.index, 1);
          await game.settings.set('deathwatch', 'activeSquadAbilities', active);
          await ChatMessage.create({ content: ModeHelper.buildDeactivationMessage(removed.abilityName) });
        }
      }

      if (data.type === 'applyActorDamage' && game.user.isGM
        && (!game.users?.activeGM || game.users.activeGM.id === game.user.id)) {
        const tokenInfo = data.damageOptions?.tokenInfo;
        const actor = tokenInfo
          ? game.scenes.get(tokenInfo.sceneId)?.tokens.get(tokenInfo.tokenId)?.actor
          : game.actors.get(data.actorId);
        if (actor) {
          // Armour and Toughness bypass is only granted by the Force workflow.
          await actor.system.receiveDamage({ ...data.damageOptions, ignoresArmourAndToughness: false });
        }
      }

      if (data.type === 'applyHordeBatchDamage' && game.user.isGM && game.users?.activeGM?.id === game.user.id) {
        const token = data.tokenUuid ? await fromUuid(data.tokenUuid) : undefined;
        const actor = data.tokenUuid ? token?.actor : game.actors.get(data.actorId);
        if (actor && actor.type === 'horde') {
          await actor.system.receiveBatchDamage(data.hits, token, data.combatId, data.chat);
        }
      }

      if (data.type === 'flameDodgePrompt' && game.user.isGM) {
        await handleFlameDodgePrompt(data);
      }

      if (data.type === 'tah-action' && game.user.isGM) {
        await handleTAHSocketAction(data);
      }
    });
  }

  static _registerForceChannelHook() {
    Hooks.on('createChatMessage', async (message, _options, userId) => {
      if (!game.user.isGM || game.users?.activeGM?.id !== game.user.id) return;
      const request = message.getFlag('deathwatch', 'forceChannelRequest');
      if (!request || !message.whisper?.includes(game.user.id)) return;
      // Foundry supplies the creating user through the document lifecycle hook.
      await ErrorHandler.wrap(data => ForceChannel.resolve(data, game.users.get(userId)), 'Force Channel')(request);
    });
  }

  /**
   * Re-render Cohesion panel when settings change
   */
  static _registerSettingsHooks() {
    Hooks.on('updateSetting', (setting) => {
      // Re-render panel on cohesion-related settings changes
      if (['deathwatch.cohesion', 'deathwatch.squadLeader', 'deathwatch.cohesionModifier', 'deathwatch.activeSquadAbilities'].includes(setting.key)) {
        const panel = CohesionPanel.getInstance();
        if (panel.rendered) panel.render(false);
      }

      // Auto-drop to Solo Mode when cohesion reaches zero
      if (setting.key === 'deathwatch.cohesion' && game.user.isGM) {
        const cohesion = game.settings.get('deathwatch', 'cohesion');
        if (cohesion.value <= 0) {
          CohesionPanel.dropAllToSoloMode();
        }
      }
    });
  }

  /**
   * Re-render Cohesion panel when a character's mode changes
   */
  static _registerActorUpdateHooks() {
    Hooks.on('updateActor', (actor, changes) => {
      if (actor.type === 'character' && changes.system?.mode !== undefined) {
        const panel = CohesionPanel.getInstance();
        if (panel.rendered) panel.render(false);
      }
    });
  }

  static _registerRecoveryTurnHook() {
    Hooks.on('combatTurnChange', (combat, prior, current) => ErrorHandler.wrap(
      () => NecronReanimation.onTurnChange(combat, prior, current), 'Combat Recovery'
    )());
  }
}

/**
 * Handle Token Action HUD socket actions (GM only)
 * Processes player-initiated actions on GM-owned actors
 * Delegates to same methods as RollHandler for consistency
 *
 * @param {Object} data - Socket message data
 * @param {string} data.actorId - Actor ID
 * @param {string} data.encodedValue - Encoded action value (type|id or type|subtype|id)
 */
export async function handleTAHSocketAction(data) {
  // Only GM processes TAH socket actions
  if (!game.user.isGM) {
    return;
  }

  const actor = game.actors.get(data.actorId);
  if (!actor) {
    Logger.debug(`TAH Socket: Actor not found: ${data.actorId}`);
    return;
  }

  const decoded = _decodeValue(data.encodedValue);

  // Route to appropriate handler based on action type
  switch (decoded.type) {
    case 'weapon':
      await _handleWeaponAction(actor, decoded);
      break;
    case 'skill':
      await _handleSkillAction(actor, decoded);
      break;
    case 'characteristic':
      await _handleCharacteristicAction(actor, decoded);
      break;
    case 'combat-action':
      await _handleCombatAction(actor, decoded);
      break;
    default:
      Logger.debug(`TAH Socket: Unknown action type: ${decoded.type}`);
  }
}

/**
 * Decode TAH encoded value string
 * Format: "type|id" or "type|id|subaction" or "combat-action|unjam|weaponId"
 *
 * @param {string} encodedValue - Encoded value string
 * @returns {Object} Decoded action object with type, id, and optional subaction
 */
function _decodeValue(encodedValue) {
  const parts = encodedValue.split('|');

  if (parts.length >= 2) {
    return {
      type: parts[0],
      id: parts[1],
      subaction: parts[2] || null
    };
  }

  return { type: 'unknown', id: null, subaction: null };
}

/**
 * Handle combat action (unjam, etc.)
 * Format: "combat-action|unjam|weaponId"
 *
 * @param {Actor} actor - Actor performing action
 * @param {Object} decoded - Decoded action { type: 'combat-action', id: 'unjam', subaction: weaponId }
 */
async function _handleCombatAction(actor, decoded) {
  const actionType = decoded.id;
  const weaponId = decoded.subaction;

  if (actionType === 'unjam') {
    // Find jammed weapon
    const jammedWeapons = actor.items.filter(i => i.type === 'weapon' && i.system.jammed);

    // If weaponId provided, use that specific weapon
    let weapon;
    if (weaponId) {
      weapon = actor.items.get(weaponId);
      if (!weapon || !weapon.system.jammed) {
        Logger.debug(`TAH Socket: Weapon ${weaponId} not found or not jammed`);
        return;
      }
    } else if (jammedWeapons.length > 0) {
      // Use first jammed weapon
      weapon = jammedWeapons[0];
    } else {
      Logger.debug('TAH Socket: No jammed weapons found');
      return;
    }

    await CombatHelper.clearJam(actor, weapon);
  }
}

/**
 * Handle weapon attack action
 * Delegates to CombatRouter (same as RollHandler)
 *
 * @param {Actor} actor - Actor performing attack
 * @param {Object} decoded - Decoded action { type, id, subaction }
 */
async function _handleWeaponAction(actor, decoded) {
  const weaponId = decoded.id;
  const weapon = actor.items.get(weaponId);

  if (!weapon) {
    return; // Fail silently - weapon not found
  }

  await CombatRouter.executeAttack(actor, weapon);
}

/**
 * Handle skill test action
 * Delegates to RollExecutor.showSkillDialog (same as RollHandler)
 *
 * @param {Actor} actor - Actor performing skill test
 * @param {Object} decoded - Decoded action { type, id }
 */
async function _handleSkillAction(actor, decoded) {
  const skillKey = decoded.id;
  const { skills, characteristics } = actor.system;
  const isLegacy = Array.isArray(skills);
  const skill = isLegacy ? skills.find(s => s.key === skillKey) : skills?.[skillKey];

  if (!skill) {
    return; // Fail silently - skill not found
  }

  const label = skill.label || DWConfig.Skills[skillKey] || skillKey;
  const total = isLegacy ? skill.total : SkillHelper.calculateSkillTarget(skill, characteristics);
  await RollExecutor.showSkillDialog(actor, skill, label, total);
}

/**
 * Handle characteristic test action
 * Delegates to RollExecutor.showCharacteristicDialog (same as RollHandler)
 *
 * @param {Actor} actor - Actor performing characteristic test
 * @param {Object} decoded - Decoded action { type, id }
 */
async function _handleCharacteristicAction(actor, decoded) {
  const legacyKeys = {
    weaponSkill: CHARACTERISTICS.WS,
    ballisticSkill: CHARACTERISTICS.BS,
    strength: CHARACTERISTICS.STR,
    toughness: CHARACTERISTICS.TG,
    agility: CHARACTERISTICS.AG,
    intelligence: CHARACTERISTICS.INT,
    perception: CHARACTERISTICS.PER,
    willpower: CHARACTERISTICS.WIL,
    fellowship: CHARACTERISTICS.FS
  };
  const charKey = Object.hasOwn(legacyKeys, decoded.id) ? legacyKeys[decoded.id] : decoded.id;
  if (!Object.hasOwn(CHARACTERISTIC_LABELS, charKey)) return;
  const characteristics = actor.system.characteristics;
  const characteristic = characteristics?.[charKey] ?? characteristics?.[decoded.id];
  const value = characteristic?.value ?? characteristic?.total;
  if (value === undefined) return;

  await RollExecutor.showCharacteristicDialog(
    actor, charKey, CHARACTERISTIC_LABELS[charKey], { ...characteristic, value }
  );
}

/**
 * GM-only handler for flame dodge prompt.
 * Invoked via socket when player initiates flame attack against individual target.
 * @param {Object} data - Socket data
 */
export async function handleFlameDodgePrompt(data) {
  const { targetName, damageFormula, penetration, damageType, sourceTokenId, targetTokenId, sceneId,
    toxicTest, devastatingRating, canIgnite = true, deadlySnare = false } = data;

  // Resolve tokens
  const scene = game.scenes.get(sceneId);
  if (!scene) return;

  const sourceTokenDoc = scene.tokens.get(sourceTokenId);
  const targetTokenDoc = scene.tokens.get(targetTokenId);
  if (!sourceTokenDoc || !targetTokenDoc) return;

  const targetActor = targetTokenDoc.actor;
  if (!targetActor) return;
  const ag = targetActor.system.characteristics?.ag?.value || 0;
  const title = canIgnite ? '🔥 Dodge Flame' : 'Dodge Web';

  const dodgeContent = `
    <div style="margin-bottom: 8px;"><strong>${title}: ${Sanitizer.escape(targetName)}</strong></div>
    <div class="form-group">
      <label>AG: ${ag}</label>
    </div>
    <div class="form-group">
      <label>Misc Modifier:</label>
      <input type="number" id="dodgeMod" value="0" style="width: 60px;" />
    </div>
  `;

  // GM sees dodge dialog
  return foundry.applications.api.DialogV2.wait({
    window: { title: `${title}: ${targetName}` },
    content: dodgeContent,
    rejectClose: false,
    buttons: [
      {
        label: 'Roll Dodge', action: 'roll',
        callback: (event, button, dodgeDialog) =>
          _handleFlameDodgeRoll(targetActor, targetName, ag, dodgeDialog, damageFormula, penetration, damageType,
            { toxicTest, devastatingRating, canIgnite, deadlySnare })
      },
      { label: 'Cancel', action: 'cancel' }
    ]
  });
}

/**
 * Handle flame dodge roll and subsequent damage/catch fire tests.
 * @private
 */
async function _handleFlameDodgeRoll(targetActor, targetName, ag, dodgeDialog, damageFormula, penetration, damageType,
  { toxicTest, devastatingRating, canIgnite, deadlySnare }) {
  const dodgeMod = parseInt(dodgeDialog.element.querySelector('#dodgeMod').value) || 0;
  const dodgeRoll = await new Roll('1d100').evaluate();
  const dodgeResult = FireHelper.resolveDodgeFlameTest(ag, dodgeRoll.total, dodgeMod);
  const dodgeFlavor = FireHelper.buildDodgeFlameFlavor(Sanitizer.escape(targetName), ag, dodgeResult, dodgeMod, canIgnite);
  const cohesion = dodgeResult.success ? '' : DamageCard.devastatingCohesionNotice(targetActor, devastatingRating);

  await dodgeRoll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: targetActor }),
    flavor: cohesion ? `${dodgeFlavor}<p>${cohesion}</p>` : dodgeFlavor,
    rollMode: game.settings.get('core', 'rollMode')
  });

  if (!dodgeResult.success) {
    // Apply damage
    const damageRoll = await new Roll(damageFormula).evaluate();
    const damage = damageRoll.total;
    const locRoll = await new Roll('1d100').evaluate();
    const location = CombatHelper.determineHitLocation(locRoll.total);

    await CombatHelper.applyDamage(targetActor, {
      damage, penetration, location, damageType,
      felling: 0, isPrimitive: false, isRazorSharp: false,
      degreesOfSuccess: 0, isScatter: false, isLongOrExtremeRange: false,
      isShocking: false, isToxic: false, isMeltaRange: false,
      ...(toxicTest && { toxicTest })
    });

    if (deadlySnare) {
      const repeatDamage = `${Sanitizer.escape(damageFormula)} ${Sanitizer.escape(damageType)}`;
      await damageRoll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: targetActor }),
        flavor: `<p><strong>Deadly Snare — ${Sanitizer.escape(targetName)}</strong></p>
          <p>GM: Roll an Agility Test for the target. On failure, it is immobilised and counts as Helpless.</p>
          <p>On each trapped turn, the target may test Strength to break the strands or Agility to slip free.
          If it is still trapped after the attempt or does not attempt to escape, apply ${repeatDamage}
          damage again (Pen ${Sanitizer.escape(penetration)}, normal armour and Toughness). Escaping ends the effect.</p>`,
        rollMode: game.settings.get('core', 'rollMode')
      });
    }

    if (!canIgnite) return;

    // Catch Fire test
    const catchFireRoll = await new Roll('1d100').evaluate();
    const catchResult = FireHelper.resolveCatchFireTest(ag, catchFireRoll.total);
    const catchFlavor = FireHelper.buildCatchFireFlavor(Sanitizer.escape(targetName), ag, catchResult);

    if (!catchResult.success) {
      await targetActor.setCondition('on-fire', true);
    }

    await catchFireRoll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: targetActor }),
      flavor: catchFlavor,
      rollMode: game.settings.get('core', 'rollMode')
    });
  }
}
