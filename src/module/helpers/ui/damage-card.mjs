import { FoundryAdapter } from '../foundry-adapter.mjs';
import { Sanitizer } from '../sanitizer.mjs';
import { MODES } from '../constants/index.mjs';

export class DamageCard {
  static preserveLegacyScroll() {
    if (game.release?.generation !== 13) return;
    const chatLog = foundry.applications.sidebar.tabs.ChatLog.prototype;
    const { postOne, scrollBottom } = chatLog;
    const preserving = new WeakMap();
    // v13 does not accept a scroll option when posting a chat message.
    chatLog.postOne = async function (message, options) {
      const preserve = this.isAtBottom === false && (message.getFlag('deathwatch', 'preserveChatScroll')
        || message.getFlag('deathwatch', 'damageCardRequest'));
      if (!preserve) return postOne.call(this, message, options);
      preserving.set(this, (preserving.get(this) ?? 0) + 1);
      try {
        return await postOne.call(this, message, options);
      } finally {
        const remaining = preserving.get(this) - 1;
        if (remaining) preserving.set(this, remaining);
        else preserving.delete(this);
      }
    };
    chatLog.scrollBottom = async function (options) {
      if (options?.waitImages && preserving.has(this)) return;
      return scrollBottom.call(this, options);
    };
  }

  static visibility(message) {
    if (message) {
      const whisper = [...message.whisper ?? []];
      const author = message.author;
      if (whisper.length && author && (!message.blind || author.isGM) && !whisper.includes(author.id)) {
        whisper.push(author.id);
      }
      return { whisper, blind: Boolean(message.blind) };
    }

    const data = {};
    if (ChatMessage.applyMode) ChatMessage.applyMode(data);
    else ChatMessage.applyRollMode?.(data, game.settings.get('core', 'rollMode'));
    return this.visibility({ ...data, author: game.user });
  }

  static intersectVisibility(first, second) {
    if (!first.whisper.length) return second;
    if (!second.whisper.length) return first;
    const whisper = first.whisper.filter(id => second.whisper.includes(id));
    return whisper.length ? { whisper, blind: first.blind || second.blind } : null;
  }

  static messageVisibility(visibility) {
    if (!visibility) return {};
    // A whisper author normally sees their own message even outside its recipient list.
    const { whisper, blind } = visibility;
    const outsideAudience = whisper.length > 0 && !whisper.includes(game.user.id);
    if (outsideAudience && game.user.isGM) {
      return { whisper, blind: false, author: whisper[0] };
    }
    return { whisper, blind: blind || outsideAudience };
  }

  static async post(data, visibility) {
    const flags = { ...data.flags, deathwatch: { ...data.flags?.deathwatch, preserveChatScroll: true } };
    return FoundryAdapter.createChatMessage(
      { ...data, ...this.messageVisibility(visibility), flags }, { scroll: false }
    );
  }

  static hit(options, roll, fury, baseDamage = roll.total, otherRolls = []) {
    const confirmation = fury?.confirmation;
    return {
      options: { ...options, damage: baseDamage + (fury?.totalDamage ?? 0) },
      baseDamage,
      formula: roll.formula ?? '',
      dice: (roll.dice ?? []).map(die => ({
        faces: die.faces,
        results: die.results.map(result => ({
          value: result.result, active: result.active !== false, adjusted: result.count ?? null
        }))
      })),
      fury: fury ? {
        damage: fury.totalDamage,
        confirmed: confirmation.confirmed,
        reason: confirmation.reason ?? null,
        attacker: confirmation.roll ? { value: confirmation.roll.total, target: confirmation.targetNumber } : null,
        defender: confirmation.defenderRoll
          ? { value: confirmation.defenderRoll.total, target: confirmation.defenderTargetNumber } : null,
        bonusDice: fury.bonusRolls.map(die => die.total)
      } : null,
      rolls: [roll, ...otherRolls, confirmation?.roll, confirmation?.defenderRoll, ...fury?.bonusRolls ?? []].filter(Boolean)
    };
  }

