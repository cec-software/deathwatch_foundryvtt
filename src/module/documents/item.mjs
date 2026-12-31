import { validateArmorState } from '../helpers/character/armor-state.mjs';
import { FIRE_SELECTOR_KEY } from '../helpers/combat/fire-selector.mjs';
import { detachUpgrade, pruneDeletedMagazine } from '../sheets/shared/handlers/ammunition-handlers.mjs';
import { hasTouchedByTheFatesSource, TOUCHED_BY_THE_FATES } from '../data/item/touched-by-the-fates.mjs';

/**
 * Extend the basic Item with some very simple modifications.
 * @extends {Item}
 */
export class DeathwatchItem extends Item {
  static migrateData(source, options) {
    if (source.type === 'trait' && !source.system?.key && hasTouchedByTheFatesSource(source)) {
      source.system ??= {};
      source.system.key = TOUCHED_BY_THE_FATES;
    }
    return super.migrateData(source, options);
  }

  async _preUpdate(changed, options, user) {
    if (await super._preUpdate(changed, options, user) === false) return false;
    if (this.type === 'armor') {
      const changes = foundry.utils.flattenObject(changed);
      const state = {};
      for (const [path, value] of Object.entries(changes)) {
        if (!path.startsWith('system.armorState.') || path.includes('.-=')) continue;
        state[path.slice('system.armorState.'.length)] = value;
      }
      if (Object.keys(state).length) {
        const validated = validateArmorState(this, state);
        for (const [key, value] of Object.entries(validated)) {
          const path = 'system.armorState.' + key;
          if (Object.hasOwn(changed, path)) changed[path] = value;
          else foundry.utils.setProperty(changed, path, value);
        }
      }
    }
    const equipped = changed.system?.equipped ?? changed['system.equipped'];
    if (this.type === 'weapon' && equipped === true && this.getFlag('deathwatch', 'droppedOnOverheat')) {
      changed.flags ??= {};
      changed.flags.deathwatch ??= {};
      changed.flags.deathwatch['-=droppedOnOverheat'] = null;
    }
  }

  static async _onDeleteOperation(documents, operation, user) {
    await super._onDeleteOperation(documents, operation, user);
    if (user.id !== game.user.id) return;
    for (const item of documents) {
      const actor = item.actor;
      const isSelector = item.type === 'weapon-upgrade' && item.system.key === FIRE_SELECTOR_KEY;
      if (!actor || (!isSelector && item.type !== 'ammunition')) continue;
      const weapons = [...actor.items.values()].filter(candidate => candidate.type === 'weapon');
      await Promise.all(weapons.map(weapon => isSelector
        ? detachUpgrade(actor, weapon, item.id, item)
        : pruneDeletedMagazine(actor, weapon, item.id)));
    }
  }

  /**
   * Augment the basic Item data model with additional dynamic data.
   */
  prepareData() {
    super.prepareData();
  }

  /**
   * Prepare a data object which is passed to any Roll formulas which are created related to this Item
   * @private
   */
  getRollData() {
    // If present, return the actor's roll data.
    if (!this.actor) return null;
    const rollData = this.actor.getRollData();
    // Grab the item's system data as well.
    rollData.item = foundry.utils.deepClone(this.system);

    return rollData;
  }

  /**
   * Handle clickable rolls.
   * @param {Event} event   The originating click event
   * @private
   */
  async roll() {
    const item = this;

    // Initialize chat data.
    const speaker = ChatMessage.getSpeaker({ actor: this.actor });
    const rollMode = game.settings.get('core', 'rollMode');
    const label = `[${item.type}] ${item.name}`;

    // If there's no roll data, send a chat message.
    if (!this.system.formula) {
      ChatMessage.create({
        speaker: speaker,
        rollMode: rollMode,
        flavor: label,
        content: item.system.description ?? ''
      });
    }
    // Otherwise, create a roll and send a chat message from it.
    else {
      // Retrieve roll data.
      const rollData = this.getRollData();

      // Invoke the roll and submit it to chat.
      const roll = new Roll(rollData.item.formula, rollData);
      roll.toMessage({
        speaker: speaker,
        rollMode: rollMode,
        flavor: label,
      });
      return roll;
    }
  }
}
