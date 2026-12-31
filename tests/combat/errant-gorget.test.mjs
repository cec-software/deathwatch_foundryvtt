import { resolveGorget } from '../../src/module/helpers/combat/gorget.mjs';

const target = { items: [{ type: 'armor', system: { powerArmorMark: 8, equipped: true } }] };
const hit = { location: 'Head', coverArmorPoints: 4, coverByLocation: { Body: 2 } };

test.each([1, 7, 8, 10])('RoB 151 gorget d10 %i uses final cover exactly once', async die => {
  const result = await resolveGorget(target, hit, () => die);
  expect(result.location).toBe(die >= 8 ? 'Body' : 'Head');
  expect(result.coverArmorPoints).toBe(die >= 8 ? 2 : 4);
  expect(hit.location).toBe('Head');
  expect(await resolveGorget(target, result, () => { throw Error('Repeated roll'); })).toEqual(result);
});
