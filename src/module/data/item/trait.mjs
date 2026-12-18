import DeathwatchItemBase from './base-item.mjs';

const { fields } = foundry.data;

/**
 * DataModel for trait items.
 * @extends {DeathwatchItemBase}
 */
export default class DeathwatchTrait extends DeathwatchItemBase {
  static defineSchema() {
    const schema = super.defineSchema();
    schema.key = new fields.StringField({ initial: '', blank: true });
    return schema;
  }
}
