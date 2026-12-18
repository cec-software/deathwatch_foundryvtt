import { readFile } from 'node:fs/promises';
import { jest } from '@jest/globals';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
let execute;

beforeAll(async () => {
  const script = new URL('../../docs/example-macros/teleport-to-scene-region.js', import.meta.url);
  execute = new AsyncFunction('game', 'canvas', 'foundry', 'ui', await readFile(script, 'utf8'));
});

function createWorld({ batch = true } = {}) {
  const tokens = [{ id: 'one' }, { id: 'two' }];
  const source = { id: 'source', name: 'Source', tokens: new Map(tokens.map(token => [token.id, token])) };
  const arrival = {
    id: 'arrival', name: 'Arrival', uuid: 'Scene.destination.Region.arrival',
    teleportToken: jest.fn(async token => token)
  };
  if (batch) arrival.teleportTokens = jest.fn(async tokens => new Map(tokens.map(token => [token, token])));
  const storage = { id: 'storage', name: 'Storage', uuid: 'Scene.destination.Region.storage' };
  const destination = { id: 'destination', name: 'Destination', regions: { contents: [arrival, storage] } };
  const emptyScene = { id: 'empty', name: 'Empty', regions: { contents: [] } };
  const scenes = [source, destination, emptyScene];
  const game = { user: { isGM: true }, scenes: { contents: scenes, get: id => scenes.find(scene => scene.id === id) } };
  const canvas = { scene: source, tokens: { controlled: tokens.map(document => ({ document })) } };
  const prompt = jest.fn();
  const foundry = {
    applications: {
      api: { DialogV2: { prompt } },
      ux: { TextEditor: { implementation: { getDragEventData: event => event.data } } }
    },
    utils: { escapeHTML: value => value }
  };
  const notifications = { warn: jest.fn(), error: jest.fn(), info: jest.fn() };
  return { arrival, tokens, prompt, notifications, run: () => execute(game, canvas, foundry, { notifications }) };
}

it.each([false, true])('lists destination Regions and moves the selected tokens (drop a link: %s)', async dropLink => {
  const world = createWorld();
  world.prompt.mockImplementation(async ({ content, render, ok }) => {
    expect(content).not.toContain('value="source"');
    const elements = {
      sceneId: { value: '', addEventListener: jest.fn() },
      regionId: { value: '' },
      reference: { value: '', addEventListener: jest.fn() }
    };
    const form = { elements };
    const element = { querySelector: selector => selector === 'form' ? form : null };
    render(null, { element, form: null });
    expect(elements.regionId.disabled).toBe(true);

    const [, changeScene] = elements.sceneId.addEventListener.mock.calls[0];
    elements.sceneId.value = 'destination';
    changeScene();
    expect(elements.regionId.innerHTML).toContain('<option value="arrival">Arrival</option>');
    expect(elements.regionId.disabled).toBe(false);
    elements.regionId.value = dropLink ? 'storage' : 'arrival';
    if (dropLink) {
      const [, drop] = elements.reference.addEventListener.mock.calls.find(([type]) => type === 'drop');
      drop({ preventDefault: jest.fn(), data: { uuid: world.arrival.uuid } });
    }
    return ok.callback(null, { form });
  });

  await world.run();

  expect(world.arrival.teleportTokens).toHaveBeenCalledWith(world.tokens);
  expect(world.notifications.info).toHaveBeenCalledWith('Teleported 2 of 2 tokens to Destination / Arrival.');
});

it.each(['Arrival', 'arrival', 'Scene.destination.Region.arrival', '@UUID[Scene.destination.Region.arrival]{Arrival}'])(
  'uses the manual Region reference %s with the v13 teleport API', async reference => {
    const world = createWorld({ batch: false });
    world.prompt.mockResolvedValue({ sceneId: 'destination', regionId: 'storage', reference });

    await world.run();

    expect(world.arrival.teleportToken.mock.calls).toEqual(world.tokens.map(token => [token]));
  }
);

it('rejects a Region UUID belonging to a different scene before moving any tokens', async () => {
  const world = createWorld();
  world.prompt.mockResolvedValue({ sceneId: 'empty', regionId: '', reference: 'Scene.destination.Region.arrival' });

  await world.run();

  expect(world.arrival.teleportTokens).not.toHaveBeenCalled();
  expect(world.notifications.warn).toHaveBeenCalledWith('Choose a Region that exists in the destination scene.');
});

it('leaves tokens in place when the dialog is dismissed', async () => {
  const world = createWorld();
  world.prompt.mockResolvedValue(null);

  await world.run();

  expect(world.arrival.teleportTokens).not.toHaveBeenCalled();
  expect(world.notifications.warn).not.toHaveBeenCalled();
});
