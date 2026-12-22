"use client";

import { useState, type FormEvent } from "react";
import { useAdminRefundsManager } from "@/hooks/useAdminOperations";
import { formatCurrency, formatCutoffWib } from "@/lib/formatters";
import type {
  AdminRefundEntryDto,
  AdminRefundablePaymentOptionDto,
} from "@/server/services/admin-operations-service";

export function AdminRefundManager({
  initialData,
}: {
  initialData: {
    refunds: AdminRefundEntryDto[];
    refundablePayments: AdminRefundablePaymentOptionDto[];
  };
}) {
  const { refunds, refundablePayments, submitting, errorMessage, successMessage, recordRefund } =
    useAdminRefundsManager(initialData);

  const [selectedPaymentId, setSelectedPaymentId] = useState(
    refundablePayments[0]?.paymentId ?? "",
  );
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  const activePaymentId =
    refundablePayments.some((p) => p.paymentId === selectedPaymentId)
      ? selectedPaymentId
      : (refundablePayments[0]?.paymentId ?? "");
  const selectedOption =
    refundablePayments.find((p) => p.paymentId === activePaymentId) ?? null;

  async function handleNewRefundSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activePaymentId) return;
    const numericAmount = Number(amount);
    const ok = await recordRefund({
      paymentId: activePaymentId,
      amount: numericAmount,
      reason,
    });
    if (ok) {
      setAmount("");
      setReason("");
    }
  }

  async function handleProcessQueuedRefund(entry: AdminRefundEntryDto) {
    await recordRefund({
      paymentId: entry.paymentId,
      refundId: entry.id,
      amount: entry.amount,
      reason: entry.reason,
    });
  }

  return (
    <div className="portal-stack">
      {errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {errorMessage}
        </div>
      ) : null}

      {successMessage ? (
        <div role="status" className="alert-banner alert-success">
          {successMessage}
        </div>
      ) : null}

      <section
        className="surface-panel form-stack"
        aria-labelledby="record-refund-heading"
        data-reveal=""
      >
        <div>
          <h2 id="record-refund-heading" className="panel-heading">
            Record manual partial or full refund
          </h2>
          <p className="panel-subtitle">
            Select a settled B2C or B2B payment. Total cumulative refunds per payment cannot exceed
            the settled amount.
          </p>
        </div>

        {refundablePayments.length === 0 ? (
          <p className="panel-note">No settled payments with refundable balance are available.</p>
        ) : (
          <form onSubmit={handleNewRefundSubmit} className="form-stack">
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Settled Payment</span>
                <select
                  className="select"
                  required
                  value={activePaymentId}
                  onChange={(e) => setSelectedPaymentId(e.target.value)}
                >
                  {refundablePayments.map((p) => (
                    <option key={p.paymentId} value={p.paymentId}>
                      {p.bookingReference} · {p.paymentInvoiceNumber} ({p.channelOriginLabel} — Max{" "}
                      {formatCurrency(p.remainingRefundableAmount, p.currency, "en")})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">
                  Refund Amount (IDR)
                  {selectedOption
                    ? ` · Max ${formatCurrency(selectedOption.remainingRefundableAmount, selectedOption.currency, "en")}`
                    : ""}
                </span>
                <input
                  type="number"
                  required
                  min={1}
                  max={selectedOption?.remainingRefundableAmount}
                  step={1}
                  placeholder={
                    selectedOption ? String(selectedOption.remainingRefundableAmount) : "Amount"
                  }
                  className="input"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Refund Audit Reason &amp; Bank / Reference Note</span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={500}
                placeholder="e.g. Approved manual cancellation refund — Mandiri wire ref MANDIRI-88122"
                className="input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>

            <div className="btn-row">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Recording…" : "Record Processed Refund"}
              </button>
              {selectedOption ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-outline-brand"
                  onClick={() => setAmount(String(selectedOption.remainingRefundableAmount))}
                >
                  Prefill Full Remaining Balance
                </button>
              ) : null}
            </div>
          </form>
        )}
      </section>

      <section
        className="form-stack"
        aria-labelledby="refund-history-heading"
        data-reveal=""
      >
        <h2 id="refund-history-heading" className="panel-heading">
          Refund ledger ({refunds.length})
        </h2>

        {refunds.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No refund records exist yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Booking &amp; channel</th>
                    <th>Payment invoice</th>
                    <th>Refund / settled amount</th>
                    <th>Status &amp; processor</th>
                    <th>Reason &amp; action</th>
                  </tr>
                </thead>
                <tbody>
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong className="mono-code booking-ref-code">{r.bookingReference}</strong>
                        <div>{r.packageTitle}</div>
                        <span className="badge">
                          {r.channelOriginLabel}
                          {r.agencyName ? ` · ${r.agencyName}` : ""}
                        </span>
                      </td>
                      <td className="mono-code">{r.paymentInvoiceNumber}</td>
                      <td>
                        <strong>{formatCurrency(r.amount, r.currency, "en")}</strong>
                        <div className="muted-copy">
                          of {formatCurrency(r.paymentAmount, r.currency, "en")} settled
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === "processed"
                              ? "badge-ok"
                              : r.status === "pending"
                                ? "badge-warn"
                                : "badge-sold"
                          }`}
                        >
                          {r.status}
                        </span>
                        {r.processedByEmail ? (
                          <div className="muted-copy">By {r.processedByEmail}</div>
                        ) : null}
                        {r.processedAt ? (
                          <div className="muted-copy">{formatCutoffWib(r.processedAt, "en")}</div>
                        ) : null}
                      </td>
                      <td>
                        <div>{r.reason}</div>
                        {r.status === "pending" ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={submitting}
                            onClick={() => handleProcessQueuedRefund(r)}
                          >
                            Mark Queued Refund Processed
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