  static devastatingCohesionNotice(target, rating) {
    return rating > 0 && target?.type === 'character' && target.system.mode === MODES.SQUAD
      ? 'Devastating: 1 Cohesion damage (apply manually)'
      : '';
  }

  static render(title, hits, { actionable = false, intro = '', outcomes = [], target } = {}) {
    const count = hits.length;
    const rows = hits.map(({ options, fury }, index) => {
      const furyLabel = fury ? (fury.confirmed ? ` · Fury +${fury.damage}` : ' · Fury failed') : '';
      const button = actionable ? ` <button type="button" class="dw-apply-hit" data-hit="${index}">Apply Damage</button>` : '';
      const cohesion = this.devastatingCohesionNotice(target, options.devastatingRating);
      return `<li><strong>${Sanitizer.escape(options.location)}</strong> · ${options.damage} damage${furyLabel}${outcomes[index] ? ` · ${outcomes[index]}` : ''}${cohesion ? ` · ${cohesion}` : ''}${button}</li>`;
    }).join('');

    const details = hits.map(({ options, formula, dice, baseDamage, fury }) => {
      const baseDice = dice.map(die => `d${die.faces} (${die.results.map(result => {
        const face = result.adjusted !== null && result.adjusted !== result.value
          ? `${result.value} → ${result.adjusted}` : result.value;
        return result.active ? face : `${face} dropped`;
      }).join(', ')})`).join(', ');
      const cover = options.coverArmorPoints ? ` · Cover ${options.coverArmorPoints} AP` : '';
      const armor = options.ignoreArmor ? 'Ignores armour' : `Pen ${options.penetration}${cover}`;
      const base = `${Sanitizer.escape(formula)}${baseDice ? ` [${baseDice}]` : ''} = ${baseDamage}`;
      let confirmation = '';
      if (fury) {
        confirmation = fury.reason ? `Auto-confirmed by ${fury.reason}`
          : `Confirmation ${fury.attacker.value} vs ${fury.attacker.target}`;
        if (fury.defender) confirmation += ` · Defender ${fury.defender.value} vs ${fury.defender.target}`;
        if (fury.bonusDice.length) confirmation += ` · Bonus dice ${fury.bonusDice.join(', ')}`;
      }
      return `<li><strong>${Sanitizer.escape(options.location)}</strong> · ${base}<br>${armor} · ${Sanitizer.escape(options.damageType)}${confirmation ? `<br>${confirmation}` : ''}</li>`;
    }).join('');

    return `<div class="dw-damage-card"><strong>${Sanitizer.escape(title)} · ${count} hit${count === 1 ? '' : 's'}</strong>${intro}
      <ol>${rows}</ol><details><summary>Roll details</summary><ol>${details}</ol></details></div>`;
  }

  static async publish(actor, name, targetToken, tokenInfo, hits, visibility, { intro = '', rolls = [], psychicDamageTest, deferHorde = false } = {}) {
    const target = targetToken?.actor;
    const title = [name, target?.name].filter(Boolean).join(' · ');
    if (target?.type === 'horde' && hits.length && !deferHorde) {
      const batch = hits.map(({ options, ...breakdown }) => ({
        ...options,
        breakdown: { ...breakdown, rolls: breakdown.rolls.map(roll => JSON.stringify(roll)) }
      }));
      const chat = { title, intro, visibility, psychicDamageTest, rolls: rolls.map(roll => JSON.stringify(roll)) };
      return target.system.receiveBatchDamage(batch, targetToken.document ?? targetToken, undefined, chat);
    }
    return this.post({
      speaker: FoundryAdapter.getChatSpeaker(actor),
      content: this.render(title, hits, { actionable: Boolean(tokenInfo && target), intro, target }),
      rolls: [...rolls, ...hits.flatMap(hit => hit.rolls)],
      flags: { deathwatch: {
        ...(psychicDamageTest && { psychicDamageTest }),
        ...(tokenInfo && target && {
          damageCard: { tokenInfo, targetId: target.id, attackerUuid: actor.uuid ?? null, hits: hits.map(hit => hit.options) }
        })
      } }
    }, visibility);
  }
}
