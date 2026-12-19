import { CHARACTERISTICS } from '../../helpers/constants/characteristic-constants.mjs';

export const BLIND_TRAIT_KEY = 'blind';
export const BLINDED_STATUS_ID = 'blinded';

// These IDs identify persisted modifiers from earlier versions of the trait.
export function isLegacyBlindTraitModifier(modifier) {
  return modifier?.effectType === 'characteristic'
    && ((modifier._id === 'blind-bs-penalty' && modifier.valueAffected === CHARACTERISTICS.BS)
      || (modifier._id === 'blind-ws-penalty' && modifier.valueAffected === CHARACTERISTICS.WS));
}

export function isLegacyBlindedModifier(modifier) {
  return modifier?._statusId === BLINDED_STATUS_ID
    && modifier.effectType === 'characteristic' && modifier.valueAffected === CHARACTERISTICS.WS;
}

function isBlindTrait(item) {
  if (item?.type !== 'trait') return false;
  const { key, modifiers } = item.system ?? {};
  return key ? key === BLIND_TRAIT_KEY : Boolean(modifiers?.some(isLegacyBlindTraitModifier));
}

export function getBlindTestEffect(actor, characteristic) {
  if (characteristic !== CHARACTERISTICS.BS && characteristic !== CHARACTERISTICS.WS) return null;
  const isBlind = actor.statuses?.has(BLINDED_STATUS_ID)
    || Array.from(actor.items?.values?.() ?? []).some(isBlindTrait);
  if (!isBlind) return null;

  return characteristic === CHARACTERISTICS.BS
    ? { modifier: 0, automaticFailure: 'Blind' }
    : { modifier: -30 };
}
