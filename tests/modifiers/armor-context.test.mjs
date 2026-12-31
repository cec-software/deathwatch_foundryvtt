import { armorTestModifiers } from '../../src/module/helpers/character/armor-context.mjs';

const profile = { systems: { senses: 15 }, contexts: { fear: 10, pinning: 5, hatred: 'Orks', species: 'Eldar' } };
test.each([
  ['awareness', '', 0], ['awareness', 'sight', 15], ['awareness', 'sound', 15],
  ['wp', 'fear', 10], ['wp', 'pinning', 5], ['wp', '', 0], ['wp', 'focus', 0],
  ['ws', 'melee', 10], ['bs', 'ranged', 0]
])('RoB 151–155 %s %s applies %i', (testKind, context, expected) => {
  const entries = armorTestModifiers(profile, { testKind, context, targetGroup: 'Orks' });
  expect(entries.reduce((sum, entry) => sum + entry.value, 0)).toBe(expected);
});
