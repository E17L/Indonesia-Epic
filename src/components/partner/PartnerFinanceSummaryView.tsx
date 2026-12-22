"use client";

import Link from "next/link";
import { useState } from "react";
import { usePartnerFinanceSummary } from "@/hooks/usePartnerFinance";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type { PartnerFinancialSummaryDto } from "@/server/services/partner-hub-service";

export function PartnerFinanceSummaryView({
  initialSummary,
}: {
  initialSummary: PartnerFinancialSummaryDto;
}) {
  const {
    summary,
    submittingBookingId,
    errorMessage,
    successMessage,
    submitTransferReference,
  } = usePartnerFinanceSummary(initialSummary);

  const [wireDrafts, setWireDrafts] = useState<Record<string, string>>({});

  async function handleQuickSubmit(bookingId: string, fallbackRef: string | null) {
    const bankReference = (wireDrafts[bookingId] ?? fallbackRef ?? "").trim();
    if (!bankReference) return;
    await submitTransferReference(bookingId, { bankReference });
  }

  return (
    <div className="portal-stack">
      <div className="stat-grid">
        <div className="stat-card" data-reveal="">
          <p className="stat-label">Open bank-transfer balance</p>
          <p className="stat-value">
            {formatCurrency(summary.kpis.openBankTransferAmount, summary.kpis.currency, "en")}
          </p>
          <p className="muted-copy">
            {summary.kpis.openBankTransferCount} reservation(s) holding seats (24h window)
          </p>
        </div>

        <div className="stat-card stat-card-brand" data-reveal="">
          <p className="stat-label">Total settled net volume</p>
          <p className="stat-value">
            {formatCurrency(summary.kpis.settledNetAmount, summary.kpis.currency, "en")}
          </p>
          <p className="muted-copy">{summary.kpis.settledCount} verified settlement(s)</p>
        </div>

        <div className="stat-card stat-card-mint" data-reveal="">
          <p className="stat-label">Estimated partner margin (settled)</p>
          <p className="stat-value">
            +{formatCurrency(summary.kpis.settledEstimatedMargin, summary.kpis.currency, "en")}
          </p>
          <p className="muted-copy">Tier: {summary.agency.tierName}</p>
        </div>
      </div>

      <section
        className="surface-panel surface-mint form-stack"
        aria-labelledby="bank-instructions-heading"
        data-reveal=""
      >
        <div className="badge-row">
          <span className="badge badge-brand">B2B Settlement Account</span>
          {!summary.deferredModules.b2bCreditEnabled ? (
            <span className="badge">Full-Payment Settlement Mode (DOKU &amp; 24h Wire)</span>
          ) : null}
        </div>
        <h2 id="bank-instructions-heading" className="panel-heading">
          Designated manual bank-transfer account
        </h2>
        <div className="schedule-card schedule-card-surface">
          <div>
            <strong>Bank:</strong> {summary.bankInstructions.bankName}
          </div>
          <div>
            <strong>Account number:</strong>{" "}
            <code className="mono-code booking-ref-code">
              {summary.bankInstructions.accountNumber}
            </code>
          </div>
          <div>
            <strong>Account holder:</strong> {summary.bankInstructions.accountHolder}
          </div>
          <p className="muted-copy">
            Always quote the exact <code className="mono-code">BT-TRV-...</code> settlement
            reference on your wire instruction and submit the bank reference below so Finance can
            verify immediately.
          </p>
        </div>
      </section>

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

      <section className="form-stack" aria-labelledby="open-transfers-heading" data-reveal="">
        <h2 id="open-transfers-heading" className="panel-heading">
          Open bank-transfer reservations ({summary.openBankTransfers.length})
        </h2>

        {summary.openBankTransfers.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">
              You have no unpaid manual bank-transfer reservations right now.
            </p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Settlement Ref &amp; Hold Expiry</th>
                  <th>Net Payable</th>
                  <th>Wire Reference Submission</th>
                  <th>Documents</th>
                </tr>
              </thead>
              <tbody>
                {summary.openBankTransfers.map((item) => (
                  <tr key={item.bookingId}>
                    <td>
                      <Link
                        href={`/partner/bookings/${item.bookingId}`}
                        className="section-link mono-code"
                      >
                        {item.bookingReference}
                      </Link>
                      <div>{item.packageTitle}</div>
                      <div className="muted-copy">
                        Departs {formatShortDate(item.departureDate, "en")}
                      </div>
                    </td>
                    <td>
                      <div className="mono-code">{item.paymentInvoiceNumber}</div>
                      {item.holdExpiresAt ? (
                        <div className="muted-copy">
                          Expires {formatCutoffWib(item.holdExpiresAt, "en")}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <strong>
                        {formatCurrency(item.totalNetAmount, item.currency, "en")}
                      </strong>
                    </td>
                    <td>
                      {summary.agency.canSubmitTransferReference ? (
                        <div className="inline-controls">
                          <input
                            type="text"
                            minLength={3}
                            maxLength={120}
                            placeholder="Bank wire / BI-FAST ref"
                            className="input"
                            value={
                              wireDrafts[item.bookingId] ?? item.submittedBankReference ?? ""
                            }
                            onChange={(e) =>
                              setWireDrafts((prev) => ({
                                ...prev,
                                [item.bookingId]: e.target.value,
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={submittingBookingId === item.bookingId}
                            onClick={() =>
                              handleQuickSubmit(item.bookingId, item.submittedBankReference)
                            }
                          >
                            {submittingBookingId === item.bookingId
                              ? "Saving…"
                              : item.submittedBankReference
                                ? "Update Ref"
                                : "Submit Ref"}
                          </button>
                        </div>
                      ) : (
                        <span className="muted-copy">
                          {item.submittedBankReference ?? "Read-only (agency suspended)"}
                        </span>
                      )}
                    </td>
                    <td>
                      <a
                        href={`/api/partner/bookings/${encodeURIComponent(item.bookingId)}/documents/invoice`}
                        className="btn btn-secondary btn-sm"
                      >
                        Invoice PDF ({item.invoiceDocumentNumber})
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </section>

      <section className="form-stack" aria-labelledby="settled-tx-heading" data-reveal="">
        <h2 id="settled-tx-heading" className="panel-heading">
          Settled transactions &amp; downloadable PDFs ({summary.settledTransactions.length})
        </h2>

        {summary.settledTransactions.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No settled B2B transactions yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Payment Channel &amp; Reference</th>
                  <th>Settled (WIB)</th>
                  <th>Net Paid</th>
                  <th>Invoice &amp; Receipt PDFs</th>
                </tr>
              </thead>
              <tbody>
                {summary.settledTransactions.map((tx) => (
                  <tr key={`${tx.bookingId}-${tx.receiptDocumentNumber}`}>
                    <td>
                      <Link
                        href={`/partner/bookings/${tx.bookingId}`}
                        className="section-link mono-code"
                      >
                        {tx.bookingReference}
                      </Link>
                      <div>{tx.packageTitle}</div>
                      <div className="muted-copy">
                        Departs {formatShortDate(tx.departureDate, "en")}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-ok">{tx.paymentMethod}</span>
                      <div className="mono-code muted-copy">{tx.settlementReference}</div>
                    </td>
                    <td>{formatCutoffWib(tx.paidAt, "en")}</td>
                    <td>
                      <strong>{formatCurrency(tx.totalNetAmount, tx.currency, "en")}</strong>
                      <div className="muted-copy">
                        Margin: +{formatCurrency(tx.estimatedMargin, tx.currency, "en")}
                      </div>
                    </td>
                    <td>
                      <div className="inline-controls">
                        <a
                          href={`/api/partner/bookings/${encodeURIComponent(tx.bookingId)}/documents/invoice`}
                          className="btn btn-secondary btn-sm"
                        >
                          Invoice ({tx.invoiceDocumentNumber})
                        </a>
                        <a
                          href={`/api/partner/bookings/${encodeURIComponent(tx.bookingId)}/documents/receipt`}
                          className="btn btn-primary btn-sm"
                        >
                          Receipt ({tx.receiptDocumentNumber})
                        </a>
                      </div>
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
