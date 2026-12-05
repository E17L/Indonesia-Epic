import { describe, expect, it } from "vitest";
import { BOOKING_REFERENCE_PATTERN, generateBookingReference } from "./booking-reference";
import { bookingRequestSchema } from "./booking-schemas";

describe("generateBookingReference", () => {
  it("uses TRV-YYYYMMDD-XXXXXX in Asia/Jakarta date", () => {
    // 2026-12-05T18:30Z is already 6 Dec in Jakarta (UTC+7)
    const ref = generateBookingReference(new Date("2026-12-05T18:30:00Z"));
    expect(ref).toMatch(BOOKING_REFERENCE_PATTERN);
    expect(ref.startsWith("TRV-20261206-")).toBe(true);
  });

  it("is practically unique", () => {
    const refs = new Set(Array.from({ length: 5000 }, () => generateBookingReference()));
    expect(refs.size).toBe(5000);
  });
});

describe("bookingRequestSchema", () => {
  const valid = {
    scheduleId: "6f1c1a3e-6a4f-4a0c-9d38-0c1f3d6b2f11",
    adultCount: 2,
    childCount: 1,
    contact: { name: "Budi", email: "Budi@Example.com ", phone: "+62 812-3456-7890" },
    participants: [
      { fullName: "Budi", participantType: "adult" },
      { fullName: "Sari", participantType: "adult" },
      { fullName: "Ani", participantType: "child" },
    ],
    paymentMethod: "doku",
  };

  it("accepts a valid payload and normalises email", () => {
    const parsed = bookingRequestSchema.parse(valid);
    expect(parsed.contact.email).toBe("budi@example.com");
    expect(parsed.paymentPlan).toBe("full");
  });

  it("rejects client-supplied prices (strict, BR-3)", () => {
    expect(bookingRequestSchema.safeParse({ ...valid, totalAmount: 1 }).success).toBe(false);
  });

  it("rejects participant/pax mismatch", () => {
    expect(bookingRequestSchema.safeParse({ ...valid, childCount: 0 }).success).toBe(false);
  });

  it("requires at least one adult", () => {
    expect(
      bookingRequestSchema.safeParse({
        ...valid,
        adultCount: 0,
        childCount: 1,
        participants: [{ fullName: "Ani", participantType: "child" }],
      }).success,
    ).toBe(false);
  });
});
