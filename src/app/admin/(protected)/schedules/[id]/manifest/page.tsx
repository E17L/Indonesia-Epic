import Link from "next/link";
import { notFound } from "next/navigation";
import { formatCutoffWib, formatShortDate } from "@/lib/formatters";
import { isDomainError } from "@/server/domain/errors";
import { getAdminScheduleManifestForCurrentRequest } from "@/server/services/admin-operations-service";

export const dynamic = "force-dynamic";

export default async function AdminScheduleManifestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let manifest;
  try {
    manifest = await getAdminScheduleManifestForCurrentRequest(id);
  } catch (err) {
    if (isDomainError(err, "SCHEDULE_NOT_FOUND") || isDomainError(err, "VALIDATION_FAILED")) {
      notFound();
    }
    throw err;
  }

  return (
    <div className="portal-stack">
      <div className="portal-page-header-row" data-reveal="">
        <div>
          <p className="back-link-row">
            <Link href="/admin/schedules" className="section-link">
              ← Back to departure schedules
            </Link>
          </p>
          <div className="badge-row">
            <span className="badge badge-brand">Combined B2C + B2B Departure Manifest</span>
            <span className="badge">{manifest.schedule.status}</span>
          </div>
          <h1 className="split-form-heading">{manifest.schedule.packageTitle}</h1>
          <p className="muted-copy">
            Travel dates: {formatShortDate(manifest.schedule.departureDate, "en")} –{" "}
            {formatShortDate(manifest.schedule.returnDate, "en")} · Cutoff (WIB):{" "}
            {formatCutoffWib(manifest.schedule.bookingCutoffAt, "en")}
          </p>
        </div>
        <div className="btn-row">
          <a
            href={`/api/admin/schedules/${encodeURIComponent(manifest.schedule.id)}/manifest?format=csv`}
            className="btn btn-primary"
          >
            Export manifest (CSV)
          </a>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card stat-card-brand" data-reveal="">
          <p className="stat-label">Confirmed travelers</p>
          <p className="stat-value">
            {manifest.summary.totalConfirmedPax} / {manifest.schedule.capacity}
          </p>
          <p className="stat-subcopy">
            {manifest.summary.adultPax} Adult(s) · {manifest.summary.childPax} Child(ren)
          </p>
        </div>

        <div className="stat-card stat-card-mint" data-reveal="">
          <p className="stat-label">Direct B2C travelers</p>
          <p className="stat-value">{manifest.summary.b2cPax}</p>
          <p className="muted-copy">Guest &amp; registered storefront travelers</p>
        </div>

        <div className="stat-card" data-reveal="">
          <p className="stat-label">B2B partner travelers</p>
          <p className="stat-value">{manifest.summary.b2bPax}</p>
          <p className="muted-copy">Partner travel agency allocations</p>
        </div>
      </div>

      <section className="form-stack" aria-labelledby="manifest-table-heading" data-reveal="">
        <h2 id="manifest-table-heading" className="panel-heading">
          Confirmed &amp; completed participants ({manifest.participants.length})
        </h2>

        {manifest.participants.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">
              No confirmed or completed reservations exist for this departure yet.
            </p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Participant</th>
                    <th>KTP / Passport &amp; notes</th>
                    <th>Booking ref</th>
                    <th>Channel origin &amp; partner agency</th>
                    <th>Lead contact</th>
                  </tr>
                </thead>
                <tbody>
                  {manifest.participants.map((p, idx) => (
                    <tr key={p.participantId}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>{p.fullName}</strong>
                        <div>
                          <span className="badge">{p.participantType}</span>
                        </div>
                      </td>
                      <td>
                        <div className="mono-code">{p.identityNumber ?? "—"}</div>
                        <div className="muted-copy">{p.specialRequests ?? "—"}</div>
                      </td>
                      <td>
                        <div className="mono-code booking-ref-code">{p.bookingReference}</div>
                        <span className="badge badge-ok">{p.bookingStatus}</span>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            p.bookingChannel === "b2b_partner" ? "badge-brand" : "badge-ok"
                          }`}
                        >
                          {p.channelOriginLabel}
                        </span>
                        {p.partnerAgencyName ? (
                          <div>
                            <strong>{p.partnerAgencyName}</strong>{" "}
                            <span className="mono-code muted-copy">({p.partnerAgencyCode})</span>
                            {p.agencyBookingRef ? (
                              <div className="muted-copy">Agency ref: {p.agencyBookingRef}</div>
                            ) : null}
                          </div>
                        ) : (
                          <div className="muted-copy">Direct storefront</div>
                        )}
                      </td>
                      <td>
                        <div>{p.leadContactName}</div>
                        <div className="muted-copy">{p.leadContactPhone}</div>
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
