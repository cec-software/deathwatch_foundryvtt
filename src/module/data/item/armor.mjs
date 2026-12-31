import DeathwatchItemBase from './base-item.mjs';

const { fields } = foundry.data;

/**
 * DataModel for armor items.
 * @extends {DeathwatchItemBase}
 */
export default class DeathwatchArmor extends DeathwatchItemBase {
  static defineSchema() {
    const schema = super.defineSchema();
    foundry.utils.mergeObject(schema, {
      ...DeathwatchItemBase.equippedTemplate(),
      ...DeathwatchItemBase.requisitionTemplate()
    });
    schema.body = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.head = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.left_arm = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.right_arm = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.left_leg = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.right_leg = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.effects = new fields.StringField({ initial: "", blank: true });
    schema.armorEffects = new fields.ArrayField(new fields.ObjectField(), { initial: [] });
    schema.attachedHistories = new fields.ArrayField(new fields.StringField(), { initial: [] });
    schema.armorState = new fields.ObjectField({ initial: {} });
    schema.powerArmorMark = new fields.NumberField({ integer: true, min: 1, max: 8, nullable: true, initial: null });
    schema.powerArmorProfile = new fields.SchemaField({
      massMin: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      massMax: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      strengthMin: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      strengthMax: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      senses: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      doses: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      weeks: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      dexterity: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      historiesAllowed: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      rearAP: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      prevention: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      fellowship: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      stealthExtra: new fields.NumberField({ integer: true, nullable: true, initial: null }),
      gorget: new fields.BooleanField({ initial: false }),
      lifeSupport: new fields.BooleanField({ initial: false }),
      vox: new fields.BooleanField({ initial: false }),
      recoilSuppression: new fields.BooleanField({ initial: false }),
      boots: new fields.StringField({ initial: 'none' })
    }, { nullable: true, initial: null });
    return schema;
  }
}
