"use client";

import { useState, type FormEvent } from "react";
import { useAdminTiers } from "@/hooks/useAdminTiers";
import type { AdminPartnerTierDto } from "@/server/services/admin-tier-service";

export function AdminTierManager({ initialTiers }: { initialTiers: AdminPartnerTierDto[] }) {
  const { tiers, pending, errorMessage, successMessage, createTier, updateTier } =
    useAdminTiers(initialTiers);

  const [name, setName] = useState("");
  const [discount, setDiscount] = useState("10");
  const [description, setDescription] = useState("");
  const [discountDrafts, setDiscountDrafts] = useState<Record<string, string>>({});

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = await createTier({
      name,
      defaultDiscountPercent: Number(discount),
      description: description.trim() || null,
      isActive: true,
    });
    if (ok) {
      setName("");
      setDiscount("10");
      setDescription("");
    }
  }

  async function handleSaveDiscount(tier: AdminPartnerTierDto) {
    const raw = discountDrafts[tier.id];
    const nextDiscount = raw !== undefined ? Number(raw) : tier.defaultDiscountPercent;
    await updateTier(tier.id, {
      defaultDiscountPercent: nextDiscount,
      reason: "Admin adjusted default tier discount",
    });
  }

  async function handleToggleActive(tier: AdminPartnerTierDto) {
    await updateTier(tier.id, {
      isActive: !tier.isActive,
      reason: `Admin ${tier.isActive ? "deactivated" : "activated"} partner tier`,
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
        aria-labelledby="create-tier-heading"
        data-reveal=""
      >
        <div>
          <h2 id="create-tier-heading" className="panel-heading">
            Create B2B partner tier
          </h2>
          <p className="panel-subtitle">
            B2B net unit rates apply the tier percentage discount and round half-up to the nearest Rp 1,000.
          </p>
        </div>
        <form onSubmit={handleCreate} className="form-stack">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Tier Name</span>
              <input
                type="text"
                required
                maxLength={50}
                placeholder="e.g. Platinum"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Default Discount (%)</span>
              <input
                type="number"
                required
                min={0}
                max={100}
                step={0.5}
                className="input"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Description</span>
              <input
                type="text"
                maxLength={1000}
                placeholder="Qualification notes"
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? "Saving…" : "Create Partner Tier"}
            </button>
          </div>
        </form>
      </section>

      <section
        className="form-stack"
        aria-labelledby="tiers-table-heading"
        data-reveal=""
      >
        <h2 id="tiers-table-heading" className="panel-heading">
          Partner tiers ({tiers.length})
        </h2>
        <div className="surface-panel table-card">
          <div className="table-scroll">
            <table className="data-table data-table-clean">
              <thead>
                <tr>
                  <th>Tier</th>
                  <th>Default discount (%)</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tiers.map((tier) => (
                  <tr key={tier.id}>
                    <td>
                      <strong>{tier.name}</strong>
                    </td>
                    <td>
                      <div className="inline-controls">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          aria-label={`Discount for ${tier.name}`}
                          className="input input-compact"
                          value={discountDrafts[tier.id] ?? String(tier.defaultDiscountPercent)}
                          onChange={(e) =>
                            setDiscountDrafts((prev) => ({ ...prev, [tier.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-outline-brand btn-sm"
                          disabled={pending}
                          onClick={() => handleSaveDiscount(tier)}
                        >
                          Save
                        </button>
                      </div>
                    </td>
                    <td className="muted-copy">{tier.description ?? "—"}</td>
                    <td>
                      <span className={`badge ${tier.isActive ? "badge-ok" : "badge-warn"}`}>
                        {tier.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-outline-brand btn-sm"
                        disabled={pending}
                        onClick={() => handleToggleActive(tier)}
                      >
                        {tier.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
