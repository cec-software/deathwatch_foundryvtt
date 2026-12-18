// Select one or more tokens on the canvas before running this macro as GM.
if (!game.user.isGM) {
  return ui.notifications.warn('Run this macro as a GM to move tokens between scenes.');
}

const source = canvas.scene;
const tokens = canvas.tokens?.controlled.map(token => token.document) ?? [];
if (!source || !tokens.length) {
  return ui.notifications.warn('Select one or more tokens on the canvas first.');
}

const otherScenes = game.scenes.contents.filter(scene => scene.id !== source.id);
if (!otherScenes.length) {
  return ui.notifications.warn('Create a destination scene with a Region first.');
}

const { DialogV2 } = foundry.applications.api;
const { escapeHTML } = foundry.utils;
const optionList = documents => [...documents]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map(document => `<option value="${escapeHTML(document.id)}">${escapeHTML(document.name)}</option>`)
  .join('');

const choice = await DialogV2.prompt({
  window: { title: 'Teleport Tokens to a Scene Region' },
  rejectClose: false,
  content: `
    <p>Move ${tokens.length} selected token${tokens.length === 1 ? '' : 's'} to another scene.</p>
    <div class="form-group">
      <label for="teleport-scene">Destination Scene</label>
      <select id="teleport-scene" name="sceneId" required>
        <option value="">Choose a scene</option>${optionList(otherScenes)}
      </select>
    </div>
    <div class="form-group">
      <label for="teleport-region">Destination Region</label>
      <select id="teleport-region" name="regionId"></select>
    </div>
    <div class="form-group">
      <label for="teleport-reference">Manual Region</label>
      <input id="teleport-reference" name="reference" type="text" placeholder="Region name, ID, or UUID" />
      <p class="hint">Enter a reference or drop a Region link here to override the dropdown.</p>
    </div>`,
  render: (_event, dialog) => {
    const { sceneId, regionId, reference } = dialog.element.querySelector('form').elements;
    const showRegions = () => {
      const scene = game.scenes.get(sceneId.value);
      const regions = scene?.regions.contents ?? [];
      const placeholder = scene ? 'No Regions in this scene' : 'Choose a scene first';
      regionId.innerHTML = regions.length ? optionList(regions) : `<option value="">${placeholder}</option>`;
      regionId.disabled = !regions.length;
    };
    sceneId.addEventListener('change', () => {
      reference.value = '';
      showRegions();
    });
    reference.addEventListener('dragover', event => event.preventDefault());
    reference.addEventListener('drop', event => {
      event.preventDefault();
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
      reference.value = data.uuid || event.dataTransfer.getData('text/plain');
    });
    showRegions();
  },
  ok: {
    label: 'Teleport',
    callback: (_event, button) => {
      const { sceneId, regionId, reference } = button.form.elements;
      return { sceneId: sceneId.value, regionId: regionId.value, reference: reference.value.trim() };
    }
  }
});
if (!choice) return;

const destination = game.scenes.get(choice.sceneId);
if (!destination || destination.id === source.id) {
  return ui.notifications.warn('Choose a destination scene other than the current scene.');
}

const reference = /^@UUID\[([^\]]+)\]/.exec(choice.reference)?.[1] ?? choice.reference;
const regions = destination.regions.contents;
const matches = reference
  ? regions.filter(region => region.id === reference || region.uuid === reference || region.name === reference)
  : regions.filter(region => region.id === choice.regionId);
if (matches.length !== 1) {
  return ui.notifications.warn(matches.length
    ? 'More than one Region matches that name. Use its ID or UUID.'
    : 'Choose a Region that exists in the destination scene.');
}

if (tokens.some(token => source.tokens.get(token.id) !== token)) {
  return ui.notifications.warn('The selected tokens changed while the dialog was open. Select them again.');
}

const [region] = matches;
let moved = 0;
try {
  if (typeof region.teleportTokens === 'function') {
    moved = (await region.teleportTokens(tokens)).size;
  } else {
    for (const token of tokens) {
      await region.teleportToken(token);
      moved++;
    }
  }
} catch (error) {
  return ui.notifications.error(`Teleport interrupted. ${moved} of ${tokens.length} token moves confirmed. ${error.message}`);
}

ui.notifications.info(`Teleported ${moved} of ${tokens.length} tokens to ${destination.name} / ${region.name}.`);
