// Snapshot for embedded histories created before their item modifiers were authored.
// A disabled or edited entry still supersedes its original bonus.
const legacy = {
  'a-heros-shame': [
    { effectType: 'characteristic', valueAffected: 'ws', modifier: '5' },
    { effectType: 'characteristic', valueAffected: 'bs', modifier: '5' },
    { effectType: 'skill', valueAffected: 'command', modifier: '-10' },
  ],
  'a-heros-spirit': [
    { effectType: 'characteristic', valueAffected: 'ws', modifier: '15', armorCondition: 'solo' },
    { effectType: 'characteristic', valueAffected: 'bs', modifier: '15', armorCondition: 'solo' },
  ],
  'battered-by-war': [
    { effectType: 'skill', valueAffected: 'intimidate', modifier: '10' },
    { effectType: 'skill', valueAffected: 'charm', modifier: '-5' },
  ],
  'gauntlets-of-xirion': [
    { effectType: 'characteristic', valueAffected: 'ws', modifier: '10' },
    { effectType: 'characteristic', valueAffected: 'fel', modifier: '5', armorCondition: 'loyalist' },
  ],
  'helm-of-mordicus': [
    { effectType: 'characteristic', valueAffected: 'bs', modifier: '5', armorCondition: 'helmet' },
    { effectType: 'skill', valueAffected: 'command', modifier: '10', armorCondition: 'helmet' },
    { effectType: 'characteristic', valueAffected: 'fel', modifier: '5', armorCondition: 'helmet-marine' },
  ],
  'mk5-elements': [
    { effectType: 'characteristic', valueAffected: 'fel', modifier: '5', armorCondition: 'marine-component' },
  ],
  'mk6-elements': [
    { effectType: 'characteristic', valueAffected: 'ag', modifier: '5', armorCondition: 'leg' },
  ],
  'pauldrons-of-fury': [
    { effectType: 'characteristic-post-multiplier', valueAffected: 'str', modifier: '10' },
  ],
  'pristine-condition': [
    { effectType: 'initiative', valueAffected: '', modifier: '-3', armorCondition: 'damaged' },
  ],
  'the-emperors-finest': [
    { effectType: 'skill', valueAffected: 'command', modifier: '5' },
  ],
  'the-iron-greaves': [
    { effectType: 'characteristic', valueAffected: 'ag', modifier: '-10' },
  ],
  'unknown-provenance': [
    { effectType: 'characteristic-post-multiplier', valueAffected: 'str', modifier: '5', armorCondition: 'mission' },
    { effectType: 'characteristic', valueAffected: 'ws', modifier: '5', armorCondition: 'mission' },
    { effectType: 'characteristic', valueAffected: 'bs', modifier: '5', armorCondition: 'mission' },
    { effectType: 'characteristic', valueAffected: 'ag', modifier: '-10', armorCondition: 'mission' },
  ],
};

export function historyModifiers(history) {
  const entries = history.system.modifiers ?? [];
  if (history.system.historyModifierVersion >= 1) return entries;
  const defaults = legacy[history.system.historyKey];
  if (!Array.isArray(defaults)) return entries;
  const missing = defaults.filter(original => !entries.some(entry =>
    entry.effectType === original.effectType && entry.valueAffected === original.valueAffected));
  if (!missing.length) return entries;
  return [...entries, ...missing.map(mod => ({
    ...mod, name: history.name, enabled: true, type: 'equipment'
  }))];
}
