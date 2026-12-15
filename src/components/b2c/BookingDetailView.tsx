"use client";

import { useTranslations } from "next-intl";
import type { FormEvent } from "react";
import { useBookingDetailEditor } from "@/hooks/useGuestBooking";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type { CustomerBookingDetailDto } from "@/server/services/guest-booking-service";

function statusBadgeClass(status: string): string {
  if (status === "confirmed" || status === "completed") return "badge badge-ok";
  if (status === "pending_payment" || status === "partially_paid") return "badge badge-warn";
  return "badge badge-sold";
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

        <section className="surface-panel form-stack" aria-labelledby="manifest-heading">
          <div>
            <h2 id="manifest-heading" className="panel-heading">
              {t("manifestTitle")} ({editor.participants.length})
            </h2>
            <p className="panel-subtitle">
              {booking.canEditParticipants ? t("manifestEditableHint") : t("manifestLockedHint")}
            </p>
          </div>

          <form onSubmit={handleSaveManifest} className="form-stack">
            {editor.participants.map((p, idx) => (
              <div key={p.id} className="schedule-card">
                <div className="schedule-top">
                  <strong>#{idx + 1}</strong>
                  <span className="badge badge-brand">
                    {p.participantType === "adult" ? t("adultTag") : t("childTag")}
                  </span>
                </div>

                <div className="form-grid">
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
              </div>
            ))}

            {booking.canEditParticipants ? (
              <div>
                <button type="submit" className="btn btn-primary" disabled={editor.savingManifest}>
                  {editor.savingManifest ? t("savingManifest") : t("saveManifestBtn")}
                </button>
              </div>
            ) : null}
          </form>
        </section>
      </div>

      <aside className="surface-panel form-stack" aria-labelledby="voucher-heading">
        <div className="badge-row">
          <span className="badge badge-brand">{t("detailEyebrow")}</span>
          <span className={statusBadgeClass(booking.status)}>
            {t("statusLabel")}: {booking.status}
          </span>
        </div>

        <h2 id="voucher-heading" className="panel-heading">
          {booking.packageTitle}
        </h2>
        <div className="mono-code">{booking.bookingReference}</div>

        <div className="schedule-card">
          <div className="schedule-dates">
            {t("travelDates")}: {formatShortDate(booking.departureDate, locale)} →{" "}
            {formatShortDate(booking.returnDate, locale)}
          </div>
          <div className="schedule-cutoff">
            {t("cutoffLabel")}: {formatCutoffWib(booking.bookingCutoffAt, locale)}
          </div>
        </div>

        <div className="schedule-card">
          <strong>{t("leadContact")}</strong>
          <div>{booking.contactName}</div>
          <div className="muted-copy">{booking.contactEmail}</div>
          <div className="muted-copy">{booking.contactPhone}</div>
        </div>

        <div className="stat-card">
          <p className="stat-label">{t("totalPaidLabel")}</p>
          <p className="stat-value">
            {formatCurrency(booking.totalAmount, booking.currency, locale)}
          </p>
        </div>

        {booking.canRetryPayment ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={editor.retryingPayment}
            onClick={editor.resumeDokuPayment}
          >
            {editor.retryingPayment ? t("resumingPayment") : t("resumePaymentBtn")}
          </button>
        ) : null}

        <div className="schedule-card form-stack">
          <strong>{t("documentsTitle")}</strong>
          <a
            href={`/api/bookings/${encodeURIComponent(booking.id)}/documents/invoice${accessToken ? `?token=${encodeURIComponent(accessToken)}` : ""}`}
            className="btn btn-secondary btn-sm"
          >
            {t("downloadInvoiceBtn")} ({booking.invoiceDocumentNumber})
          </a>
          {booking.hasPaidPayment && booking.receiptDocumentNumber ? (
            <a
              href={`/api/bookings/${encodeURIComponent(booking.id)}/documents/receipt${accessToken ? `?token=${encodeURIComponent(accessToken)}` : ""}`}
              className="btn btn-primary btn-sm"
            >
              {t("downloadReceiptBtn")} ({booking.receiptDocumentNumber})
            </a>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
