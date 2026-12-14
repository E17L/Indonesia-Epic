"use client";

import { useTranslations } from "next-intl";
import { useCustomerAuth, useLinkGuestBookings } from "@/hooks/useCustomerAccount";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatCurrency, formatShortDate } from "@/lib/formatters";
import type { CustomerDashboardDto } from "@/server/services/customer-account-service";

export function CustomerDashboardView({
  dashboard,
  locale,
}: {
  dashboard: CustomerDashboardDto;
  locale: AppLocale;
}) {
  const t = useTranslations("account");
  const auth = useCustomerAuth();
  const linker = useLinkGuestBookings();

  return (
    <div className="form-stack">
      <div className="section-header">
        <div>
          <div className="badge-row">
            <span
              className={`badge ${dashboard.profile.isEmailVerified ? "badge-ok" : "badge-warn"}`}
            >
              {dashboard.profile.isEmailVerified ? t("verifiedBadge") : t("unverifiedBadge")}
            </span>
          </div>
          <h1>{t("dashboardTitle")}</h1>
          <p className="muted-copy">
            {dashboard.profile.fullName} · {dashboard.profile.email}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          disabled={auth.submitting}
          onClick={auth.signOut}
        >
          {auth.submitting ? t("signingOut") : t("signOutBtn")}
        </button>
      </div>

      {linker.errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {linker.errorMessage}
        </div>
      ) : null}

      {linker.linkedCount !== null ? (
        <div role="status" className="alert-banner alert-success">
          {t("claimedSuccess", { count: linker.linkedCount })}
        </div>
      ) : null}

      {dashboard.claimableGuestBookingsCount > 0 ? (
        <section className="surface-panel form-stack" aria-labelledby="claim-heading">
          <h2 id="claim-heading" className="panel-heading-sm">
            {t("claimTitle")}
          </h2>
          <p className="panel-note">
            {t("claimAvailableBody", {
              count: dashboard.claimableGuestBookingsCount,
              email: dashboard.profile.email,
            })}
          </p>
          {dashboard.profile.isEmailVerified ? (
            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={linker.linking}
                onClick={linker.linkBookings}
              >
                {linker.linking ? t("claiming") : t("claimBtn")}
              </button>
            </div>
          ) : (
            <p className="muted-copy">{t("claimUnverifiedHint")}</p>
          )}
        </section>
      ) : null}

      <section className="surface-panel form-stack" aria-labelledby="history-heading">
        <h2 id="history-heading" className="panel-heading">
          {t("historyTitle")} ({dashboard.bookings.length})
        </h2>

        {dashboard.bookings.length === 0 ? (
          <p className="panel-note">{t("noBookings")}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Tour Package</th>
                  <th>Dates</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="mono-code">{b.bookingReference}</td>
                    <td>
                      <strong>{b.packageTitle}</strong>
                    </td>
                    <td>
                      {formatShortDate(b.departureDate, locale)} →{" "}
                      {formatShortDate(b.returnDate, locale)}
                    </td>
                    <td>{formatCurrency(b.totalAmount, b.currency, locale)}</td>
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
                        href={`/account/bookings/${b.id}`}
                        className="btn btn-secondary btn-sm"
                      >
                        {t("viewBooking")}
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
