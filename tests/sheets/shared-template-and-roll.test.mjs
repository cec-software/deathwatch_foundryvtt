import { jest } from '@jest/globals';
import { TemplateCompiler } from '../../src/module/sheets/shared/utils/template-compiler.mjs';
import { CharacteristicHandlers } from '../../src/module/sheets/shared/handlers/characteristic-handlers.mjs';
import { RollExecutor } from '../../src/module/helpers/roll-executor.mjs';

test.each([undefined, 'inventory'])('compiled template uses the application part %s', async part => {
  const context = { name: 'Veteran' };
  const render = jest.fn(data => '<section>' + data.name + '</section>');
  const getTemplate = jest.fn().mockResolvedValue(render);
  const root = { dataset: {} };
  const container = { firstElementChild: root };
  const previous = globalThis.document;
  const handlebars = foundry.applications.handlebars;
  foundry.applications.handlebars = { ...handlebars, getTemplate };
  globalThis.document = { createElement: () => container };
  try {
    const result = await TemplateCompiler.compile('actor.html', context, part);
    expect(getTemplate).toHaveBeenCalledWith('actor.html');
    expect(render).toHaveBeenCalledWith(context, {
      allowProtoMethodsByDefault: true, allowProtoPropertiesByDefault: true
    });
    expect(container.innerHTML).toBe('<section>Veteran</section>');
    const key = part ?? 'sheet';
    expect(result[key]).toBe(root);
    expect(root.dataset.applicationPart).toBe(key);
  } finally {
    foundry.applications.handlebars = handlebars;
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('a characteristic click opens one roll dialog with the selected actor value', async () => {
  const ws = { value: 45 };
  const actor = { system: { characteristics: { ws, bs: { value: 35 } } } };
  const result = { success: true };
  const dialog = jest.spyOn(RollExecutor, 'showCharacteristicDialog').mockResolvedValue(result);
  try {
    const dataset = { characteristic: 'ws', label: 'Weapon Skill' };
    await expect(CharacteristicHandlers.handleRoll(dataset, actor)).resolves.toBe(result);
    expect(dialog).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveBeenCalledWith(actor, 'ws', 'Weapon Skill', ws);
  } finally {
    dialog.mockRestore();
  }
});
