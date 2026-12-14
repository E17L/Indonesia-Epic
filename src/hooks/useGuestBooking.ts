"use client";

import { useCallback, useState } from "react";
import type { AppLocale } from "@/i18n/routing";
import type {
  CustomerBookingDetailDto,
  CustomerParticipantDto,
} from "@/server/services/guest-booking-service";
import { retryB2cBookingPaymentRequest } from "@/services/b2c/checkout-api";
import {
  requestBookingLookupApi,
  updateBookingParticipantsApi,
} from "@/services/b2c/customer-bookings-api";

export function useBookingLookup(locale: AppLocale) {
  const [bookingReference, setBookingReference] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const submitLookup = useCallback(async () => {
    setSubmitting(true);
    setErrorMessage(null);
    setSubmittedMessage(null);
    try {
      const res = await requestBookingLookupApi({
        bookingReference: bookingReference.trim().toUpperCase(),
        email: email.trim(),
        locale,
      });
      setSubmittedMessage(res.message);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Lookup request failed");
    } finally {
      setSubmitting(false);
    }
  }, [bookingReference, email, locale]);

  return {
    bookingReference,
    setBookingReference,
    email,
    setEmail,
    submitting,
    submittedMessage,
    errorMessage,
    submitLookup,
  };
}

export function useBookingDetailEditor(
  initialBooking: CustomerBookingDetailDto,
  locale: AppLocale,
  accessToken?: string | null,
) {
  const [booking, setBooking] = useState<CustomerBookingDetailDto>(initialBooking);
  const [participants, setParticipants] = useState<CustomerParticipantDto[]>(
    initialBooking.participants,
  );
  const [savingManifest, setSavingManifest] = useState(false);
  const [retryingPayment, setRetryingPayment] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const updateParticipantField = useCallback(
    (id: string, patch: Partial<Pick<CustomerParticipantDto, "fullName" | "identityNumber" | "specialRequests">>) => {
      setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
      setSavedNotice(false);
    },
    [],
  );

  const saveParticipants = useCallback(async () => {
    setSavingManifest(true);
    setErrorMessage(null);
    setSavedNotice(false);
    try {
      const updated = await updateBookingParticipantsApi(booking.id, {
        accessToken: accessToken ?? null,
        participants: participants.map((p) => ({
          id: p.id,
          fullName: p.fullName,
          identityNumber: p.identityNumber?.trim() || null,
          specialRequests: p.specialRequests?.trim() || null,
        })),
      });
      setBooking(updated);
      setParticipants(updated.participants);
      setSavedNotice(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to update manifest");
    } finally {
      setSavingManifest(false);
    }
  }, [accessToken, booking.id, participants]);

  const resumeDokuPayment = useCallback(async () => {
    setRetryingPayment(true);
    setErrorMessage(null);
    try {
      const payment = await retryB2cBookingPaymentRequest(booking.id, {
        contactEmail: booking.contactEmail,
        locale,
      });
      window.location.assign(payment.paymentUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to resume payment");
      setRetryingPayment(false);
    }
  }, [booking.contactEmail, booking.id, locale]);

  return {
    booking,
    participants,
    updateParticipantField,
    saveParticipants,
    savingManifest,
    resumeDokuPayment,
    retryingPayment,
    errorMessage,
    savedNotice,
  };
}
