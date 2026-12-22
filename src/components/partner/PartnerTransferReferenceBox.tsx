"use client";

import type { FormEvent } from "react";
import { usePartnerTransferReferenceBox } from "@/hooks/usePartnerFinance";

export function PartnerTransferReferenceBox({
  bookingId,
  initialReference,
  canMutate,
}: {
  bookingId: string;
  initialReference: string | null;
  canMutate: boolean;
}) {
  const box = usePartnerTransferReferenceBox(bookingId, initialReference);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await box.submit();
  }

  return (
    <div className="schedule-card schedule-card-surface form-stack">
      <strong>Wire transfer reference</strong>
      {box.currentReference ? (
        <div>
          Submitted reference:{" "}
          <code className="mono-code booking-ref-code">{box.currentReference}</code>
        </div>
      ) : (
        <p className="muted-copy">
          Once you complete the wire transfer, submit your bank slip / BI-FAST / RTGS reference so
          Operations &amp; Finance can verify and settle your reservation promptly.
        </p>
      )}

      {box.errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {box.errorMessage}
        </div>
      ) : null}

      {box.savedNotice ? (
        <div role="status" className="alert-banner alert-success">
          Transfer reference recorded. Awaiting Finance verification.
        </div>
      ) : null}

      {canMutate ? (
        <form onSubmit={handleSubmit} className="form-stack">
          <label className="field">
            <span className="field-label">Bank Slip / Wire Reference No.</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              placeholder="e.g. MANDIRI-99281726"
              className="input"
              value={box.bankReference}
              onChange={(e) => box.setBankReference(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Sending Bank Name (Optional)</span>
            <input
              type="text"
              maxLength={100}
              placeholder="e.g. BCA Corporate"
              className="input"
              value={box.payerBankName}
              onChange={(e) => box.setPayerBankName(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Note to Finance (Optional)</span>
            <input
              type="text"
              maxLength={500}
              className="input"
              value={box.transferNote}
              onChange={(e) => box.setTransferNote(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={box.submitting}>
            {box.submitting
              ? "Submitting…"
              : box.currentReference
                ? "Update Wire Reference"
                : "Submit Wire Reference"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
