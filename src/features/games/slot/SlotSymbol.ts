// Deterministic slot-symbol mapping for prizes.
// Every prize gets a stable symbol derived from its id, so the reel strip and
// the winning payline always agree, across reloads and devices.

const SYMBOL_POOL = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣", "🍀", "🎁"] as const;

export type SlotSymbol = (typeof SYMBOL_POOL)[number];

export function slotSymbolForPrize(prizeId: string): SlotSymbol {
  let hash = 0;
  for (let i = 0; i < prizeId.length; i++) {
    hash = (hash * 31 + prizeId.charCodeAt(i)) >>> 0;
  }
  return SYMBOL_POOL[hash % SYMBOL_POOL.length];
}

export const ALL_SLOT_SYMBOLS = SYMBOL_POOL;
