import type { PriceSource } from "@/server/db/schema";

/**
 * Money helpers. All amounts are whole IDR held in JS numbers
 * (safe up to ~9e15, far above any booking total).
 */

/** Round half-up to the nearest `unit` (DECISIONS.md B-08: Rp 1,000). */
export function roundToUnit(amount: number, unit: number): number {
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError(`Invalid amount: ${amount}`);
  if (!Number.isInteger(unit) || unit <= 0) throw new RangeError(`Invalid rounding unit: ${unit}`);
  return Math.floor((amount + unit / 2) / unit) * unit;
}

/**
 * Applies a percentage discount (max 2 decimals) using integer arithmetic,
 * then rounds half-up to `unit`. Result is capped at the public price so
 * rounding can never make a B2B rate more expensive than retail.
 */
export function applyDiscount(publicPrice: number, discountPercent: number, unit: number): number {
  if (discountPercent < 0 || discountPercent > 100) throw new RangeError(`Invalid discount: ${discountPercent}`);
  const price = Math.round(publicPrice);
  const basisPoints = Math.round(discountPercent * 100); // 15.5% -> 1550
  const scaled = price * (10_000 - basisPoints); // exact integer
  const denominator = unit * 10_000;
  const rounded = Math.floor((scaled + denominator / 2) / denominator) * unit;
  return Math.min(rounded, price);
}

export interface PriceOverride {
  netPriceAdult: number;
  netPriceChild: number;
}

export interface ResolveB2bPriceInput {
  publicPriceAdult: number;
  publicPriceChild: number;
  tierDiscountPercent: number;
  agencyOverride?: PriceOverride | null;
  tierOverride?: PriceOverride | null;
  roundingUnit: number;
}

export interface ResolvedUnitPrices {
  unitAdult: number;
  unitChild: number;
  priceSource: PriceSource;
  appliedDiscountPercent: number | null;
}

/**
 * B2B price hierarchy (SYSTEM_ARCHITECTURE.md §3.4):
 *   1. agency contract override  2. tier schedule override  3. tier default discount.
 * Explicit overrides are used exactly as entered (no rounding).
 */
export function resolveB2bUnitPrices(input: ResolveB2bPriceInput): ResolvedUnitPrices {
  if (input.agencyOverride) {
    return {
      unitAdult: input.agencyOverride.netPriceAdult,
      unitChild: input.agencyOverride.netPriceChild,
      priceSource: "agency_override",
      appliedDiscountPercent: null,
    };
  }
  if (input.tierOverride) {
    return {
      unitAdult: input.tierOverride.netPriceAdult,
      unitChild: input.tierOverride.netPriceChild,
      priceSource: "tier_override",
      appliedDiscountPercent: null,
    };
  }
  return {
    unitAdult: applyDiscount(input.publicPriceAdult, input.tierDiscountPercent, input.roundingUnit),
    unitChild: applyDiscount(input.publicPriceChild, input.tierDiscountPercent, input.roundingUnit),
    priceSource: "tier_discount",
    appliedDiscountPercent: input.tierDiscountPercent,
  };
}

export function computeTotal(unitAdult: number, unitChild: number, adults: number, children: number): number {
  return unitAdult * adults + unitChild * children;
}
