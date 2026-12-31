import DeathwatchItemBase from './base-item.mjs';

/**
 * DataModel for armor history items.
 * @extends {DeathwatchItemBase}
 */
export default class DeathwatchArmorHistory extends DeathwatchItemBase {
  static defineSchema() {
    const { fields } = foundry.data;
    const schema = super.defineSchema();
    schema.historyModifierVersion = new fields.NumberField({ integer: true, min: 0, initial: 0 });
    schema.historyKey = new fields.StringField({ nullable: true, initial: null });
    schema.historyTable = new fields.StringField({ nullable: true, initial: null });
    schema.resultMin = new fields.NumberField({ integer: true, min: 1, max: 10, nullable: true, initial: null });
    schema.resultMax = new fields.NumberField({ integer: true, min: 1, max: 10, nullable: true, initial: null });
    return schema;
  }
}
