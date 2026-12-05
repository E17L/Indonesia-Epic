"use client";

import { useCallback, useEffect, useState } from "react";
import type { PublicScheduleDto } from "@/server/services/public-schedule-service";
import { fetchPackageAvailability } from "@/services/b2c/availability-api";

export type PackageAvailabilityState =
  | { status: "loading"; schedules: []; reload: () => void }
  | { status: "error"; schedules: []; reload: () => void }
  | { status: "ready"; schedules: PublicScheduleDto[]; reload: () => void };

interface InternalEntry {
  key: string;
  status: "ready" | "error";
  schedules: PublicScheduleDto[];
}

/**
 * React hook managing live schedule availability fetching, cancellation on
 * slug/unmount changes, and manual refresh.
 */
export function usePackageAvailability(slug: string): PackageAvailabilityState {
  const [refreshTick, setRefreshTick] = useState(0);
  const [entry, setEntry] = useState<InternalEntry | null>(null);

  const requestKey = `${slug}:${refreshTick}`;

  const reload = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchPackageAvailability(slug, controller.signal)
      .then((schedules) => {
        if (!controller.signal.aborted) {
          setEntry({ key: requestKey, status: "ready", schedules });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEntry({ key: requestKey, status: "error", schedules: [] });
        }
      });

    return () => {
      controller.abort();
    };
  }, [slug, requestKey]);

  if (!entry || entry.key !== requestKey) {
    return { status: "loading", schedules: [], reload };
  }
  if (entry.status === "error") {
    return { status: "error", schedules: [], reload };
  }
  return { status: "ready", schedules: entry.schedules, reload };
}
