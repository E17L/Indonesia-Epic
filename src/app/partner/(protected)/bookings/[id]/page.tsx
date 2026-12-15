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
    <div className="form-stack">
      <div>
        <Link href="/partner" className="section-link">
          ← Back to Agency Bookings
        </Link>
      </div>

      <div className="detail-grid">
        <div className="form-stack">
          <section className="surface-panel form-stack">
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

            <h1 className="panel-heading">{detail.packageTitle}</h1>
            <div className="mono-code">{detail.bookingReference}</div>
            {detail.agencyBookingRef ? (
              <div className="muted-copy">Agency Internal Ref: {detail.agencyBookingRef}</div>
            ) : null}

            <div className="schedule-card">
              <div>
                <strong>Travel Dates:</strong> {formatShortDate(detail.departureDate, "en")} →{" "}
                {formatShortDate(detail.returnDate, "en")}
              </div>
              <div className="muted-copy">
                Booked by {detail.bookedByName} ({detail.bookedByEmail})
              </div>
            </div>

            <div className="schedule-card">
              <strong>End-Traveler Lead Contact</strong>
              <div>{detail.endTravelerLeadName}</div>
              <div className="muted-copy">
                {detail.endTravelerEmail} · {detail.endTravelerPhone}
              </div>
            </div>
          </section>

          <section className="surface-panel form-stack">
            <h2 className="panel-heading-sm">
              Participant Manifest ({detail.participants.length})
            </h2>
            {detail.participants.map((p, idx) => (
              <div key={p.id} className="schedule-card">
                <div className="schedule-top">
                  <strong>
                    #{idx + 1} · {p.fullName}
                  </strong>
                  <span className="badge">{p.participantType}</span>
                </div>
                <div className="muted-copy">
                  ID: {p.identityNumber ?? "—"} · Notes: {p.specialRequests ?? "—"}
                </div>
              </div>
            ))}
          </section>
        </div>

        <aside className="surface-panel form-stack">
          <h2 className="panel-heading">Settlement &amp; Net Pricing</h2>
          <div className="schedule-card">
            <div>
              Applied Tier: <strong>{detail.pricingTierSnapshot ?? "Contract"}</strong> (
              {detail.priceSource})
            </div>
            <div>
              Public Retail:{" "}
              {formatCurrency(detail.totalPublicAmount, detail.currency, "en")}
            </div>
            <div className="muted-copy">
              Estimated Margin: +{formatCurrency(detail.estimatedMargin, detail.currency, "en")}
            </div>
          </div>

          <div className="stat-card">
            <p className="stat-label">Net B2B Payable</p>
            <p className="stat-value">
              {formatCurrency(detail.totalNetAmount, detail.currency, "en")}
            </p>
          </div>

          {detail.payment ? (
            <div className="schedule-card">
              <div>
                <strong>Payment Method:</strong> {detail.payment.paymentMethod}
              </div>
              <div className="mono-code">Ref: {detail.payment.invoiceNumber}</div>
              <div>
                <strong>Payment Status:</strong> {detail.payment.status}
              </div>
              {detail.expiresAt && detail.status === "pending_payment" ? (
                <div className="muted-copy">
                  Hold Expires (WIB): {formatCutoffWib(detail.expiresAt, "en")}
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
                <a href={detail.payment.paymentUrl} className="btn btn-primary">
                  Open DOKU Payment Page
                </a>
              ) : null}
            </div>
          ) : null}

          <div className="schedule-card form-stack">
            <strong>Financial Documents (PDF)</strong>
            <a
              href={`/api/partner/bookings/${encodeURIComponent(detail.id)}/documents/invoice`}
              className="btn btn-secondary btn-sm"
            >
              Download Commercial Invoice ({detail.invoiceDocumentNumber})
            </a>
            {detail.receiptDocumentNumber ? (
              <a
                href={`/api/partner/bookings/${encodeURIComponent(detail.id)}/documents/receipt`}
                className="btn btn-primary btn-sm"
              >
                Download Payment Receipt ({detail.receiptDocumentNumber})
              </a>
            ) : (
              <p className="muted-copy">
                Official Payment Receipt PDF unlocks automatically once settlement is verified.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
