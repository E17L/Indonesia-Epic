"use client";

import { useState } from "react";
import { useAdminManualPayments } from "@/hooks/useAdminPayments";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type {
  AdminManualPaymentDto,
  AdminManualPaymentQueueDto,
} from "@/server/services/admin-payment-service";

function paymentBadgeClass(status: string): string {
  if (status === "paid") return "badge badge-ok";
  if (status === "pending") return "badge badge-warn";
  return "badge badge-sold";
}

export function AdminPaymentSettlementManager({
  initialData,
}: {
  initialData: AdminManualPaymentQueueDto;
}) {
  const {
    summary,
    payments,
    filter,
    setFilter,
    verifyingId,
    errorMessage,
    successMessage,
    verifyPayment,
  } = useAdminManualPayments(initialData);

  const [refDrafts, setRefDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  async function handleVerify(item: AdminManualPaymentDto) {
    const bankReference =
      (refDrafts[item.paymentId] ?? item.submittedBankReference ?? "").trim() || null;
    const note = (noteDrafts[item.paymentId] ?? "").trim() || null;
    await verifyPayment(item.paymentId, { bankReference, note });
  }

  return (
    <div className="portal-stack">
      <div className="stat-grid">
        <div className="stat-card" data-reveal="">
          <p className="stat-label">Pending bank transfers</p>
          <p className="stat-value">{summary.pendingCount}</p>
          <p className="muted-copy">
            {formatCurrency(summary.pendingAmount, summary.currency, "en")} awaiting settlement
          </p>
        </div>
        <div className="stat-card stat-card-brand" data-reveal="">
          <p className="stat-label">Verified bank transfers</p>
          <p className="stat-value">{summary.verifiedCount}</p>
          <p className="stat-subcopy">
            {formatCurrency(summary.verifiedAmount, summary.currency, "en")} settled
          </p>
        </div>
      </div>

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
        className="form-stack"
        aria-labelledby="admin-payments-heading"
        data-reveal=""
      >
        <div className="section-header">
          <h2 id="admin-payments-heading" className="panel-heading">
            B2B manual bank-transfer queue ({payments.length})
          </h2>
          <div className="inline-controls">
            <button
              type="button"
              className={`btn btn-sm ${
                filter === "all" ? "btn-primary" : "btn-secondary btn-outline-brand"
              }`}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={`btn btn-sm ${
                filter === "pending" ? "btn-primary" : "btn-secondary btn-outline-brand"
              }`}
              onClick={() => setFilter("pending")}
            >
              Pending Verification
            </button>
            <button
              type="button"
              className={`btn btn-sm ${
                filter === "paid" ? "btn-primary" : "btn-secondary btn-outline-brand"
              }`}
              onClick={() => setFilter("paid")}
            >
              Verified / Paid
            </button>
          </div>
        </div>

        {payments.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No manual bank-transfer payments match this filter.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Booking &amp; package</th>
                    <th>Partner agency</th>
                    <th>Amount &amp; settlement ref</th>
                    <th>Status</th>
                    <th>Finance verification &amp; PDFs</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((item) => {
                    const isPaid = item.paymentStatus === "paid";
                    const isVerifying = verifyingId === item.paymentId;

                    return (
                      <tr key={item.paymentId}>
                        <td>
                          <strong className="mono-code booking-ref-code">
                            {item.bookingReference}
                          </strong>
                          <div>{item.packageTitle}</div>
                          <div className="muted-copy">
                            Departs {formatShortDate(item.departureDate, "en")} · {item.adultCount}A
                            / {item.childCount}C
                          </div>
                          {item.holdExpiresAt && item.bookingStatus === "pending_payment" ? (
                            <div className="muted-copy">
                              Hold expires: {formatCutoffWib(item.holdExpiresAt, "en")}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <strong>{item.agencyName}</strong>
                          <div className="mono-code muted-copy">
                            {item.agencyCode} · {item.tierName}
                          </div>
                          <div className="muted-copy">{item.agencyContactEmail}</div>
                        </td>
                        <td>
                          <strong>{formatCurrency(item.amount, item.currency, "en")}</strong>
                          <div className="mono-code muted-copy">
                            Invoice ref: {item.paymentInvoiceNumber}
                          </div>
                          {item.submittedBankReference ? (
                            <div className="mono-code booking-ref-code">
                              Wire ref: {item.submittedBankReference}
                            </div>
                          ) : (
                            <span className="badge badge-warn">Awaiting partner wire ref</span>
                          )}
                        </td>
                        <td>
                          <div className="form-stack">
                            <span className={paymentBadgeClass(item.paymentStatus)}>
                              Payment: {item.paymentStatus}
                            </span>
                            <span className="badge">Booking: {item.bookingStatus}</span>
                            {item.paidAt ? (
                              <div className="muted-copy">
                                Paid {formatCutoffWib(item.paidAt, "en")}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <div className="form-stack">
                            {!isPaid && item.bookingStatus !== "cancelled" ? (
                              <>
                                <input
                                  type="text"
                                  maxLength={120}
                                  placeholder="Bank statement / wire reference"
                                  className="input"
                                  value={
                                    refDrafts[item.paymentId] ?? item.submittedBankReference ?? ""
                                  }
                                  onChange={(e) =>
                                    setRefDrafts((prev) => ({
                                      ...prev,
                                      [item.paymentId]: e.target.value,
                                    }))
                                  }
                                />
                                <input
                                  type="text"
                                  maxLength={500}
                                  placeholder="Verification audit note (optional)"
                                  className="input"
                                  value={noteDrafts[item.paymentId] ?? ""}
                                  onChange={(e) =>
                                    setNoteDrafts((prev) => ({
                                      ...prev,
                                      [item.paymentId]: e.target.value,
                                    }))
                                  }
                                />
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={isVerifying}
                                  onClick={() => handleVerify(item)}
                                >
                                  {isVerifying ? "Verifying…" : "Verify Manual Settlement"}
                                </button>
                              </>
                            ) : null}

                            <div className="inline-controls">
                              <a
                                href={`/api/admin/bookings/${encodeURIComponent(item.bookingId)}/documents/invoice`}
                                className="btn btn-secondary btn-outline-brand btn-sm"
                              >
                                Invoice PDF ({item.invoiceDocumentNumber})
                              </a>
                              {isPaid && item.receiptDocumentNumber ? (
                                <a
                                  href={`/api/admin/bookings/${encodeURIComponent(item.bookingId)}/documents/receipt`}
                                  className="btn btn-secondary btn-outline-brand btn-sm"
                                >
                                  Receipt PDF ({item.receiptDocumentNumber})
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
