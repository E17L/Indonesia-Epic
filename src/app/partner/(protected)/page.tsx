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
    <div className="form-stack">
      <div className="section-header">
        <div>
          <h1>{data.agency.companyName} — Agency Bookings</h1>
          <p className="muted-copy">
            Tier: <strong>{data.agency.tierName}</strong> ({data.agency.defaultDiscountPercent}%
            default discount) · Agency-wide reservation history.
          </p>
        </div>
        {data.agency.status === "approved" ? (
          <Link href="/partner/catalog" className="btn btn-primary">
            New B2B Booking
          </Link>
        ) : null}
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">Agency Reservations</p>
          <p className="stat-value">{data.bookings.length}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Confirmed Net Volume</p>
          <p className="stat-value">{formatCurrency(totalNet, "IDR", "en")}</p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Commercial Tier</p>
          <p className="stat-value">{data.agency.tierName}</p>
        </div>
      </div>

      <section className="surface-panel" aria-labelledby="partner-history-heading">
        <h2 id="partner-history-heading" className="panel-heading">
          Agency-Wide Booking History ({data.bookings.length})
        </h2>

        {data.bookings.length === 0 ? (
          <p className="panel-note">No reservations have been created by your agency yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Tour &amp; Dates</th>
                  <th>End Traveler</th>
                  <th>Booked By</th>
                  <th>Net Total / Margin</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {data.bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className="mono-code">{b.bookingReference}</div>
                      {b.agencyBookingRef ? (
                        <div className="muted-copy">Ref: {b.agencyBookingRef}</div>
                      ) : null}
                    </td>
                    <td>
                      <strong>{b.packageTitle}</strong>
                      <div className="muted-copy">
                        {formatShortDate(b.departureDate, "en")} →{" "}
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
                      <div className="muted-copy">
                        Margin: +{formatCurrency(b.estimatedMargin, b.currency, "en")}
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
                        className="btn btn-secondary btn-sm"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
