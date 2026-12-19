import { openLauncher } from './launcher.mjs';

Hooks.once('init', () => {
  game.modules.get('deathwatch-test-tools').api = { openLauncher };
});
