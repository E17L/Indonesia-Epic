"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { computeTotal } from "@/server/domain/pricing";
import type { PartnerScheduleCatalogDto } from "@/server/services/partner-hub-service";
import { createPartnerBookingApi } from "@/services/partner/partner-hub-api";

export interface PartnerParticipantDraft {
  fullName: string;
  identityNumber: string;
  specialRequests: string;
}

const emptyDraft = (): PartnerParticipantDraft => ({
  fullName: "",
  identityNumber: "",
  specialRequests: "",
});

function resizeDrafts(prev: PartnerParticipantDraft[], count: number): PartnerParticipantDraft[] {
  if (prev.length === count) return prev;
  if (prev.length > count) return prev.slice(0, count);
  return [...prev, ...Array.from({ length: count - prev.length }, emptyDraft)];
}

export function usePartnerBooking(schedules: PartnerScheduleCatalogDto[]) {
  const router = useRouter();
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>(
    schedules.find((s) => !s.isFull)?.id ?? "",
  );
  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === selectedScheduleId) ?? null,
    [schedules, selectedScheduleId],
  );

  const maxSeats = Math.max(1, selectedSchedule?.availableSlots ?? 1);
  const [adultCount, setAdultCountState] = useState(1);
  const [childCount, setChildCountState] = useState(0);
  const [adultDrafts, setAdultDrafts] = useState<PartnerParticipantDraft[]>([emptyDraft()]);
  const [childDrafts, setChildDrafts] = useState<PartnerParticipantDraft[]>([]);

  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [agencyBookingRef, setAgencyBookingRef] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"doku" | "bank_transfer_manual">("doku");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const setAdultCount = useCallback(
    (next: number) => {
      const clamped = Math.max(1, Math.min(next, maxSeats));
      const adjustedChild = Math.min(childCount, Math.max(0, maxSeats - clamped));
      setAdultCountState(clamped);
      setAdultDrafts((prev) => resizeDrafts(prev, clamped));
      if (adjustedChild !== childCount) {
        setChildCountState(adjustedChild);
        setChildDrafts((prev) => resizeDrafts(prev, adjustedChild));
      }
    },
    [childCount, maxSeats],
  );

  const setChildCount = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, Math.max(0, maxSeats - adultCount)));
      setChildCountState(clamped);
      setChildDrafts((prev) => resizeDrafts(prev, clamped));
    },
    [adultCount, maxSeats],
  );

  const updateAdultDraft = useCallback((idx: number, patch: Partial<PartnerParticipantDraft>) => {
    setAdultDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  }, []);

  const updateChildDraft = useCallback((idx: number, patch: Partial<PartnerParticipantDraft>) => {
    setChildDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  }, []);

  const totals = useMemo(() => {
    if (!selectedSchedule) return { net: 0, retail: 0, margin: 0, currency: "IDR" };
    const net = computeTotal(
      selectedSchedule.netPriceAdult,
      selectedSchedule.netPriceChild,
      adultCount,
      childCount,
    );
    const retail = computeTotal(
      selectedSchedule.publicPriceAdult,
      selectedSchedule.publicPriceChild,
      adultCount,
      childCount,
    );
    return {
      net,
      retail,
      margin: Math.max(0, retail - net),
      currency: selectedSchedule.currency,
    };
  }, [adultCount, childCount, selectedSchedule]);

  const submitPartnerBooking = useCallback(async () => {
    if (!selectedSchedule) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await createPartnerBookingApi({
        scheduleId: selectedSchedule.id,
        adultCount,
        childCount,
        contact: {
          name: leadName,
          email: leadEmail,
          phone: leadPhone,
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
        paymentMethod,
        agencyBookingRef: agencyBookingRef.trim() || null,
      });

      if (created.paymentMethod === "doku" && created.paymentUrl) {
        window.location.assign(created.paymentUrl);
        return;
      }

      router.push(`/partner/bookings/${created.bookingId}`);
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to create B2B booking");
      setSubmitting(false);
    }
  }, [
    adultCount,
    adultDrafts,
    agencyBookingRef,
    childCount,
    childDrafts,
    leadEmail,
    leadName,
    leadPhone,
    paymentMethod,
    router,
    selectedSchedule,
  ]);

  return {
    selectedScheduleId,
    setSelectedScheduleId,
    selectedSchedule,
    maxSeats,
    adultCount,
    childCount,
    setAdultCount,
    setChildCount,
    adultDrafts,
    childDrafts,
    updateAdultDraft,
    updateChildDraft,
    leadName,
    setLeadName,
    leadEmail,
    setLeadEmail,
    leadPhone,
    setLeadPhone,
    agencyBookingRef,
    setAgencyBookingRef,
    paymentMethod,
    setPaymentMethod,
    totals,
    submitting,
    errorMessage,
    submitPartnerBooking,
  };
}
