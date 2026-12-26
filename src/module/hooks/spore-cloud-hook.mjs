import { AnimationHelper } from '../helpers/ui/animation-helper.mjs';
import { Logger } from '../helpers/logger.mjs';

const SPORE_CLOUD_KEY = 'venomthrope-spore-cloud';
const SPORE_CLOUD_RADIUS = 10;
const MIST_ASSET = 'jb2a.fog_cloud.01.white';
const CLOUD_COLOR = 0x82b847;
const logger = Logger.category('HOOKS.ANIMATION');

export class SporeCloudHook {
  static #auras = new WeakMap();
  static #nextMistId = 0;

  static register() {
    Hooks.on('refreshToken', token => this.#refresh(token));
    Hooks.on('destroyToken', token => this.#clear(token));
    Hooks.on('canvasReady', () => this.#refreshScene());
    Hooks.on('canvasTearDown', () => {
      for (const token of canvas.tokens.placeables) this.#clear(token);
    });
    for (const event of ['createItem', 'updateItem', 'deleteItem']) {
      Hooks.on(event, item => {
        if (item.type === 'trait') this.#refreshScene(item.actor);
      });
    }
  }

  static #refreshScene(actor) {
    if (!canvas.ready) return;
    for (const token of canvas.tokens.placeables) {
      if (!actor || token.actor === actor) this.#refresh(token);
    }
  }

  static #refresh(token) {
    if (!canvas.ready || canvas.tokens.get(token.id) !== token) return;
    const hasCloud = token.actor?.items.some(item =>
      item.type === 'trait' && item.system.key === SPORE_CLOUD_KEY
    );
    if (!hasCloud || !token.isVisible || token.actor.statuses.has('dead')) {
      this.#clear(token);
      return;
    }

    const radius = SPORE_CLOUD_RADIUS * canvas.grid.size / canvas.grid.distance;
    if (!Number.isFinite(radius) || radius <= 0) return;

    let aura = this.#auras.get(token);
    if (!aura || aura.radius !== radius || aura.ring.destroyed) {
      this.#clear(token);
      const ring = new PIXI.Graphics();
      ring.eventMode = 'none';
      ring.lineStyle(2, CLOUD_COLOR, 0.75);
      ring.beginFill(CLOUD_COLOR, 0.10);
      ring.drawCircle(0, 0, radius);
      ring.endFill();
      token.addChildAt(ring, 0);
      aura = { ring, radius, mistName: null };
      this.#auras.set(token, aura);
      void this.#playMist(token, aura);
    }
    aura.ring.position.set(token.w / 2, token.h / 2);
  }

  static async #playMist(token, aura) {
    if (!AnimationHelper.areAnimationLibrariesAvailable() || canvas.photosensitiveMode) return;
    // Each client renders the effect for visible tokens on its own canvas.
    try {
      if (!globalThis.Sequence || !globalThis.Sequencer?.Database?.entryExists?.(MIST_ASSET)) return;
      const name = `deathwatch-spore-cloud-${game.user.id}-${++this.#nextMistId}`;
      aura.mistName = name;
      await new Sequence()
        .effect()
        .file(MIST_ASSET)
        .name(name)
        .attachTo(token, { followRotation: false })
        .size(aura.radius * 2)
        .tint(CLOUD_COLOR)
        .opacity(0.35)
        .belowTokens()
        .persist()
        .temporary()
        .play({ local: true });
      if (this.#auras.get(token) !== aura) await this.#endMist(name);
    } catch (error) {
      logger.debug('Spore Cloud mist could not be played', error);
    }
  }

  static #clear(token) {
    const aura = this.#auras.get(token);
    if (!aura) return;
    this.#auras.delete(token);
    if (!aura.ring.destroyed) aura.ring.destroy();
    if (aura.mistName) void this.#endMist(aura.mistName);
  }

  static async #endMist(name) {
    try {
      await globalThis.Sequencer?.EffectManager?.endEffects({ name }, false);
    } catch (error) {
      logger.debug('Spore Cloud mist could not be ended', error);
    }
  }
}
