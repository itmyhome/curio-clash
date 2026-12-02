export function getTierAttackBonus(tier) {
  return tier === "SSR" || tier === "UR" ? 1 : 0;
}

export function getSameSizeAttackBonus(card, opponent) {
  const size = card?.size_cls;
  if ((size !== 0 && size !== 1 && size !== 2) || size !== opponent?.size_cls) return 0;
  return getTierAttackBonus(card.tier);
}
