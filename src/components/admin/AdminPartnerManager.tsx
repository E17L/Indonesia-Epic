"use client";

import { useState } from "react";
import { useAdminPartners } from "@/hooks/useAdminPartners";
import { formatCutoffWib } from "@/lib/formatters";
import type {
  AdminPartnerAgencyDto,
  AdminPartnerTierOptionDto,
} from "@/server/services/admin-partner-service";

function agencyStatusBadge(status: string): string {
  if (status === "approved") return "badge badge-ok";
  if (status === "pending_approval") return "badge badge-warn";
  return "badge badge-sold";
}

export function AdminPartnerManager({
  initialAgencies,
  tierOptions,
}: {
  initialAgencies: AdminPartnerAgencyDto[];
  tierOptions: AdminPartnerTierOptionDto[];
}) {
  const { agencies, pending, errorMessage, successMessage, reviewAgency } =
    useAdminPartners(initialAgencies);

  const [tierDrafts, setTierDrafts] = useState<Record<string, string>>({});
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});

  async function handleAction(
    agency: AdminPartnerAgencyDto,
    nextStatus: "approved" | "rejected" | "suspended",
  ) {
    const selectedTierId = tierDrafts[agency.id] ?? agency.tierId;
    const rawReason = reasonDrafts[agency.id]?.trim();
    const reason = rawReason || `Admin set status to ${nextStatus}`;

    await reviewAgency(agency.id, {
      status: nextStatus,
      tierId: selectedTierId,
      reason,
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
        className="form-stack"
        aria-labelledby="partners-queue-heading"
        data-reveal=""
      >
        <h2 id="partners-queue-heading" className="panel-heading">
          Registered partner agencies ({agencies.length})
        </h2>

        {agencies.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No B2B partner agencies have applied yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Agency</th>
                    <th>Business credentials</th>
                    <th>Contact</th>
                    <th>Commercial tier</th>
                    <th>Status</th>
                    <th>Review note &amp; actions</th>
                  </tr>
                </thead>
                <tbody>
                  {agencies.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.companyName}</strong>
                        <div className="mono-code booking-ref-code">{a.agencyCode}</div>
                        <div className="muted-copy">
                          Applied {formatCutoffWib(a.createdAt, "en")}
                        </div>
                      </td>
                      <td>
                        <div>{a.legalBusinessName ?? "—"}</div>
                        <div className="muted-copy">
                          NIB: {a.businessLicenseNumber ?? "—"} · NPWP: {a.taxIdNpwp ?? "—"}
                        </div>
                      </td>
                      <td>
                        <div>{a.contactEmail}</div>
                        <div className="muted-copy">{a.contactPhone}</div>
                      </td>
                      <td>
                        <select
                          aria-label={`Tier for ${a.companyName}`}
                          className="select"
                          value={tierDrafts[a.id] ?? a.tierId}
                          onChange={(e) =>
                            setTierDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                          }
                        >
                          {tierOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.defaultDiscountPercent}%)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span className={agencyStatusBadge(a.status)}>{a.status}</span>
                      </td>
                      <td>
                        <div className="form-stack">
                          <input
                            type="text"
                            maxLength={500}
                            placeholder="Review reason / audit note"
                            className="input"
                            value={reasonDrafts[a.id] ?? ""}
                            onChange={(e) =>
                              setReasonDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                            }
                          />
                          <div className="inline-controls">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={pending}
                              onClick={() => handleAction(a, "approved")}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-outline-brand btn-sm"
                              disabled={pending}
                              onClick={() => handleAction(a, "suspended")}
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-outline-brand btn-sm"
                              disabled={pending}
                              onClick={() => handleAction(a, "rejected")}
                            >
                              Reject
                            </button>
                          </div>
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
