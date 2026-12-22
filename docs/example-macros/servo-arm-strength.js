/**
 * Servo-Arm Strength Test
 *
 * Use when an equipped servo-arm performs a Strength test.
 */

const token = canvas.tokens.controlled[0];
if (!token) {
  ui.notifications.warn('Please select a token first');
  return;
}

const strengthCybernetics = token.actor.items.filter(i =>
  i.type === 'cybernetic' &&
  i.system.replacesCharacteristic === 'str' &&
  i.system.equipped &&
  i.system.replacementValue
);

if (strengthCybernetics.length === 0) {
  ui.notifications.warn('Equip a Strength cybernetic to use this macro');
  return;
}

const [cybernetic] = strengthCybernetics;
const options = strengthCybernetics.length === 1 ? {
  cyberneticId: cybernetic.id,
  skipDialog: true
} : {};
await game.deathwatch.rollCharacteristic(token.actor.id, 'str', options);
