"use client";

import { type FormEvent } from "react";
import { usePartnerBooking } from "@/hooks/usePartnerBooking";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type { PartnerScheduleCatalogDto } from "@/server/services/partner-hub-service";

export function PartnerCatalogAndBookingView({
  schedules,
  canBook,
}: {
  schedules: PartnerScheduleCatalogDto[];
  canBook: boolean;
}) {
  const booking = usePartnerBooking(schedules);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await booking.submitPartnerBooking();
  }

  return (
    <div className="form-stack">
      <section className="surface-panel" aria-labelledby="b2b-catalog-heading">
        <h2 id="b2b-catalog-heading" className="panel-heading">
          Shared Departure Inventory &amp; Confidential Net Rates ({schedules.length})
        </h2>
        <p className="panel-subtitle">
          Tier percentage discounts round half-up to the nearest Rp 1,000 per traveler. Seats are
          shared in real time with B2C retail inventory.
        </p>

        {schedules.length === 0 ? (
          <p className="panel-note">No active pre-cutoff departures are available right now.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tour Package</th>
                  <th>Dates &amp; Cutoff</th>
                  <th>Seats</th>
                  <th>Public Retail</th>
                  <th>Your B2B Net Rate</th>
                  <th>Est. Margin / Pax</th>
                  <th>Select</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.packageTitle}</strong>
                      <div className="muted-copy">
                        {s.destinationName} · {s.durationDays}D/{s.durationNights}N
                      </div>
                    </td>
                    <td>
                      <div>
                        {formatShortDate(s.departureDate, "en")} →{" "}
                        {formatShortDate(s.returnDate, "en")}
                      </div>
                      <div className="muted-copy">
                        Cutoff: {formatCutoffWib(s.bookingCutoffAt, "en")}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${s.isFull ? "badge-sold" : "badge-ok"}`}>
                        {s.isFull ? "Full" : `${s.availableSlots} left`}
                      </span>
                    </td>
                    <td className="muted-copy">
                      <div>Adult: {formatCurrency(s.publicPriceAdult, s.currency, "en")}</div>
                      <div>Child: {formatCurrency(s.publicPriceChild, s.currency, "en")}</div>
                    </td>
                    <td>
                      <div>
                        <strong>
                          Adult: {formatCurrency(s.netPriceAdult, s.currency, "en")}
                        </strong>
                      </div>
                      <div>
                        <strong>
                          Child: {formatCurrency(s.netPriceChild, s.currency, "en")}
                        </strong>
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-brand">
                        +{formatCurrency(s.marginAdult, s.currency, "en")} / adult
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={s.isFull || !canBook}
                        className={`btn btn-sm ${
                          booking.selectedScheduleId === s.id ? "btn-primary" : "btn-secondary"
                        }`}
                        onClick={() => booking.setSelectedScheduleId(s.id)}
                      >
                        {booking.selectedScheduleId === s.id ? "Selected" : "Book"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canBook && booking.selectedSchedule ? (
        <form onSubmit={handleSubmit} className="detail-grid">
          <div className="form-stack">
            {booking.errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {booking.errorMessage}
              </div>
            ) : null}

            <section className="surface-panel form-stack" aria-labelledby="b2b-pax-heading">
              <h2 id="b2b-pax-heading" className="panel-heading">
                Create B2B Reservation — {booking.selectedSchedule.packageTitle}
              </h2>

              <div className="form-grid">
                <label className="field">
                  <span className="field-label">Adults</span>
                  <input
                    type="number"
                    required
                    min={1}
                    max={booking.maxSeats}
                    className="input"
                    value={booking.adultCount}
                    onChange={(e) => booking.setAdultCount(Number(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Children</span>
                  <input
                    type="number"
                    required
                    min={0}
                    max={Math.max(0, booking.maxSeats - booking.adultCount)}
                    className="input"
                    value={booking.childCount}
                    onChange={(e) => booking.setChildCount(Number(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Agency Internal Reference (Optional)</span>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="e.g. PO-2026-089"
                    className="input"
                    value={booking.agencyBookingRef}
                    onChange={(e) => booking.setAgencyBookingRef(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Settlement Method</span>
                  <select
                    className="select"
                    value={booking.paymentMethod}
                    onChange={(e) =>
                      booking.setPaymentMethod(
                        e.target.value as "doku" | "bank_transfer_manual",
                      )
                    }
                  >
                    <option value="doku">DOKU Instant Payment (30-min hold)</option>
                    <option value="bank_transfer_manual">
                      Manual Bank Transfer — Admin Verified (24h hold)
                    </option>
                  </select>
                </label>
              </div>
            </section>

            <section className="surface-panel form-stack" aria-labelledby="b2b-client-heading">
              <div>
                <h2 id="b2b-client-heading" className="panel-heading-sm">
                  End-Traveler Lead Contact (Manifest Only)
                </h2>
                <p className="panel-subtitle">
                  Confirmations and net prices are emailed strictly to your agency — never to the
                  end traveler.
                </p>
              </div>

              <div className="form-grid">
                <label className="field">
                  <span className="field-label">Lead Traveler Name</span>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    className="input"
                    value={booking.leadName}
                    onChange={(e) => booking.setLeadName(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Lead Traveler Email</span>
                  <input
                    type="email"
                    required
                    maxLength={255}
                    className="input"
                    value={booking.leadEmail}
                    onChange={(e) => booking.setLeadEmail(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Lead Traveler Phone</span>
                  <input
                    type="tel"
                    required
                    maxLength={25}
                    className="input"
                    value={booking.leadPhone}
                    onChange={(e) => booking.setLeadPhone(e.target.value)}
                  />
                </label>
              </div>
            </section>

            <section className="surface-panel form-stack" aria-labelledby="b2b-manifest-heading">
              <h2 id="b2b-manifest-heading" className="panel-heading-sm">
                End-Traveler Participant Manifest
              </h2>

              {booking.adultDrafts.map((d, idx) => (
                <div key={`b2b-adult-${idx}`} className="schedule-card">
                  <strong>Adult #{idx + 1}</strong>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Full Name</span>
                      <input
                        type="text"
                        required
                        maxLength={255}
                        className="input"
                        value={d.fullName}
                        onChange={(e) =>
                          booking.updateAdultDraft(idx, { fullName: e.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">KTP / Passport No. (Optional)</span>
                      <input
                        type="text"
                        maxLength={100}
                        className="input"
                        value={d.identityNumber}
                        onChange={(e) =>
                          booking.updateAdultDraft(idx, { identityNumber: e.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Special Requests (Optional)</span>
                      <input
                        type="text"
                        maxLength={500}
                        className="input"
                        value={d.specialRequests}
                        onChange={(e) =>
                          booking.updateAdultDraft(idx, { specialRequests: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}

              {booking.childDrafts.map((d, idx) => (
                <div key={`b2b-child-${idx}`} className="schedule-card">
                  <strong>Child #{idx + 1}</strong>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Full Name</span>
                      <input
                        type="text"
                        required
                        maxLength={255}
                        className="input"
                        value={d.fullName}
                        onChange={(e) =>
                          booking.updateChildDraft(idx, { fullName: e.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">KTP / Passport No. (Optional)</span>
                      <input
                        type="text"
                        maxLength={100}
                        className="input"
                        value={d.identityNumber}
                        onChange={(e) =>
                          booking.updateChildDraft(idx, { identityNumber: e.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Special Requests (Optional)</span>
                      <input
                        type="text"
                        maxLength={500}
                        className="input"
                        value={d.specialRequests}
                        onChange={(e) =>
                          booking.updateChildDraft(idx, { specialRequests: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}
            </section>
          </div>

          <aside className="surface-panel form-stack" aria-labelledby="b2b-summary-heading">
            <h2 id="b2b-summary-heading" className="panel-heading">
              B2B Commercial Summary
            </h2>
            <div className="schedule-card">
              <div>
                Public Retail Value:{" "}
                <strong>{formatCurrency(booking.totals.retail, booking.totals.currency, "en")}</strong>
              </div>
              <div className="muted-copy">
                Estimated Agency Margin:{" "}
                <strong>+{formatCurrency(booking.totals.margin, booking.totals.currency, "en")}</strong>
              </div>
            </div>
            <div className="stat-card">
              <p className="stat-label">Net Payable Amount</p>
              <p className="stat-value">
                {formatCurrency(booking.totals.net, booking.totals.currency, "en")}
              </p>
            </div>
            <button type="submit" className="btn btn-primary" disabled={booking.submitting}>
              {booking.submitting
                ? "Reserving seats…"
                : booking.paymentMethod === "doku"
                  ? "Reserve & Pay Net Rate via DOKU"
                  : "Reserve Seats (24h Bank Transfer Hold)"}
            </button>
          </aside>
        </form>
      ) : null}
    </div>
  );
}
