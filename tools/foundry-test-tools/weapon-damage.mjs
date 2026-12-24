export async function captureMessage(label, action) {
  const existing = new Set(game.messages.keys());
  await action();
  const messages = game.messages.contents.filter(message => !existing.has(message.id) && message.author?.id === game.user.id);
  if (messages.length !== 1) throw new Error(`Expected one chat card for ${label}, found ${messages.length}.`);
  return messages[0];
}

export async function rollWeaponDamage(CombatHelper, attacker, weapon, options) {
  const { DialogV2 } = foundry.applications.api;
  const wait = DialogV2.wait;
  try {
    DialogV2.wait = function (dialog) {
      if (dialog.window?.title !== `Damage: ${weapon.name}`) return wait.call(this, dialog);
      const element = new DOMParser().parseFromString(dialog.content, 'text/html');
      return dialog.buttons.find(button => button.action === 'roll').callback(null, null, { element });
    };
    return await CombatHelper.weaponDamageRoll(attacker, weapon, {
      ...options,
      attackResult: { roll: 24, targetNumber: 60, hits: 1, calledShotLocation: 'Body' }
    });
  } finally {
    DialogV2.wait = wait;
  }
}
