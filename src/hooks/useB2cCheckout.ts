"use client";

import { useCallback, useMemo, useState } from "react";
import type { AppLocale } from "@/i18n/routing";
import { computeTotal } from "@/server/domain/pricing";
import type { PublicScheduleDto } from "@/server/services/public-schedule-service";
import { submitB2cCheckoutRequest } from "@/services/b2c/checkout-api";

export interface ParticipantDraft {
  fullName: string;
  identityNumber: string;
  specialRequests: string;
}

const emptyDraft = (): ParticipantDraft => ({
  fullName: "",
  identityNumber: "",
  specialRequests: "",
});

function resizeDrafts(prev: ParticipantDraft[], count: number): ParticipantDraft[] {
  if (prev.length === count) return prev;
  if (prev.length > count) return prev.slice(0, count);
  return [...prev, ...Array.from({ length: count - prev.length }, emptyDraft)];
}

export function useB2cCheckout(input: {
  schedule: PublicScheduleDto;
  locale: AppLocale;
  prefilledContact: { name: string; email: string } | null;
}) {
  const maxSeats = Math.max(1, input.schedule.availableSlots);

  const [adultCount, setAdultCountState] = useState(1);
  const [childCount, setChildCountState] = useState(0);
  const [adultDrafts, setAdultDrafts] = useState<ParticipantDraft[]>([
    {
      fullName: input.prefilledContact?.name ?? "",
      identityNumber: "",
      specialRequests: "",
    },
  ]);
  const [childDrafts, setChildDrafts] = useState<ParticipantDraft[]>([]);

  const [contactName, setContactName] = useState(input.prefilledContact?.name ?? "");
  const [contactEmail, setContactEmail] = useState(input.prefilledContact?.email ?? "");
  const [contactPhone, setContactPhone] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const setAdultCount = useCallback(
    (next: number) => {
      const clamped = Math.max(1, Math.min(next, maxSeats));
      const adjustedChildren = Math.min(childCount, Math.max(0, maxSeats - clamped));
      setAdultCountState(clamped);
      setAdultDrafts((prev) => resizeDrafts(prev, clamped));
      if (adjustedChildren !== childCount) {
        setChildCountState(adjustedChildren);
        setChildDrafts((prev) => resizeDrafts(prev, adjustedChildren));
      }
    },
    [childCount, maxSeats],
  );

  const setChildCount = useCallback(
    (next: number) => {
      const maxChildren = Math.max(0, maxSeats - adultCount);
      const clamped = Math.max(0, Math.min(next, maxChildren));
      setChildCountState(clamped);
      setChildDrafts((prev) => resizeDrafts(prev, clamped));
    },
    [adultCount, maxSeats],
  );

  const updateAdultDraft = useCallback((index: number, patch: Partial<ParticipantDraft>) => {
    setAdultDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }, []);

  const updateChildDraft = useCallback((index: number, patch: Partial<ParticipantDraft>) => {
    setChildDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }, []);

  const estimatedTotal = useMemo(
    () =>
      computeTotal(
        input.schedule.publicPriceAdult,
        input.schedule.publicPriceChild,
        adultCount,
        childCount,
      ),
    [adultCount, childCount, input.schedule.publicPriceAdult, input.schedule.publicPriceChild],
  );

  const submitCheckout = useCallback(async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await submitB2cCheckoutRequest({
        scheduleId: input.schedule.id,
        adultCount,
        childCount,
        contact: {
          name: contactName,
          email: contactEmail,
          phone: contactPhone,
        },
        participants: [
          ...adultDrafts.map((d) => ({
            fullName: d.fullName,
            participantType: "adult" as const,
            identityNumber: d.identityNumber.trim() || null,
            specialRequests: d.specialRequests.trim() || null,
          })),
          ...childDrafts.map((d) => ({
            fullName: d.fullName,
            participantType: "child" as const,
            identityNumber: d.identityNumber.trim() || null,
            specialRequests: d.specialRequests.trim() || null,
          })),
        ],
        locale: input.locale,
        turnstileToken: turnstileToken || null,
      });

      window.location.assign(result.paymentUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to start payment");
      setSubmitting(false);
    }
  }, [
    adultCount,
    adultDrafts,
    childCount,
    childDrafts,
    contactEmail,
    contactName,
    contactPhone,
    input.locale,
    input.schedule.id,
    turnstileToken,
  ]);

  return {
    maxSeats,
    adultCount,
    childCount,
    setAdultCount,
    setChildCount,
    adultDrafts,
    childDrafts,
    updateAdultDraft,
    updateChildDraft,
    contactName,
    setContactName,
    contactEmail,
    setContactEmail,
    contactPhone,
    setContactPhone,
    setTurnstileToken,
    estimatedTotal,
    submitting,
    errorMessage,
    submitCheckout,
  };
}
