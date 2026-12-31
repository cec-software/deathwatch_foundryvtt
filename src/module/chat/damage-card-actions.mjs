import { resolveGorget } from '../helpers/combat/gorget.mjs';
import { CohesionHelper } from '../helpers/cohesion.mjs';
import { ErrorHandler } from '../helpers/error-handler.mjs';
import { FoundryAdapter } from '../helpers/foundry-adapter.mjs';
import { Sanitizer } from '../helpers/sanitizer.mjs';
import { DamageCard } from '../helpers/ui/damage-card.mjs';

export class DamageCardActions {
  static #pendingHits = new Set();
  static #targetQueues = new Map();

  static register() {
    Hooks.on('userConnected', user => {
      if (!user.isGM) return;
      for (const element of document.querySelectorAll('.chat-message[data-message-id]')) {
        const message = game.messages.get(element.dataset.messageId);
        if (message?.getFlag('deathwatch', 'damageCard')) this.render(message, element);
      }
    });
    Hooks.on('createChatMessage', async (request, _options, userId) => {
      const action = request.getFlag('deathwatch', 'damageCardRequest');
      if (!action || game.users?.activeGM?.id !== game.user.id || !request.whisper?.includes(game.user.id)) return;
      await ErrorHandler.wrap(async () => {
        try {
          // Foundry supplies the creating user ID independently of the request payload.
          await this.apply(action, game.users.get(userId));
        } finally {
          await request.delete();
        }
      }, 'Apply Damage')();
    });
  }

  static target(card) {
    const reference = card?.tokenInfo;
    if (!reference) return null;
    const actor = game.scenes.get(reference.sceneId)?.tokens.get(reference.tokenId)?.actor;
    return actor?.id === card.targetId ? actor : null;
  }

  static status(message, index) {
    return message.getFlag('deathwatch', 'damageCardState')?.[index] ?? 'pending';
  }

