"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useBookingDetailEditor } from "@/hooks/useGuestBooking";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type { CustomerBookingDetailDto } from "@/server/services/guest-booking-service";

function statusToneClass(status: string): string {
  if (status === "confirmed" || status === "completed") return "schedule-status schedule-status-ok";
  if (status === "pending_payment" || status === "partially_paid") {
    return "schedule-status schedule-status-warn";
  }
  return "schedule-status schedule-status-sold";
}

export function BookingDetailView({
  initialBooking,
  locale,
  accessToken,
}: {
  initialBooking: CustomerBookingDetailDto;
  locale: AppLocale;
  accessToken?: string | null;
}) {
  const t = useTranslations("bookingAccess");
  const editor = useBookingDetailEditor(initialBooking, locale, accessToken);
  const { booking } = editor;

  const isConfirmed = booking.status === "confirmed" || booking.status === "completed";
  const isPending = booking.status === "pending_payment" || booking.status === "partially_paid";
  const statusLabel = isConfirmed
    ? t("statusConfirmed")
    : isPending
      ? t("statusPending")
      : t("statusCancelled");

  async function handleSaveManifest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await editor.saveParticipants();
  }

  return (
    <div className="detail-grid">
      <div className="form-stack">
        {editor.errorMessage ? (
          <div role="alert" className="alert-banner alert-error">
            {editor.errorMessage}
          </div>
        ) : null}

        {editor.savedNotice ? (
          <div role="status" className="alert-banner alert-success">
            {t("manifestSaved")}
          </div>
        ) : null}

        <section className="surface-panel booking-summary-card" aria-labelledby="voucher-heading">
          <span className={statusToneClass(booking.status)}>{statusLabel}</span>
          <h2 id="voucher-heading" className="panel-heading booking-summary-title">
            {booking.packageTitle}
          </h2>
          <div className="mono-code booking-ref-code">{booking.bookingReference}</div>
          <p className="muted-copy booking-meta-line">
            {formatShortDate(booking.departureDate, locale)} –{" "}
            {formatShortDate(booking.returnDate, locale)}
          </p>
          <p className="panel-note">
            {booking.contactName} · {booking.contactEmail} · {booking.contactPhone}
          </p>
          <p className="schedule-cutoff">
            {t("cutoffLabel")}: {formatCutoffWib(booking.bookingCutoffAt, locale)}
          </p>
        </section>

        <section className="surface-panel form-stack" aria-labelledby="manifest-heading">
          <div>
            <h2 id="manifest-heading" className="panel-heading">
              {t("manifestTitle")}
            </h2>
            <p className="panel-subtitle">
              {booking.canEditParticipants ? t("manifestEditableHint") : t("manifestLockedHint")}
            </p>
          </div>

          <form onSubmit={handleSaveManifest} className="form-stack">
            {editor.participants.map((p, idx) => (
              <div key={p.id} className="manifest-group">
                <p className="manifest-traveler-label manifest-traveler-brand">
                  {t("participantLabel", {
                    index: idx + 1,
                    type: p.participantType === "adult" ? t("adultTag") : t("childTag"),
                  })}
                </p>

                <div className="form-two-col">
                  <label className="field">
                    <span className="field-label">{t("nameField")}</span>
                    <input
                      type="text"
                      required
                      maxLength={255}
                      disabled={!booking.canEditParticipants}
                      className="input"
                      value={p.fullName}
                      onChange={(e) =>
                        editor.updateParticipantField(p.id, { fullName: e.target.value })
                      }
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">{t("idField")}</span>
                    <input
                      type="text"
                      maxLength={100}
                      disabled={!booking.canEditParticipants}
                      className="input"
                      value={p.identityNumber ?? ""}
                      onChange={(e) =>
                        editor.updateParticipantField(p.id, { identityNumber: e.target.value })
                      }
                    />
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">{t("notesField")}</span>
                  <input
                    type="text"
                    maxLength={500}
                    disabled={!booking.canEditParticipants}
                    className="input"
                    value={p.specialRequests ?? ""}
                    onChange={(e) =>
                      editor.updateParticipantField(p.id, { specialRequests: e.target.value })
                    }
                  />
                </label>
              </div>
            ))}

            {booking.canEditParticipants ? (
              <div>
                <button
                  type="submit"
                  className="btn btn-secondary btn-outline-brand"
                  disabled={editor.savingManifest}
                >
                  {editor.savingManifest ? t("savingManifest") : t("saveManifestBtn")}
                </button>
              </div>
            ) : null}
          </form>
        </section>
      </div>

      <aside className="surface-panel form-stack" aria-labelledby="documents-heading">
        <h2 id="documents-heading" className="panel-heading">
          {t("documentsTitle")}
        </h2>

        {isConfirmed ? (
          <>
            <div className="alert-banner alert-success">{t("confirmedBanner")}</div>
            <p className="panel-note">{t("confirmedHelper")}</p>
          </>
        ) : isPending ? (
          <>
            <div className="alert-banner alert-warning">{t("pendingBanner")}</div>
            <p className="panel-note">{t("pendingHelper")}</p>
          </>
        ) : (
          <div className="alert-banner alert-error">{statusLabel}</div>
        )}

        <div className="summary-total-row">
          <span>{t("totalPaidLabel")}</span>
          <strong>{formatCurrency(booking.totalAmount, booking.currency, locale)}</strong>
        </div>

        {booking.canRetryPayment ? (
          <button
            type="button"
            className="btn btn-primary btn-full"
            disabled={editor.retryingPayment}
            onClick={editor.resumeDokuPayment}
          >
            {editor.retryingPayment ? t("resumingPayment") : t("resumePaymentBtn")}
          </button>
        ) : null}

        <div className="booking-docs-actions">
          <a
            href={`/api/bookings/${encodeURIComponent(booking.id)}/documents/invoice${accessToken ? `?token=${encodeURIComponent(accessToken)}` : ""}`}
            className="btn btn-secondary btn-outline-brand"
          >
            {t("downloadInvoiceBtn")}
          </a>
          {booking.hasPaidPayment && booking.receiptDocumentNumber ? (
            <a
              href={`/api/bookings/${encodeURIComponent(booking.id)}/documents/receipt${accessToken ? `?token=${encodeURIComponent(accessToken)}` : ""}`}
              className="btn btn-secondary btn-outline-brand"
            >
              {t("downloadReceiptBtn")}
            </a>
          ) : (
            <p className="panel-note">{t("receiptLockedHint")}</p>
          )}
        </div>
      </aside>
    </div>
  );
}
