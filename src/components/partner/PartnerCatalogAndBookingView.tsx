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
  const canIncreaseTotal = booking.adultCount + booking.childCount < booking.maxSeats;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await booking.submitPartnerBooking();
  }

  return (
    <div className="portal-stack">
      <section className="form-stack" aria-labelledby="b2b-catalog-heading" data-reveal="">
        <div>
          <h2 id="b2b-catalog-heading" className="panel-heading">
            Shared departure inventory &amp; confidential net rates ({schedules.length})
          </h2>
          <p className="panel-subtitle">
            Tier percentage discounts round half-up to the nearest Rp 1,000 per traveler. Seats are
            shared in real time with B2C retail inventory.
          </p>
        </div>

        {schedules.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No active pre-cutoff departures are available right now.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Tour package</th>
                    <th>Dates &amp; cutoff</th>
                    <th>Seats</th>
                    <th>Public retail</th>
                    <th>Your B2B net rate</th>
                    <th>Est. margin / pax</th>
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
                          {formatShortDate(s.departureDate, "en")} –{" "}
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
                        <span className="badge badge-ok">
                          +{formatCurrency(s.marginAdult, s.currency, "en")} / adult
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          disabled={s.isFull || !canBook}
                          className={`btn btn-sm ${
                            booking.selectedScheduleId === s.id
                              ? "btn-primary"
                              : "btn-secondary btn-outline-brand"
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
          </div>
        )}
      </section>

      {canBook && booking.selectedSchedule ? (
        <form onSubmit={handleSubmit} className="detail-grid" data-reveal="">
          <div className="surface-panel checkout-steps">
            {booking.errorMessage ? (
              <div role="alert" className="alert-banner alert-error">
                {booking.errorMessage}
              </div>
            ) : null}

            <section className="checkout-step" aria-labelledby="b2b-pax-heading">
              <div className="step-header">
                <span className="step-badge step-badge-mint" aria-hidden="true">
                  01
                </span>
                <h2 id="b2b-pax-heading" className="step-title">
                  Travelers &amp; settlement — {booking.selectedSchedule.packageTitle}
                </h2>
              </div>

              <div className="stepper-list">
                <div className="stepper-row">
                  <div>
                    <div className="stepper-label">Adults</div>
                    <div className="stepper-sublabel">
                      {formatCurrency(
                        booking.selectedSchedule.netPriceAdult,
                        booking.selectedSchedule.currency,
                        "en",
                      )}{" "}
                      net each
                    </div>
                  </div>
                  <div className="stepper-control">
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label="Decrease adults"
                      disabled={booking.adultCount <= 1}
                      onClick={() => booking.setAdultCount(Math.max(1, booking.adultCount - 1))}
                    >
                      −
                    </button>
                    <span className="stepper-count" aria-live="polite">
                      {booking.adultCount}
                    </span>
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label="Increase adults"
                      disabled={!canIncreaseTotal}
                      onClick={() => booking.setAdultCount(booking.adultCount + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="stepper-row">
                  <div>
                    <div className="stepper-label">Children</div>
                    <div className="stepper-sublabel">
                      {formatCurrency(
                        booking.selectedSchedule.netPriceChild,
                        booking.selectedSchedule.currency,
                        "en",
                      )}{" "}
                      net each
                    </div>
                  </div>
                  <div className="stepper-control">
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label="Decrease children"
                      disabled={booking.childCount <= 0}
                      onClick={() => booking.setChildCount(Math.max(0, booking.childCount - 1))}
                    >
                      −
                    </button>
                    <span className="stepper-count" aria-live="polite">
                      {booking.childCount}
                    </span>
                    <button
                      type="button"
                      className="stepper-btn"
                      aria-label="Increase children"
                      disabled={!canIncreaseTotal}
                      onClick={() => booking.setChildCount(booking.childCount + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="form-two-col">
                <label className="field">
                  <span className="field-label">Agency internal reference (optional)</span>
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
                  <span className="field-label">Settlement method</span>
                  <select
                    className="select"
                    value={booking.paymentMethod}
                    onChange={(e) =>
                      booking.setPaymentMethod(
                        e.target.value as "doku" | "bank_transfer_manual",
                      )
                    }
                  >
                    <option value="doku">DOKU instant payment (30-min hold)</option>
                    <option value="bank_transfer_manual">
                      Manual bank transfer — Admin verified (24h hold)
                    </option>
                  </select>
                </label>
              </div>
            </section>

            <section className="checkout-step" aria-labelledby="b2b-client-heading">
              <div className="step-header">
                <span className="step-badge step-badge-warm" aria-hidden="true">
                  02
                </span>
                <h2 id="b2b-client-heading" className="step-title">
                  End-traveler lead contact
                </h2>
              </div>
              <p className="step-hint">
                Confirmations and net prices are emailed strictly to your agency — never to the end
                traveler.
              </p>

              <div className="form-stack">
                <label className="field">
                  <span className="field-label">Lead traveler name</span>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    className="input"
                    value={booking.leadName}
                    onChange={(e) => booking.setLeadName(e.target.value)}
                  />
                </label>

                <div className="form-two-col">
                  <label className="field">
                    <span className="field-label">Lead traveler email</span>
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
                    <span className="field-label">Lead traveler phone</span>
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
              </div>
            </section>

            <section className="checkout-step" aria-labelledby="b2b-manifest-heading">
              <div className="step-header">
                <span className="step-badge step-badge-warm" aria-hidden="true">
                  03
                </span>
                <h2 id="b2b-manifest-heading" className="step-title">
                  Participant manifest
                </h2>
              </div>

              <div className="form-stack">
                {booking.adultDrafts.map((d, idx) => (
                  <div key={`b2b-adult-${idx}`} className="manifest-group">
                    <p className="manifest-traveler-label manifest-traveler-brand">
                      Traveler {idx + 1} · Adult
                    </p>
                    <div className="form-two-col">
                      <label className="field">
                        <span className="field-label">Full name</span>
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
                        <span className="field-label">KTP / Passport (optional)</span>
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
                    </div>
                    <label className="field">
                      <span className="field-label">Special requests (optional)</span>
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
                ))}

                {booking.childDrafts.map((d, idx) => (
                  <div key={`b2b-child-${idx}`} className="manifest-group">
                    <p className="manifest-traveler-label manifest-traveler-brand">
                      Traveler {idx + 1} · Child
                    </p>
                    <div className="form-two-col">
                      <label className="field">
                        <span className="field-label">Full name</span>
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
                        <span className="field-label">KTP / Passport (optional)</span>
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
                    </div>
                    <label className="field">
                      <span className="field-label">Special requests (optional)</span>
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
                ))}
              </div>
            </section>
          </div>

          <aside className="surface-panel order-summary-card" aria-labelledby="b2b-summary-heading">
            <h2 id="b2b-summary-heading" className="panel-heading order-summary-heading">
              B2B commercial summary
            </h2>

            <div>
              <p className="order-summary-title">{booking.selectedSchedule.packageTitle}</p>
              <p className="order-summary-meta">
                {formatShortDate(booking.selectedSchedule.departureDate, "en")} –{" "}
                {formatShortDate(booking.selectedSchedule.returnDate, "en")} ·{" "}
                {booking.selectedSchedule.destinationName}
              </p>
            </div>

            <div className="summary-lines">
              <div className="summary-line">
                <span className="muted-copy">Public retail value</span>
                <strong>{formatCurrency(booking.totals.retail, booking.totals.currency, "en")}</strong>
              </div>
              <div className="summary-line">
                <span className="muted-copy">Estimated agency margin</span>
                <strong className="schedule-status schedule-status-ok">
                  +{formatCurrency(booking.totals.margin, booking.totals.currency, "en")}
                </strong>
              </div>
            </div>

            <div className="stat-card stat-card-brand">
              <p className="stat-label">Net payable amount</p>
              <p className="stat-value">
                {formatCurrency(booking.totals.net, booking.totals.currency, "en")}
              </p>
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={booking.submitting}>
              {booking.submitting
                ? "Reserving seats…"
                : booking.paymentMethod === "doku"
                  ? "Reserve & pay net rate via DOKU"
                  : "Reserve seats (24h wire hold)"}
            </button>
          </aside>
        </form>
      ) : null}
    </div>
  );
}
