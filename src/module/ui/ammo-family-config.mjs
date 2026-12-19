import {
  AMMO_FAMILIES, createAmmoFamily, deleteAmmoFamily, getAmmoFamilies, getAmmoFamilyUsage, renameAmmoFamily
} from '../helpers/combat/ammo-compatibility.mjs';
import { ErrorHandler } from '../helpers/error-handler.mjs';
import { Sanitizer } from '../helpers/sanitizer.mjs';

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class AmmoFamilyConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'deathwatch-ammo-families',
    tag: 'form',
    window: { title: 'Ammo Families', resizable: true },
    position: { width: 520, height: 520 },
    form: { handler: AmmoFamilyConfig.#onCreate, closeOnSubmit: false },
    actions: {
      refresh: AmmoFamilyConfig.#onRefresh,
      renameFamily: AmmoFamilyConfig.#onRename,
      deleteFamily: AmmoFamilyConfig.#onDelete
    }
  };

  static PARTS = {
    form: {
      template: 'systems/deathwatch/templates/ui/ammo-family-config.hbs',
      scrollable: ['']
    }
  };

  async _prepareContext() {
    if (!game.user.isGM) return {};
    const families = Object.entries(getAmmoFamilies()).sort(([, left], [, right]) => left.localeCompare(right));
    const usage = getAmmoFamilyUsage();
    const custom = [];
    const builtIn = [];
    for (const [key, label] of families) {
      const references = usage.get(key) ?? [];
      const entry = { key, label, references };
      if (Object.hasOwn(AMMO_FAMILIES, key)) builtIn.push(entry);
      else custom.push(entry);
    }
    return { canView: true, canEdit: game.user.isActiveGM, custom, builtIn };
  }

  async #save(operation) {
    await ErrorHandler.wrap(async () => {
      await operation();
      await this.render();
    }, 'Update ammunition families')();
  }

  static async #onCreate(_event, _form, formData) {
    await this.#save(() => createAmmoFamily(formData.object.familyName));
  }

  static #onRefresh() {
    this.render();
  }

  static async #onRename(_event, target) {
    const { familyKey } = target.dataset;
    const current = getAmmoFamilies()[familyKey];
    if (!current || !game.user.isActiveGM) return;
    await this.#save(async () => {
      const label = await DialogV2.prompt({
        window: { title: 'Rename ammo family' },
        content: Sanitizer.html`<label>Family name <input name="familyName" type="text" value="${current}" required autofocus></label>`,
        rejectClose: false,
        ok: { label: 'Rename', callback: (_event, button) => button.form.elements.familyName.value }
      });
      if (label != null) await renameAmmoFamily(familyKey, label);
    });
  }

  static async #onDelete(_event, target) {
    const { familyKey } = target.dataset;
    const current = getAmmoFamilies()[familyKey];
    if (!current || !game.user.isActiveGM) return;
    await this.#save(async () => {
      const confirmed = await DialogV2.confirm({
        window: { title: 'Delete ammo family' },
        content: Sanitizer.html`<p>Delete <strong>${current}</strong> from this world?</p>`,
        rejectClose: false,
        yes: { label: 'Delete' },
        no: { label: 'Cancel', default: true }
      });
      if (confirmed) await deleteAmmoFamily(familyKey);
    });
  }
}
