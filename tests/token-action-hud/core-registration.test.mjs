import { jest } from '@jest/globals';

const original = global.Hooks;
let listeners;
beforeEach(() => {
  listeners = [];
  global.Hooks = { on: (name, callback) => listeners.push([name, callback]), call: jest.fn() };
});
afterEach(() => {
  jest.restoreAllMocks();
  if (original === undefined) delete global.Hooks;
  else global.Hooks = original;
});

it('registers the Core callback once per module load and links every default layout group to a definition', async () => {
  await jest.isolateModulesAsync(async () => {
    const api = { SystemManager: class {}, RollHandler: class {}, ActionHandler: class {} };
    const load = () => import('../../src/module/token-action-hud/init.mjs');
    await load();
    await load();
    const ready = listeners.filter(([key]) => key === 'tokenActionHudCoreApiReady');
    expect(ready).toHaveLength(1);
    await ready[0][1]({ api });
    expect(Hooks.call).toHaveBeenCalledWith('tokenActionHudSystemReady', expect.objectContaining({ id: 'deathwatch' }));
    const { SystemManager } = Hooks.call.mock.calls[0][1].api;
    const manager = new SystemManager();
    expect(manager.getActionHandler()).toBeInstanceOf(api.ActionHandler);
    expect(manager.getRollHandler('core')).toBeInstanceOf(api.RollHandler);
    const { layout, groups } = await manager.registerDefaults();
    const ids = new Set(groups.map(group => group.id));
    expect(ids.size).toBe(groups.length);
    expect(ids.has('ranged-weapons')).toBe(true);
    expect(ids.has('char-ag')).toBe(true);
    const assigned = layout.flatMap(category => category.groups.map(group => group.id));
    expect(assigned).toContain('psychic-powers');
    expect(assigned.every(id => ids.has(id))).toBe(true);
  });
});

it('reports an incomplete Core API without announcing a partially constructed manager', async () => {
  await jest.isolateModulesAsync(async () => {
    const { Logger } = await import('../../src/module/helpers/logger.mjs');
    const error = jest.fn();
    const category = Logger.category.bind(Logger);
    jest.spyOn(Logger, 'category').mockImplementation(key => key === 'TAH.INIT'
      ? { ...category(key), debug: jest.fn(), error } : category(key));
    await import('../../src/module/token-action-hud/init.mjs');
    const [, ready] = listeners.find(([key]) => key === 'tokenActionHudCoreApiReady');
    await ready({ api: {} });
    expect(Hooks.call).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Failed to register'), expect.any(Error));
  });
});
