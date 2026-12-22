"use client";

import { useState, type FormEvent } from "react";
import { useAdminAuditLogsViewer } from "@/hooks/useAdminOperations";
import { formatCutoffWib } from "@/lib/formatters";
import type { AdminDetailedAuditLogDto } from "@/server/services/admin-operations-service";

export function AdminAuditLogViewer({
  initialLogs,
}: {
  initialLogs: AdminDetailedAuditLogDto[];
}) {
  const { logs, loading, errorMessage, filterLogs } = useAdminAuditLogsViewer(initialLogs);

  const [entityType, setEntityType] = useState("all");
  const [actionSearch, setActionSearch] = useState("");

  async function handleFilter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await filterLogs({
      entityType: entityType === "all" ? undefined : entityType,
      actionSearch: actionSearch.trim() || undefined,
      limit: 100,
    });
  }

  return (
    <div className="portal-stack">
      <section
        className="surface-panel form-stack"
        aria-labelledby="audit-filter-heading"
        data-reveal=""
      >
        <h2 id="audit-filter-heading" className="panel-heading-sm">
          Filter immutable audit trail
        </h2>
        <form onSubmit={handleFilter} className="audit-filter-bar">
          <select
            aria-label="Entity Type"
            className="select"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
          >
            <option value="all">All Entities</option>
            <option value="booking">booking</option>
            <option value="payment">payment</option>
            <option value="refund">refund</option>
            <option value="tour_schedule">tour_schedule</option>
            <option value="partner_agency">partner_agency</option>
            <option value="partner_tier">partner_tier</option>
            <option value="user">user</option>
          </select>

          <input
            type="text"
            maxLength={100}
            placeholder="Filter action (e.g. refund.recorded, booking.cancel)"
            className="input"
            value={actionSearch}
            onChange={(e) => setActionSearch(e.target.value)}
          />

          <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
            {loading ? "Filtering…" : "Filter Logs"}
          </button>
        </form>
      </section>

      {errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {errorMessage}
        </div>
      ) : null}

      <section
        className="form-stack"
        aria-labelledby="audit-table-heading"
        data-reveal=""
      >
        <h2 id="audit-table-heading" className="panel-heading">
          Audit entries ({logs.length})
        </h2>

        {logs.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No audit entries match this filter.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Timestamp (WIB)</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Actor</th>
                    <th>Reason &amp; state snapshots</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td>{formatCutoffWib(entry.createdAt, "en")}</td>
                      <td className="mono-code booking-ref-code">{entry.action}</td>
                      <td>
                        <div className="mono-code">{entry.entityType}</div>
                        {entry.entityId ? (
                          <div className="mono-code muted-copy">{entry.entityId.slice(0, 8)}…</div>
                        ) : null}
                      </td>
                      <td>
                        <div>{entry.actorEmail ?? "system"}</div>
                        {entry.actorRole ? (
                          <div className="muted-copy">{entry.actorRole}</div>
                        ) : null}
                      </td>
                      <td>
                        <div>{entry.reason ?? "—"}</div>
                        {entry.afterData ? (
                          <div className="mono-code muted-copy">
                            {JSON.stringify(entry.afterData)}
                          </div>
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
