import Link from "next/link";
import { formatCurrency, formatShortDate } from "@/lib/formatters";
import { listPartnerAgencyBookingsForCurrentRequest } from "@/server/services/partner-hub-service";

export const dynamic = "force-dynamic";

export default async function PartnerDashboardPage() {
  const data = await listPartnerAgencyBookingsForCurrentRequest();

  const totalNet = data.bookings
    .filter((b) => b.status === "confirmed" || b.status === "completed")
    .reduce((sum, b) => sum + b.totalNetAmount, 0);

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <div className="portal-kicker-row">
            <span className="hero-accent-rule" aria-hidden="true" />
            <span className="annotation-caption">Agency workspace</span>
          </div>
          <h1 className="split-form-heading">{data.agency.companyName}</h1>
          <p className="muted-copy">
            Tier: <strong>{data.agency.tierName}</strong> ({data.agency.defaultDiscountPercent}%
            default discount) · Agency-wide reservation history.
          </p>
        </div>
        {data.agency.status === "approved" ? (
          <Link href="/partner/catalog" className="btn btn-primary">
            New B2B booking{" "}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        ) : null}
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-card-brand" data-reveal="">
          <p className="stat-label">Confirmed net volume</p>
          <p className="stat-value">{formatCurrency(totalNet, "IDR", "en")}</p>
        </div>
        <div className="stat-card" data-reveal="">
          <p className="stat-label">Agency reservations</p>
          <p className="stat-value">{data.bookings.length}</p>
        </div>
        <div className="stat-card stat-card-mint" data-reveal="">
          <p className="stat-label">Commercial tier</p>
          <p className="stat-value">{data.agency.tierName}</p>
        </div>
      </div>

      <section className="form-stack" aria-labelledby="partner-history-heading" data-reveal="">
        <h2 id="partner-history-heading" className="panel-heading">
          Agency-wide booking history ({data.bookings.length})
        </h2>

        {data.bookings.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No reservations have been created by your agency yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Tour &amp; dates</th>
                    <th>End traveler</th>
                    <th>Booked by</th>
                    <th>Net total / margin</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <div className="mono-code booking-ref-code">{b.bookingReference}</div>
                        {b.agencyBookingRef ? (
                          <div className="muted-copy">Ref: {b.agencyBookingRef}</div>
                        ) : null}
                      </td>
                      <td>
                        <strong>{b.packageTitle}</strong>
                        <div className="muted-copy">
                          {formatShortDate(b.departureDate, "en")} –{" "}
                          {formatShortDate(b.returnDate, "en")}
                        </div>
                      </td>
                      <td>
                        {b.endTravelerLeadName} ({b.adultCount}A / {b.childCount}C)
                      </td>
                      <td>
                        <div>{b.bookedByName}</div>
                        <div className="muted-copy">{b.bookedByEmail}</div>
                      </td>
                      <td>
                        <div>
                          <strong>{formatCurrency(b.totalNetAmount, b.currency, "en")}</strong>
                        </div>
                        <div className="schedule-status schedule-status-ok">
                          +{formatCurrency(b.estimatedMargin, b.currency, "en")} margin
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            b.status === "confirmed" || b.status === "completed"
                              ? "badge-ok"
                              : b.status === "pending_payment"
                                ? "badge-warn"
                                : "badge-sold"
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td>
                        <Link
                          href={`/partner/bookings/${b.id}`}
                          className="section-link"
                        >
                          Open{" "}
                          <span className="link-arrow" aria-hidden="true">
                            →
                          </span>
                        </Link>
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
