"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAdminUnifiedBookings } from "@/hooks/useAdminOperations";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import {
  ADMIN_BOOKING_STATUS_OPTIONS,
  type AdminBookingFiltersInput,
  type AdminBookingStatus,
} from "@/server/domain/admin-operations-schemas";
import type {
  AdminUnifiedBookingDto,
  AdminUnifiedBookingsWorkspaceDto,
} from "@/server/services/admin-operations-service";

function bookingStatusBadge(status: AdminBookingStatus): string {
  if (status === "confirmed" || status === "completed") return "badge badge-ok";
  if (status === "pending_payment" || status === "partially_paid") return "badge badge-warn";
  return "badge badge-sold";
}

export function AdminUnifiedBookingManager({
  initialData,
}: {
  initialData: AdminUnifiedBookingsWorkspaceDto;
}) {
  const {
    bookings,
    agencies,
    loading,
    cancellingId,
    errorMessage,
    successMessage,
    applyFilters,
    cancelReservation,
  } = useAdminUnifiedBookings(initialData);

  const [channel, setChannel] = useState<NonNullable<AdminBookingFiltersInput["channel"]>>("all");
  const [status, setStatus] = useState<NonNullable<AdminBookingFiltersInput["status"]>>("all");
  const [agencyId, setAgencyId] = useState("");
  const [departureFrom, setDepartureFrom] = useState("");
  const [departureTo, setDepartureTo] = useState("");
  const [search, setSearch] = useState("");
  const [cancelReasonDrafts, setCancelReasonDrafts] = useState<Record<string, string>>({});

  async function handleFilterSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await applyFilters({
      channel,
      status,
      agencyId: agencyId || undefined,
      departureFrom: departureFrom || undefined,
      departureTo: departureTo || undefined,
      search: search.trim() || undefined,
    });
  }

  async function handleResetFilters() {
    setChannel("all");
    setStatus("all");
    setAgencyId("");
    setDepartureFrom("");
    setDepartureTo("");
    setSearch("");
    await applyFilters({ channel: "all", status: "all" });
  }

  async function handleCancel(item: AdminUnifiedBookingDto) {
    const reason =
      cancelReasonDrafts[item.id]?.trim() || "Manual cancellation by Operations Admin";
    await cancelReservation(item.id, item.bookingReference, reason);
  }

  return (
    <div className="portal-stack">
      <section
        className="surface-panel form-stack"
        aria-labelledby="booking-filters-heading"
        data-reveal=""
      >
        <h2 id="booking-filters-heading" className="panel-heading-sm">
          Filter reservations across channels
        </h2>
        <form onSubmit={handleFilterSubmit} className="form-stack">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Channel</span>
              <select
                className="select"
                value={channel}
                onChange={(e) =>
                  setChannel(e.target.value as NonNullable<AdminBookingFiltersInput["channel"]>)
                }
              >
                <option value="all">All Channels (B2C + B2B)</option>
                <option value="b2c">All B2C (Guest + Registered)</option>
                <option value="b2c_guest">B2C Guest Only</option>
                <option value="b2c_registered">B2C Registered Only</option>
                <option value="b2b_partner">B2B Partner Agency Only</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Status</span>
              <select
                className="select"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as NonNullable<AdminBookingFiltersInput["status"]>)
                }
              >
                <option value="all">All Statuses</option>
                {ADMIN_BOOKING_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Partner Agency (B2B)</span>
              <select
                className="select"
                value={agencyId}
                onChange={(e) => setAgencyId(e.target.value)}
              >
                <option value="">All Agencies</option>
                {agencies.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.companyName} ({a.agencyCode})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Departure From</span>
              <input
                type="date"
                className="input"
                value={departureFrom}
                onChange={(e) => setDepartureFrom(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Departure To</span>
              <input
                type="date"
                className="input"
                value={departureTo}
                onChange={(e) => setDepartureTo(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Search Reference / Contact / Package</span>
              <input
                type="text"
                maxLength={120}
                placeholder="TRV-..., traveler name, email"
                className="input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>

          <div className="btn-row">
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? "Filtering…" : "Apply Filters"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-outline-brand btn-sm"
              disabled={loading}
              onClick={handleResetFilters}
            >
              Reset
            </button>
          </div>
        </form>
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

      <section
        className="form-stack"
        aria-labelledby="unified-bookings-heading"
        data-reveal=""
      >
        <h2 id="unified-bookings-heading" className="panel-heading">
          Reservations ({bookings.length})
        </h2>

        {bookings.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No reservations match the selected filters.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Reference &amp; created</th>
                    <th>Channel &amp; agency</th>
                    <th>Package &amp; departure</th>
                    <th>Lead contact &amp; pax</th>
                    <th>Amount &amp; status</th>
                    <th>Operations actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong className="mono-code booking-ref-code">{b.bookingReference}</strong>
                        <div className="muted-copy">{formatCutoffWib(b.createdAt, "en")}</div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            b.bookingChannel === "b2b_partner" ? "badge-brand" : "badge-ok"
                          }`}
                        >
                          {b.channelOriginLabel}
                        </span>
                        {b.agencyName ? (
                          <div>
                            <strong>{b.agencyName}</strong>
                            <div className="mono-code muted-copy">
                              {b.agencyCode} · {b.pricingTierSnapshot ?? "Contract"}
                            </div>
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div>
                          <strong>{b.packageTitle}</strong>
                        </div>
                        <div className="muted-copy">
                          {formatShortDate(b.departureDate, "en")} →{" "}
                          {formatShortDate(b.returnDate, "en")}
                        </div>
                        <Link
                          href={`/admin/schedules/${b.scheduleId}/manifest`}
                          className="section-link"
                        >
                          Departure manifest{" "}
                          <span className="link-arrow" aria-hidden="true">
                            →
                          </span>
                        </Link>
                      </td>
                      <td>
                        <div>{b.contactName}</div>
                        <div className="muted-copy">{b.contactEmail}</div>
                        <div className="muted-copy">
                          {b.adultCount} Adult(s), {b.childCount} Child(ren)
                        </div>
                      </td>
                      <td>
                        <strong>{formatCurrency(b.totalAmount, b.currency, "en")}</strong>
                        <div>
                          <span className={bookingStatusBadge(b.status)}>{b.status}</span>
                        </div>
                        {b.refundedAmount > 0 ? (
                          <div className="muted-copy">
                            Refunded: {formatCurrency(b.refundedAmount, b.currency, "en")}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div className="form-stack">
                          {b.canCancel ? (
                            <>
                              <input
                                type="text"
                                maxLength={500}
                                placeholder="Cancellation audit reason"
                                className="input"
                                value={cancelReasonDrafts[b.id] ?? ""}
                                onChange={(e) =>
                                  setCancelReasonDrafts((prev) => ({
                                    ...prev,
                                    [b.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                type="button"
                                className="btn btn-secondary btn-outline-brand btn-sm"
                                disabled={cancellingId === b.id}
                                onClick={() => handleCancel(b)}
                              >
                                {cancellingId === b.id
                                  ? "Cancelling…"
                                  : "Cancel & Release Seats"}
                              </button>
                            </>
                          ) : null}

                          <div className="inline-controls">
                            <a
                              href={`/api/admin/bookings/${encodeURIComponent(b.id)}/documents/invoice`}
                              className="btn btn-secondary btn-outline-brand btn-sm"
                            >
                              Invoice PDF
                            </a>
                            {b.settledPaymentId ? (
                              <a
                                href={`/api/admin/bookings/${encodeURIComponent(b.id)}/documents/receipt`}
                                className="btn btn-secondary btn-outline-brand btn-sm"
                              >
                                Receipt PDF
                              </a>
                            ) : null}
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
