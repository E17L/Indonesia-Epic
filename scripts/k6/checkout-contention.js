/**
 * Phase 9 Staging Load & Shared-Capacity Contention Script (k6)
 *
 * Usage against staging:
 *   k6 run -e BASE_URL=https://staging.example.com \
 *          -e SCHEDULE_ID=<active-schedule-uuid> \
 *          -e CRON_SECRET=<cron-secret> \
 *          scripts/k6/checkout-contention.js
 *
 * Verifies:
 *   1. 60 concurrent checkouts sustain p95 < 800 ms on booking APIs.
 *   2. Every response is either 201 (reserved) or 409 (sold out) — zero 5xx errors.
 *   3. Post-run capacity drift check (/api/cron/reconcile-capacity) reports 0 drift.
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  scenarios: {
    concurrent_checkouts: {
      executor: "per-vu-iterations",
      vus: 60,
      iterations: 1,
      maxDuration: "30s",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<800"],
    checks: ["rate==1.0"],
  },
};

const BASE_URL = (__ENV.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const SCHEDULE_ID = __ENV.SCHEDULE_ID || "";
const CRON_SECRET = __ENV.CRON_SECRET || "";

export default function runContentionIteration() {
  const availRes = http.get(`${BASE_URL}/api/schedules`);
  check(availRes, {
    "public schedules returns 200": (r) => r.status === 200,
    "public schedules has no B2B fields": (r) =>
      !r.body.includes("netPrice") && !r.body.includes("partnerAgencyId"),
  });

  if (!SCHEDULE_ID) {
    sleep(0.1);
    return;
  }

  const vuId = __VU;
  const payload = JSON.stringify({
    scheduleId: SCHEDULE_ID,
    adultCount: 1,
    childCount: 0,
    locale: "en",
    contact: {
      name: `Load Test Traveler ${vuId}`,
      email: `k6-vu-${vuId}-${Date.now()}@loadtest.invalid`,
      phone: "+6281200001111",
    },
    participants: [
      {
        fullName: `Load Test Traveler ${vuId}`,
        participantType: "adult",
      },
    ],
  });

  const bookingRes = http.post(`${BASE_URL}/api/bookings`, payload, {
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": `198.51.100.${(vuId % 240) + 10}`,
    },
  });

  check(bookingRes, {
    "checkout returns 201 (reserved) or 409 (clean sold-out) with zero 5xx": (r) =>
      r.status === 201 || r.status === 409,
  });
}

export function teardown() {
  if (!CRON_SECRET) return;
  const driftRes = http.post(`${BASE_URL}/api/cron/reconcile-capacity`, null, {
    headers: {
      Authorization: `Bearer ${CRON_SECRET}`,
      Accept: "application/json",
    },
  });
  check(driftRes, {
    "post-contention capacity drift check is healthy (0 drift)": (r) => {
      if (r.status !== 200) return false;
      const body = JSON.parse(r.body);
      return body.healthy === true && body.driftCount === 0;
    },
  });
}
