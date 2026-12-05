import "server-only";
import { serverEnv } from "@/server/config/env";
import type { BookingPolicy } from "@/server/services/booking-service";

export function bookingPolicyFromEnv(): BookingPolicy {
  const env = serverEnv();
  return {
    holdMinutesDoku: env.BOOKING_HOLD_MINUTES_DOKU,
    holdMinutesBankTransfer: env.BOOKING_HOLD_MINUTES_BANK_TRANSFER,
    roundingUnit: env.B2B_PRICE_ROUNDING_UNIT,
    featureDp: env.FEATURE_DP,
    featureB2bCredit: env.FEATURE_B2B_CREDIT,
  };
}
