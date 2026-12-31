import { readdirSync, readFileSync } from 'node:fs';

function readPack(folder) {
  const path = 'src/packs-source/armor/' + folder;
  return readdirSync(path).filter(name => name.endsWith('.json'))
    .map(name => JSON.parse(readFileSync(path + '/' + name, 'utf8')));
}

const suits = readPack('armors');
const histories = readPack('histories');

// Rites of Battle pp. 149–151, PDF 150–152. Arm and leg pairs are symmetric.
test.each([
  [1, 6, 8, 6, 4, 200, 250, 15, 25, 0, 0, 0, -15, null],
  [2, 7, 9, 7, 7, 280, 280, 25, 25, 5, 6, 1, -20, null],
  [3, 9, 10, 9, 9, 300, 300, 25, 25, 5, 8, 1, -20, null],
  [4, 7, 9, 7, 7, 220, 220, 20, 20, 10, 6, 2, -10, 3],
  [5, 8, 9, 8, 8, 200, 200, 20, 20, 5, 6, 2, -10, 2],
  [6, 8, 9, 8, 8, 170, 170, 20, 20, 15, 6, 2, -10, 2],
  [7, 8, 10, 8, 8, 180, 180, 20, 20, 10, 6, 2, -10, 1],
  [8, 8, 11, 8, 8, 190, 190, 20, 20, 10, 6, 2, -10, 1]
])('Mark %i profile', (mark, head, body, arm, leg, massMin, massMax, strengthMin,
  strengthMax, senses, doses, weeks, dexterity, historiesAllowed) => {
  const matches = suits.filter(item => item.system.powerArmorMark === mark);
  expect(matches).toHaveLength(1);
  expect(matches[0].system).toMatchObject({
    head, body, left_arm: arm, right_arm: arm, left_leg: leg, right_leg: leg,
    powerArmorProfile: { massMin, massMax, strengthMin, strengthMax, senses, doses,
      weeks, dexterity, historiesAllowed, rearAP: mark === 3 ? 6 : null, gorget: mark === 8 }
  });
});

test.each(['core', 'scars', 'legends', 'artificer'])('%s covers each result once', table => {
  const entries = histories.filter(item => item.system.historyTable === table);
  for (let result = 1; result <= 10; result++) {
    const matches = entries.filter(({ system }) => system.resultMin <= result && result <= system.resultMax);
    expect(matches).toHaveLength(1);
    if (table === 'core') expect(matches[0]._id).toBe('armorhist' + String(result).padStart(7, '0'));
  }
});
