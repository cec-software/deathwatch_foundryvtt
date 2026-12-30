import { runScenario } from './fixtures.mjs';
import flamerVsOrks from './scenarios/flamer-vs-orks.mjs';
import righteousFury from './scenarios/righteous-fury.mjs';
import jammingAndUnjam from './scenarios/jamming-and-unjam.mjs';
import necronReanimation from './scenarios/necron-reanimation.mjs';
import toxicToughnessPrompts from './scenarios/toxic-toughness-prompts.mjs';
import devastating from './scenarios/devastating.mjs';
import strangleweb from './scenarios/strangleweb.mjs';
import felling from './scenarios/felling.mjs';

const scenarios = new Map([
  flamerVsOrks, righteousFury, jammingAndUnjam, necronReanimation, toxicToughnessPrompts, devastating, strangleweb, felling
].map(scenario => [scenario.id, scenario]));
let running = false;

export async function openLauncher() {
  if (game.system.id !== 'deathwatch' || !game.user.isGM) {
    return ui.notifications.warn('Run Automated Test Setup as a GM in a Deathwatch world.');
  }
  if (running) return;
  running = true;
  try {
    const options = [...scenarios.values()].map(({ id, title }) => `<option value="${id}">${title}</option>`).join('');
    const buttons = [['load', 'Load'], ['reset', 'Reset'], ['remove', 'Remove'], ['check', 'Run Checks']];
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: 'Automated Test Setup' },
      content: `<div class="form-group"><label for="dw-test-scenario">Scenario</label>
        <select id="dw-test-scenario">${options}</select></div>`,
      buttons: buttons.map(([action, label]) => ({ action, label, default: action === 'load',
        callback: (_event, _button, dialog) => ({ action, scenarioId: dialog.element.querySelector('#dw-test-scenario').value })
      })),
      rejectClose: false
    });
    const scenario = scenarios.get(result?.scenarioId);
    if (scenario) await runScenario(scenario, result.action);
  } catch (error) {
    ui.notifications.error(`Automated Test Setup: ${error.message}`);
  } finally {
    running = false;
  }
}

