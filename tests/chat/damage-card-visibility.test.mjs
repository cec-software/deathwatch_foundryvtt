import { jest } from '@jest/globals';
import { DamageCard } from '../../src/module/helpers/ui/damage-card.mjs';

describe('damage message visibility', () => {
  afterEach(() => jest.restoreAllMocks());

  test('a normal GM roll keeps its player author in the audience', () => {
    const originalMode = ChatMessage.applyMode;
    const originalUser = game.user;
    ChatMessage.applyMode = data => { data.whisper = ['gm']; data.blind = false; };
    game.user = { id: 'player', isGM: false };
    try {
      expect(DamageCard.messageVisibility(DamageCard.visibility())).toEqual({ whisper: ['gm', 'player'], blind: false });
    } finally {
      game.user = originalUser;
      if (originalMode) ChatMessage.applyMode = originalMode;
      else delete ChatMessage.applyMode;
    }
  });

  test('v13 damage messages preserve a reader’s position even when posted by that reader', async () => {
    const originalFoundry = global.foundry;
    const originalRelease = game.release;
    const scroll = jest.fn();
    class ChatLog {
      isAtBottom = false;
      async postOne() { await this.scrollBottom({ waitImages: true }); }
      async scrollBottom() { scroll(); }
    }
    const message = { getFlag: (_scope, key) => key === 'preserveChatScroll' };
    game.release = { generation: 13 };
    global.foundry = { applications: { sidebar: { tabs: { ChatLog } } } };
    try {
      DamageCard.preserveLegacyScroll();
      const log = new ChatLog();
      await log.postOne(message);
      expect(scroll).not.toHaveBeenCalled();
      await log.postOne({ getFlag: () => undefined });
      expect(scroll).toHaveBeenCalledTimes(1);
      log.isAtBottom = true;
      await log.postOne(message);
      expect(scroll).toHaveBeenCalledTimes(2);
    } finally {
      game.release = originalRelease;
      global.foundry = originalFoundry;
    }
  });
});
