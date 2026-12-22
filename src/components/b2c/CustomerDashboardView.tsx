"use client";

import { useTranslations } from "next-intl";
import { useCustomerAuth, useLinkGuestBookings } from "@/hooks/useCustomerAccount";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatShortDate } from "@/lib/formatters";
import type { CustomerDashboardDto } from "@/server/services/customer-account-service";

export function CustomerDashboardView({
  dashboard,
  locale,
}: {
  dashboard: CustomerDashboardDto;
  locale: AppLocale;
}) {
  const t = useTranslations("account");
  const tBooking = useTranslations("bookingAccess");
  const auth = useCustomerAuth();
  const linker = useLinkGuestBookings();

  const renderStatus = (status: string) => {
    if (status === "confirmed" || status === "completed") {
      return (
        <span className="schedule-status schedule-status-ok">
          {tBooking("statusConfirmed")}
        </span>
      );
    }
    if (status === "pending_payment" || status === "partially_paid") {
      return (
        <span className="schedule-status schedule-status-warn">
          {tBooking("statusPending")}
        </span>
      );
    }
    return (
      <span className="schedule-status schedule-status-sold">
        {tBooking("statusCancelled")}
      </span>
    );
  };

  return (
    <div className="dashboard-stack">
      <div className="dashboard-header">
        <div>
          <h1 className="split-form-heading">{t("dashboardTitle")}</h1>
          <p className="muted-copy">
            {dashboard.profile.fullName} · {dashboard.profile.email}
          </p>
        </div>

        <div className="inline-controls">
          <span
            className={
              dashboard.profile.isEmailVerified
                ? "schedule-status schedule-status-ok"
                : "schedule-status schedule-status-warn"
            }
          >
            {dashboard.profile.isEmailVerified ? t("verifiedBadge") : t("unverifiedBadge")}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-outline-brand btn-sm"
            disabled={auth.submitting}
            onClick={auth.signOut}
          >
            {auth.submitting ? t("signingOut") : t("signOutBtn")}
          </button>
        </div>
      </div>

      <section className="form-stack" aria-labelledby="history-heading">
        <h2 id="history-heading" className="panel-heading">
          {t("historyTitle")}
        </h2>

        {dashboard.bookings.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">{t("noBookings")}</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>{t("colTrip")}</th>
                    <th>{t("colReference")}</th>
                    <th>{t("colDeparture")}</th>
                    <th>{t("colStatus")}</th>
                    <th>{t("colAction")}</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.packageTitle}</strong>
                      </td>
                      <td className="mono-code">{b.bookingReference}</td>
                      <td className="muted-copy">
                        {formatShortDate(b.departureDate, locale)} –{" "}
                        {formatShortDate(b.returnDate, locale)}
                      </td>
                      <td>{renderStatus(b.status)}</td>
                      <td>
                        <Link href={`/account/bookings/${b.id}`} className="section-link">
                          {t("viewBooking")} →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {dashboard.claimableGuestBookingsCount > 0 ||
      linker.linkedCount !== null ||
      linker.errorMessage ? (
        <section className="surface-panel claim-panel" aria-labelledby="claim-heading">
          <div className="form-stack">
            <h2 id="claim-heading" className="panel-heading">
              {t("claimTitle")}
            </h2>
            {dashboard.claimableGuestBookingsCount > 0 ? (
              <p className="panel-note">
                {t("claimAvailableBody", {
                  count: dashboard.claimableGuestBookingsCount,
                  email: dashboard.profile.email,
                })}
              </p>
            ) : null}

            {dashboard.claimableGuestBookingsCount > 0 ? (
              dashboard.profile.isEmailVerified ? (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={linker.linking}
                    onClick={linker.linkBookings}
                  >
                    {linker.linking ? t("claiming") : t("claimBtn")}
                  </button>
                </div>
              ) : (
                <p className="muted-copy">{t("claimUnverifiedHint")}</p>
              )
            ) : null}
          </div>

          <div className="form-stack">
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
          </div>
        </section>
      ) : null}
    </div>
  );
}
