import { describe, expect, it } from "vitest";
import { applyDiscount, computeTotal, resolveB2bUnitPrices, roundToUnit } from "./pricing";

describe("roundToUnit (B-08: nearest Rp 1,000, half-up)", () => {
  it.each([
    [1_049_325, 1_049_000],
    [1_049_500, 1_050_000],
    [1_049_499, 1_049_000],
    [999, 1_000],
    [499, 0],
    [0, 0],
  ])("%i -> %i", (input, expected) => {
    expect(roundToUnit(input, 1000)).toBe(expected);
  });

  it("rejects negative amounts and invalid units", () => {
    expect(() => roundToUnit(-1, 1000)).toThrow(RangeError);
    expect(() => roundToUnit(1, 0)).toThrow(RangeError);
  });
});

describe("applyDiscount", () => {
  it("applies tier % and rounds to nearest thousand", () => {
    expect(applyDiscount(1_234_500, 15, 1000)).toBe(1_049_000); // 1,049,325
    expect(applyDiscount(2_500_000, 10, 1000)).toBe(2_250_000);
    expect(applyDiscount(1_000_000, 12.5, 1000)).toBe(875_000);
  });

  it("is exact at half boundaries (no float drift)", () => {
    // 1,001,000 * 0.85 = 850,850 -> 851,000
    expect(applyDiscount(1_001_000, 15, 1000)).toBe(851_000);
    // 3,300,000 * 0.85 = 2,805,000 exactly
    expect(applyDiscount(3_300_000, 15, 1000)).toBe(2_805_000);
    // 1,010,000 * 0.95 = 959,500 -> 960,000 (half-up)
    expect(applyDiscount(1_010_000, 5, 1000)).toBe(960_000);
  });

  it("never exceeds the public price after rounding", () => {
    expect(applyDiscount(1_500, 0, 1000)).toBe(1_500);
  });

  it("handles 0% and 100%", () => {
    expect(applyDiscount(1_000_000, 0, 1000)).toBe(1_000_000);
    expect(applyDiscount(1_000_000, 100, 1000)).toBe(0);
  });
});

describe("resolveB2bUnitPrices hierarchy", () => {
  const base = { publicPriceAdult: 2_000_000, publicPriceChild: 1_500_000, tierDiscountPercent: 20, roundingUnit: 1000 };

  it("1. agency override wins over tier override and discount", () => {
    const r = resolveB2bUnitPrices({
      ...base,
      agencyOverride: { netPriceAdult: 1_234_567, netPriceChild: 900_000 },
      tierOverride: { netPriceAdult: 1_700_000, netPriceChild: 1_200_000 },
    });
    expect(r).toEqual({ unitAdult: 1_234_567, unitChild: 900_000, priceSource: "agency_override", appliedDiscountPercent: null });
  });

  it("2. tier override wins over discount", () => {
    const r = resolveB2bUnitPrices({ ...base, tierOverride: { netPriceAdult: 1_700_000, netPriceChild: 1_200_000 } });
    expect(r.priceSource).toBe("tier_override");
    expect(r.unitAdult).toBe(1_700_000);
  });

  it("3. falls back to tier discount", () => {
    const r = resolveB2bUnitPrices(base);
    expect(r).toEqual({ unitAdult: 1_600_000, unitChild: 1_200_000, priceSource: "tier_discount", appliedDiscountPercent: 20 });
  });
});

describe("computeTotal", () => {
  it("multiplies rounded unit prices by pax", () => {
    expect(computeTotal(1_049_000, 700_000, 2, 1)).toBe(2_798_000);
  });
});
