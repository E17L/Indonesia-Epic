import Link from "next/link";
import { notFound } from "next/navigation";
import { PartnerTransferReferenceBox } from "@/components/partner/PartnerTransferReferenceBox";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import { isDomainError } from "@/server/domain/errors";
import { getPartnerAgencyBookingDetailForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerBookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let detail;
  try {
    detail = await getPartnerAgencyBookingDetailForCurrentRequest(id);
  } catch (err) {
    if (isDomainError(err, "BOOKING_NOT_FOUND") || isDomainError(err, "VALIDATION_FAILED")) {
      notFound();
    }
    throw err;
  }

  return (
    <div className="portal-stack">
      <div>
        <p className="back-link-row">
          <Link href="/partner" className="section-link">
            ← Back to agency bookings
          </Link>
        </p>
        <h1 className="split-form-heading">{detail.packageTitle}</h1>
      </div>

      <div className="detail-grid">
        <div className="form-stack">
          <section className="surface-panel booking-summary-card" data-reveal="">
            <div className="badge-row">
              <span className="badge badge-brand">B2B Partner Reservation</span>
              <span
                className={`badge ${
                  detail.status === "confirmed" || detail.status === "completed"
                    ? "badge-ok"
                    : detail.status === "pending_payment"
                      ? "badge-warn"
                      : "badge-sold"
                }`}
              >
                {detail.status}
              </span>
            </div>

            <div className="mono-code booking-ref-code">{detail.bookingReference}</div>
            {detail.agencyBookingRef ? (
              <div className="muted-copy">Agency internal ref: {detail.agencyBookingRef}</div>
            ) : null}

            <div className="schedule-card schedule-card-surface">
              <div>
                <strong>Travel dates:</strong> {formatShortDate(detail.departureDate, "en")} –{" "}
                {formatShortDate(detail.returnDate, "en")}
              </div>
              <div className="muted-copy">
                Booked by {detail.bookedByName} ({detail.bookedByEmail})
              </div>
            </div>

            <div className="schedule-card schedule-card-surface">
              <strong>End-traveler lead contact</strong>
              <div>{detail.endTravelerLeadName}</div>
              <div className="muted-copy">
                {detail.endTravelerEmail} · {detail.endTravelerPhone}
              </div>
            </div>
          </section>

          <section className="surface-panel form-stack" data-reveal="">
            <h2 className="panel-heading">
              Participant manifest ({detail.participants.length})
            </h2>
            {detail.participants.map((p, idx) => (
              <div key={p.id} className="schedule-card schedule-card-surface">
                <div className="schedule-top">
                  <strong>
                    #{idx + 1} · {p.fullName}
                  </strong>
                  <span className="badge badge-brand">{p.participantType}</span>
                </div>
                <div className="muted-copy">
                  ID: {p.identityNumber ?? "—"} · Notes: {p.specialRequests ?? "—"}
                </div>
              </div>
            ))}
          </section>
        </div>

        <aside className="surface-panel order-summary-card" data-reveal="">
          <h2 className="panel-heading order-summary-heading">Settlement &amp; net pricing</h2>

          <div className="stat-card stat-card-brand">
            <p className="stat-label">Net B2B payable</p>
            <p className="stat-value">
              {formatCurrency(detail.totalNetAmount, detail.currency, "en")}
            </p>
          </div>

          <div className="summary-lines">
            <div className="summary-line">
              <span className="muted-copy">Applied tier</span>
              <strong>
                {detail.pricingTierSnapshot ?? "Contract"} ({detail.priceSource})
              </strong>
            </div>
            <div className="summary-line">
              <span className="muted-copy">Public retail</span>
              <strong>{formatCurrency(detail.totalPublicAmount, detail.currency, "en")}</strong>
            </div>
            <div className="summary-line">
              <span className="muted-copy">Estimated margin</span>
              <strong className="schedule-status schedule-status-ok">
                +{formatCurrency(detail.estimatedMargin, detail.currency, "en")}
              </strong>
            </div>
          </div>

          {detail.payment ? (
            <div className="schedule-card schedule-card-surface">
              <div>
                <strong>Payment method:</strong> {detail.payment.paymentMethod}
              </div>
              <div className="mono-code booking-ref-code">Ref: {detail.payment.invoiceNumber}</div>
              <div>
                <strong>Payment status:</strong> {detail.payment.status}
              </div>
              {detail.expiresAt && detail.status === "pending_payment" ? (
                <div className="muted-copy">
                  Hold expires (WIB): {formatCutoffWib(detail.expiresAt, "en")}
                </div>
              ) : null}
              {detail.payment.paymentMethod === "bank_transfer_manual" &&
              detail.payment.status === "pending" ? (
                <div className="form-stack">
                  <p className="panel-note">
                    Transfer the exact net amount to{" "}
                    <strong>{detail.bankInstructions.bankName}</strong> (
                    <code className="mono-code">{detail.bankInstructions.accountNumber}</code> ·{" "}
                    {detail.bankInstructions.accountHolder}) quoting{" "}
                    <code className="mono-code">{detail.payment.invoiceNumber}</code>.
                  </p>
                  <PartnerTransferReferenceBox
                    bookingId={detail.id}
                    initialReference={detail.payment.providerReference}
                    canMutate={detail.canMutate}
                  />
                </div>
              ) : null}
              {detail.payment.paymentUrl && detail.status === "pending_payment" ? (
                <a href={detail.payment.paymentUrl} className="btn btn-primary btn-full">
                  Open DOKU payment page
                </a>
              ) : null}
            </div>
          ) : null}

          <div className="booking-docs-actions">
            <strong>Financial documents (PDF)</strong>
            <a
              href={`/api/partner/bookings/${encodeURIComponent(detail.id)}/documents/invoice`}
              className="btn btn-secondary btn-outline-brand btn-sm"
            >
              Download commercial invoice ({detail.invoiceDocumentNumber})
            </a>
            {detail.receiptDocumentNumber ? (
              <a
                href={`/api/partner/bookings/${encodeURIComponent(detail.id)}/documents/receipt`}
                className="btn btn-primary btn-sm"
              >
                Download payment receipt ({detail.receiptDocumentNumber})
              </a>
            ) : (
              <p className="panel-note">
                Official Payment Receipt PDF unlocks automatically once settlement is verified.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