  static #setStatus(message, index, status) {
    return FoundryAdapter.updateDocument(message, { [`flags.deathwatch.damageCardState.${index}`]: status });
  }

  static #isAuthority(message) {
    const gm = game.users?.activeGM;
    return gm ? gm.id === game.user.id : message.author?.id === game.user.id;
  }

  static async request(message, index) {
    const gm = game.users?.activeGM;
    const request = { messageId: message.id, index };
    if (gm && gm.id !== game.user.id) {
      return FoundryAdapter.createChatMessage({
        content: 'Damage application requested.',
        whisper: [gm.id],
        flags: { deathwatch: { damageCardRequest: request } }
      }, { scroll: false, notify: false });
    }
    return this.apply(request, game.user);
  }

  static async apply({ messageId, index }, requester) {
    if (typeof messageId !== 'string' || !Number.isInteger(index) || index < 0 || !requester) return;
    const message = game.messages.get(messageId);
    const card = message?.getFlag('deathwatch', 'damageCard');
    if (!card?.hits?.[index] || !this.#isAuthority(message) || this.status(message, index) !== 'pending') return;

    const key = `${messageId}:${index}`;
    if (this.#pendingHits.has(key)) return;
    this.#pendingHits.add(key);
    try {
      const target = this.target(card);
      if (!target) return;
      const author = message.author?.id === requester.id;
      const targetOwner = target.testUserPermission(requester, 'OWNER');
      const { whisper } = DamageCard.visibility(message);
      if ((whisper.length && !whisper.includes(requester.id)) || (author && message.blind && !requester.isGM)) return;
      if (!requester.isGM) {
        if (game.settings.get('deathwatch', 'restrictApplyDamageButton') && !targetOwner) return;
        if (!author && !targetOwner) {
          const attacker = card.attackerUuid ? await fromUuid(card.attackerUuid) : null;
          if (!attacker?.testUserPermission(requester, 'OWNER')) return;
        }
      }
      if (!game.users?.activeGM && (!author || !targetOwner)) return;

      // Different hits against the same actor also need to read the latest wounds.
      const targetKey = target.uuid ?? target;
      const last = this.#targetQueues.get(targetKey);
      const pending = Promise.resolve(last).catch(() => {}).then(async () => {
        if (!this.#isAuthority(message) || this.status(message, index) !== 'pending' || this.target(card) !== target) return;
        let options = card.hits[index];
        const visibility = DamageCard.visibility(message);
        // A persisted claim survives interrupted sessions. Any exception after
        // invoking receiveDamage leaves the claim for GM review.
        await this.#setStatus(message, index, 'checking');
        if (this.status(message, index) !== 'checking') return;
        if (!this.#isAuthority(message) || this.target(card) !== target) {
          // Only the current authority may release an unstarted claim.
          if (this.#isAuthority(message)) await this.#setStatus(message, index, 'pending');
          return;
        }
        let mayHaveApplied = false;
        try {
          const recorded = message.getFlag('deathwatch', 'armorHits')?.[index];
          if (recorded) {
            options = { ...options, ...recorded };
          } else {
            const hit = await resolveGorget(target, options);
            if (hit.gorgetRoll != null) {
              const { originalLocation, location, gorgetRoll, coverArmorPoints, reviewBodyCover } = hit;
              await FoundryAdapter.updateDocument(message, {
                [`flags.deathwatch.armorHits.${index}`]: {
                  originalLocation, location, gorgetRoll, coverArmorPoints: coverArmorPoints ?? 0,
                  reviewBodyCover: !!reviewBodyCover
                }
              });
              options = hit;
            }
          }
          if (!this.#isAuthority(message) || this.target(card) !== target) return;
          await target.system.receiveDamage({
            ...options, tokenInfo: card.tokenInfo, ignoreArmor: options.ignoreArmor === true,
            ignoresArmourAndToughness: false, chatVisibility: visibility,
            beforeDamageEffects: () => { mayHaveApplied = true; }
          });
        } catch (error) {
          if (!mayHaveApplied && this.#isAuthority(message)) await this.#setStatus(message, index, 'pending');
          throw error;
        }
        await this.#setStatus(message, index, 'applied');
        if (target.type === 'character' && CohesionHelper.shouldTriggerCohesionDamage(options.damage, options.weaponQualities ?? [])) {
          await CohesionHelper.handleCohesionDamage(`${Sanitizer.escape(target.name)} took ${options.damage} raw damage from a qualifying weapon.`, visibility);
        }
      });
      this.#targetQueues.set(targetKey, pending);
      try {
        await pending;
      } finally {
        if (this.#targetQueues.get(targetKey) === pending) this.#targetQueues.delete(targetKey);
      }
    } finally {
      this.#pendingHits.delete(key);
    }
  }

  static async review(message, index) {
    const canReview = () => game.user.isGM && this.#isAuthority(message)
      && !this.#pendingHits.has(`${message.id}:${index}`) && this.status(message, index) === 'checking';
    if (!canReview()) return;
    const state = await foundry.applications.api.DialogV2.wait({
      window: { title: 'Check damage' },
      content: '<p>Verify the original target’s wounds and any damage effects before deciding whether this hit may be applied again.</p>',
      rejectClose: false,
      buttons: [
        { label: 'Mark Applied', action: 'applied' },
        { label: 'Allow Retry', action: 'pending' },
        { label: 'Cancel', action: 'cancel' }
      ]
    });
    if (canReview() && ['applied', 'pending'].includes(state)) await this.#setStatus(message, index, state);
  }

  static render(message, html) {
    if (message.getFlag('deathwatch', 'damageCardRequest')) {
      html.style.display = 'none';
      return;
    }
    if (message.isContentVisible === false) return;
    const card = message.getFlag('deathwatch', 'damageCard');
    if (!card) return;
    const target = this.target(card);
    const targetOwner = target?.testUserPermission(game.user, 'OWNER');

    for (const button of html.querySelectorAll('.dw-apply-hit')) {
      const index = Number(button.dataset.hit);
      const status = this.status(message, index);
      const result = message.getFlag('deathwatch', 'armorHits')?.[index];
      const hit = card.hits?.[index];
      if (button.before && hit && (result || hit.facing)) {
        const details = document.createElement('span');
        details.className = 'dw-armor-result';
        details.textContent = result
          ? ' Gorget d10 ' + Number(result.gorgetRoll) + ' → ' + result.location
            + (result.reviewBodyCover ? ' (verify body cover)' : '')
          : ' Facing: ' + hit.facing;
        button.before(details);
        if (game.user.isGM && this.#isAuthority(message) && status === 'pending') {
          const select = document.createElement('select');
          select.setAttribute('aria-label', 'Correct attack facing');
          for (const facing of ['unspecified', 'front', 'rear', 'side']) {
            select.add(new Option(facing, facing, false, facing === hit.facing));
          }
          select.onchange = ErrorHandler.wrap(async () => {
            if (!this.#isAuthority(message) || this.status(message, index) !== 'pending') return;
            const hits = card.hits.map((value, i) => i === index ? { ...value, facing: select.value } : value);
            await FoundryAdapter.updateDocument(message, { 'flags.deathwatch.damageCard.hits': hits });
          }, 'Correct attack facing');
          button.before(select);
        }
      }
      let action;
      if (status === 'applied') button.textContent = 'Applied';
      else if (status === 'checking') {
        button.textContent = 'Check damage';
        if (game.user.isGM && this.#isAuthority(message)) action = () => this.review(message, index);
      } else if (!target) button.textContent = 'Target unavailable';
      else if (!game.users?.activeGM && (message.author?.id !== game.user.id || !targetOwner)) {
        button.textContent = 'GM required';
      } else if (!game.settings.get('deathwatch', 'restrictApplyDamageButton') || game.user.isGM || targetOwner) {
        button.textContent = 'Apply Damage';
        action = () => this.request(message, index);
      }
      button.disabled = !action;
      button.onclick = action ? ErrorHandler.wrap(async () => {
        button.disabled = true;
        try {
          await action();
        } finally {
          button.disabled = false;
        }
      }, 'Apply Damage') : null;
    }
  }
}
