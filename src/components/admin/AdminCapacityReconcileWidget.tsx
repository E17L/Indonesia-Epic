"use client";

import { useAdminCapacityReconcile } from "@/hooks/useAdminOperations";
import { formatCutoffWib } from "@/lib/formatters";

export function AdminCapacityReconcileWidget({
  initialDriftCount,
}: {
  initialDriftCount: number;
}) {
  const { driftCount, lastReport, running, errorMessage, runCheck } =
    useAdminCapacityReconcile(initialDriftCount);

  return (
    <section
      className={
        driftCount === 0
          ? "surface-panel surface-mint form-stack"
          : "surface-panel form-stack"
      }
      aria-labelledby="capacity-reconcile-heading"
      data-reveal=""
    >
      <div className="section-header">
        <div>
          <div className="badge-row">
            <span className={`badge ${driftCount === 0 ? "badge-ok" : "badge-sold"}`}>
              {driftCount === 0 ? "0 Capacity Drift (Healthy)" : `${driftCount} Schedule Drift Alert`}
            </span>
          </div>
          <h2 id="capacity-reconcile-heading" className="panel-heading-sm">
            Shared pool capacity reconciliation (v_schedule_capacity_drift)
          </h2>
          <p className="muted-copy">
            Compares every schedule&apos;s <code className="mono-code">reserved_slots</code> against
            live seat-holding reservations across B2C and B2B channels.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-outline-brand btn-sm"
          disabled={running}
          onClick={runCheck}
        >
          {running ? "Checking…" : "Run drift check now"}
        </button>
      </div>

      {errorMessage ? (
        <div role="alert" className="alert-banner alert-error">
          {errorMessage}
        </div>
      ) : null}

      {lastReport ? (
        <div
          role="status"
          className={`alert-banner ${lastReport.healthy ? "alert-success" : "alert-error"}`}
        >
          {lastReport.healthy
            ? `Verified at ${formatCutoffWib(lastReport.checkedAt, "en")}: all departure schedules match live reservations.`
            : `Alert at ${formatCutoffWib(lastReport.checkedAt, "en")}: ${lastReport.driftCount} schedule(s) reported slot drift.`}
        </div>
      ) : null}
    </section>
  );
}
