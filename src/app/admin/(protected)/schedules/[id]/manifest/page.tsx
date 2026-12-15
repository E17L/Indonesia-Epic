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
    <div className="form-stack">
      <div>
        <Link href="/admin/schedules" className="section-link">
          ← Back to Departure Schedules
        </Link>
      </div>

      <div className="section-header">
        <div>
          <div className="badge-row">
            <span className="badge badge-brand">Combined B2C + B2B Departure Manifest</span>
            <span className="badge">{manifest.schedule.status}</span>
          </div>
          <h1>{manifest.schedule.packageTitle}</h1>
          <p className="muted-copy">
            Travel Dates: {formatShortDate(manifest.schedule.departureDate, "en")} →{" "}
            {formatShortDate(manifest.schedule.returnDate, "en")} · Cutoff (WIB):{" "}
            {formatCutoffWib(manifest.schedule.bookingCutoffAt, "en")}
          </p>
        </div>
        <div className="btn-row">
          <a
            href={`/api/admin/schedules/${encodeURIComponent(manifest.schedule.id)}/manifest?format=csv`}
            className="btn btn-primary"
          >
            Export Manifest (CSV)
          </a>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <p className="stat-label">Confirmed Travelers</p>
          <p className="stat-value">
            {manifest.summary.totalConfirmedPax} / {manifest.schedule.capacity}
          </p>
          <p className="muted-copy">
            {manifest.summary.adultPax} Adult(s) · {manifest.summary.childPax} Child(ren)
          </p>
        </div>

        <div className="stat-card">
          <p className="stat-label">Direct B2C Travelers</p>
          <p className="stat-value">{manifest.summary.b2cPax}</p>
          <p className="muted-copy">Guest &amp; registered storefront travelers</p>
        </div>

        <div className="stat-card">
          <p className="stat-label">B2B Partner Travelers</p>
          <p className="stat-value">{manifest.summary.b2bPax}</p>
          <p className="muted-copy">Partner travel agency allocations</p>
        </div>
      </div>

      <section className="surface-panel form-stack" aria-labelledby="manifest-table-heading">
        <h2 id="manifest-table-heading" className="panel-heading">
          Confirmed &amp; Completed Participants ({manifest.participants.length})
        </h2>

        {manifest.participants.length === 0 ? (
          <p className="panel-note">
            No confirmed or completed reservations exist for this departure yet.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Participant</th>
                  <th>KTP / Passport &amp; Notes</th>
                  <th>Booking Ref</th>
                  <th>Channel Origin &amp; Partner Agency</th>
                  <th>Lead Contact</th>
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
                      <div className="mono-code">{p.bookingReference}</div>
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
                            <div className="muted-copy">Agency Ref: {p.agencyBookingRef}</div>
                          ) : null}
                        </div>
                      ) : (
                        <div className="muted-copy">Direct Storefront</div>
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
        )}
      </section>
    </div>
  );
}
