import DeathwatchItemBase from './base-item.mjs';
import { BLIND_TRAIT_KEY, isLegacyBlindTraitModifier } from './blind.mjs';

const { fields } = foundry.data;

/**
 * DataModel for trait items.
 * @extends {DeathwatchItemBase}
 */
export default class DeathwatchTrait extends DeathwatchItemBase {
  static migrateData(source) {
    const modifiers = source?.modifiers;
    if (Array.isArray(modifiers) && modifiers.some(isLegacyBlindTraitModifier)) {
      source.key ||= BLIND_TRAIT_KEY;
      source.modifiers = modifiers.filter(modifier => !isLegacyBlindTraitModifier(modifier));
    }
    return super.migrateData(source);
  }

  static defineSchema() {
    const schema = super.defineSchema();
    schema.key = new fields.StringField({ initial: '', blank: true });
    return schema;
  }
}
