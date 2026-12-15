"use client";

import { useCallback, useState } from "react";
import type { SubmitPartnerBankTransferReferenceInput } from "@/server/domain/partner-schemas";
import type { PartnerFinancialSummaryDto } from "@/server/services/partner-hub-service";
import {
  fetchPartnerFinanceSummaryApi,
  submitPartnerBankTransferReferenceApi,
} from "@/services/partner/partner-hub-api";

export function usePartnerFinanceSummary(initialSummary: PartnerFinancialSummaryDto) {
  const [summary, setSummary] = useState<PartnerFinancialSummaryDto>(initialSummary);
  const [submittingBookingId, setSubmittingBookingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const fresh = await fetchPartnerFinanceSummaryApi();
    setSummary(fresh);
  }, []);

  const submitTransferReference = useCallback(
    async (bookingId: string, payload: SubmitPartnerBankTransferReferenceInput) => {
      setSubmittingBookingId(bookingId);
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const res = await submitPartnerBankTransferReferenceApi(bookingId, payload);
        await reload();
        setSuccessMessage(
          `Submitted transfer reference "${res.submittedBankReference}" for ${res.paymentInvoiceNumber}. Operations & Finance will verify shortly.`,
        );
        return true;
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Failed to submit transfer reference");
        return false;
      } finally {
        setSubmittingBookingId(null);
      }
    },
    [reload],
  );

  return {
    summary,
    submittingBookingId,
    errorMessage,
    successMessage,
    submitTransferReference,
  };
}

export function usePartnerTransferReferenceBox(
  bookingId: string,
  initialReference: string | null,
) {
  const [currentReference, setCurrentReference] = useState<string | null>(initialReference);
  const [bankReference, setBankReference] = useState(initialReference ?? "");
  const [payerBankName, setPayerBankName] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const submit = useCallback(async () => {
    setSubmitting(true);
    setErrorMessage(null);
    setSavedNotice(false);
    try {
      const res = await submitPartnerBankTransferReferenceApi(bookingId, {
        bankReference,
        payerBankName: payerBankName.trim() || null,
        transferNote: transferNote.trim() || null,
      });
      setCurrentReference(res.submittedBankReference);
      setBankReference(res.submittedBankReference);
      setPayerBankName("");
      setSavedNotice(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to submit transfer reference");
    } finally {
      setSubmitting(false);
    }
  }, [bankReference, bookingId, payerBankName, transferNote]);

  return {
    currentReference,
    bankReference,
    setBankReference,
    payerBankName,
    setPayerBankName,
    transferNote,
    setTransferNote,
    submitting,
    errorMessage,
    savedNotice,
    submit,
  };
}
