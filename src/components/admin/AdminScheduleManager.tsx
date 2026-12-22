"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAdminSchedules } from "@/hooks/useAdminSchedules";
import { formatCurrency, formatCutoffWib, formatShortDate } from "@/lib/formatters";
import type {
  AdminPackageOptionDto,
  AdminScheduleDto,
} from "@/server/services/admin-schedule-service";

function wibLocalToIso(localDateTime: string): string {
  // Interprets YYYY-MM-DDTHH:mm entered by operations staff in Asia/Jakarta (UTC+07:00).
  return new Date(`${localDateTime}:00+07:00`).toISOString();
}

export function AdminScheduleManager({
  initialSchedules,
  packages,
}: {
  initialSchedules: AdminScheduleDto[];
  packages: AdminPackageOptionDto[];
}) {
  const { schedules, pending, errorMessage, successMessage, createSchedule, updateSchedule } =
    useAdminSchedules(initialSchedules);

  const [wpPackageId, setWpPackageId] = useState(packages[0]?.id ?? "");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [cutoffLocalWib, setCutoffLocalWib] = useState("");
  const [capacity, setCapacity] = useState("12");
  const [adultPrice, setAdultPrice] = useState("2500000");
  const [childPrice, setChildPrice] = useState("1800000");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [reason, setReason] = useState("");
  const [capacityDrafts, setCapacityDrafts] = useState<Record<string, string>>({});

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = await createSchedule({
      wpPackageId,
      departureDate,
      returnDate,
      bookingCutoffAt: wibLocalToIso(cutoffLocalWib),
      capacity: Number(capacity),
      publicPriceAdult: Number(adultPrice),
      publicPriceChild: Number(childPrice),
      status,
      reason: reason.trim() || undefined,
    });
    if (ok) {
      setDepartureDate("");
      setReturnDate("");
      setCutoffLocalWib("");
      setReason("");
    }
  }

  async function handleCapacitySave(schedule: AdminScheduleDto) {
    const raw = capacityDrafts[schedule.id];
    const nextCap = raw !== undefined ? Number(raw) : schedule.capacity;
    await updateSchedule(schedule.id, {
      capacity: nextCap,
      reason: "Admin capacity adjustment",
    });
  }

  async function handleToggleStatus(schedule: AdminScheduleDto) {
    const nextStatus = schedule.status === "active" ? "inactive" : "active";
    await updateSchedule(schedule.id, {
      status: nextStatus,
      reason: `Admin toggled schedule to ${nextStatus}`,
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
        className="surface-panel form-stack"
        aria-labelledby="create-schedule-heading"
        data-reveal=""
      >
        <h2 id="create-schedule-heading" className="panel-heading">
          Add departure schedule (shared B2C + B2B pool)
        </h2>
        <form onSubmit={handleCreate} className="form-stack">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Tour Package (WordPress)</span>
              <select
                className="select"
                required
                value={wpPackageId}
                onChange={(e) => setWpPackageId(e.target.value)}
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} (#{p.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Departure Date</span>
              <input
                type="date"
                required
                className="input"
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Return Date</span>
              <input
                type="date"
                required
                className="input"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Booking Cutoff (WIB)</span>
              <input
                type="datetime-local"
                required
                className="input"
                value={cutoffLocalWib}
                onChange={(e) => setCutoffLocalWib(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Shared Capacity</span>
              <input
                type="number"
                required
                min={1}
                max={5000}
                className="input"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Retail Adult (IDR)</span>
              <input
                type="number"
                required
                min={0}
                step={1000}
                className="input"
                value={adultPrice}
                onChange={(e) => setAdultPrice(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Retail Child (IDR)</span>
              <input
                type="number"
                required
                min={0}
                step={1000}
                className="input"
                value={childPrice}
                onChange={(e) => setChildPrice(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Initial Status</span>
              <select
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "inactive")}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field-label">Audit Note (Optional)</span>
            <input
              type="text"
              maxLength={500}
              placeholder="e.g. Peak dry-season release"
              className="input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>

          <div>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? "Saving…" : "Create Schedule"}
            </button>
          </div>
        </form>
      </section>

      <section
        className="form-stack"
        aria-labelledby="schedules-table-heading"
        data-reveal=""
      >
        <h2 id="schedules-table-heading" className="panel-heading">
          Configured schedules ({schedules.length})
        </h2>
        {schedules.length === 0 ? (
          <div className="surface-panel">
            <p className="panel-note">No departure schedules created yet.</p>
          </div>
        ) : (
          <div className="surface-panel table-card">
            <div className="table-scroll">
              <table className="data-table data-table-clean">
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Dates</th>
                    <th>Cutoff (WIB)</th>
                    <th>Reserved / capacity</th>
                    <th>Public rates</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.packageTitle}</strong>
                        <div className="muted-copy mono-code">WP #{s.wpPackageId}</div>
                      </td>
                      <td>
                        {formatShortDate(s.departureDate, "en")} → {formatShortDate(s.returnDate, "en")}
                      </td>
                      <td>{formatCutoffWib(s.bookingCutoffAt, "en")}</td>
                      <td>
                        <div className="inline-controls">
                          <span className="mono-code">{s.reservedSlots} /</span>
                          <input
                            type="number"
                            min={Math.max(1, s.reservedSlots)}
                            max={5000}
                            aria-label={`Capacity for ${s.packageTitle}`}
                            className="input input-compact"
                            value={capacityDrafts[s.id] ?? String(s.capacity)}
                            onChange={(e) =>
                              setCapacityDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-outline-brand btn-sm"
                            disabled={pending}
                            onClick={() => handleCapacitySave(s)}
                          >
                            Save
                          </button>
                        </div>
                      </td>
                      <td>
                        <div>Adult: {formatCurrency(s.publicPriceAdult, s.currency, "en")}</div>
                        <div className="muted-copy">
                          Child: {formatCurrency(s.publicPriceChild, s.currency, "en")}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            s.status === "inactive"
                              ? "badge-warn"
                              : s.isFull
                                ? "badge-sold"
                                : "badge-ok"
                          }`}
                        >
                          {s.status === "inactive" ? "Inactive" : s.isFull ? "Full" : "Active"}
                        </span>
                      </td>
                      <td>
                        <div className="inline-controls">
                          <Link
                            href={`/admin/schedules/${s.id}/manifest`}
                            className="btn btn-primary btn-sm"
                          >
                            Manifest &amp; CSV
                          </Link>
                          <button
                            type="button"
                            className="btn btn-secondary btn-outline-brand btn-sm"
                            disabled={pending}
                            onClick={() => handleToggleStatus(s)}
                          >
                            {s.status === "active" ? "Deactivate" : "Activate"}
                          </button>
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
