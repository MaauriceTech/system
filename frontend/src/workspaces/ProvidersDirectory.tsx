/**
 * Customer marketplace: the Providers directory (route `/providers`).
 * Search, area/service filters, sort, online-only, saved runners strip, grid or list layout.
 */
import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { AREAS } from "../data/constants";
import type { ProviderCardItem } from "../types";
import { AvatarContent, Icon, fmt } from "./workspaceCore";
import "./providersDirectory.css";

type Cat =
  | "all"
  | "saved"
  | "Shopping"
  | "Delivery"
  | "Document collection"
  | "Queueing";
type Sort = "recommended" | "rating" | "fee" | "errands";

const CATS: Array<[Cat, string]> = [
  ["all", "All"],
  ["saved", "Saved"],
  ["Shopping", "Shopping"],
  ["Delivery", "Delivery"],
  ["Document collection", "Document collection"],
  ["Queueing", "Queueing"],
];
const SORTS: Array<[Sort, string]> = [
  ["recommended", "Recommended"],
  ["rating", "Top rated"],
  ["fee", "Lowest fee"],
  ["errands", "Most errands"],
];

/** Most common value: the "standard" price, so cards only mention fees that differ from it. */
const modeOf = (values: number[]) => {
  const counts = new Map<number, number>();
  let best: number | null = null;
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    if (best === null || c > (counts.get(best) ?? 0)) best = v;
  }
  return best;
};

/** Two-letter initials for the cover of a provider without a photo. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Rating that trusts many reviews more than one or two (so a single 5★ doesn't top the list). */
const trustScore = (p: ProviderCardItem) =>
  ((p.rating || 0) * p.ratingCount + 4 * 3) / (p.ratingCount + 3);

type Props = {
  providers: ProviderCardItem[];
  savedIds: string[];
  onToggleSave: (providerId: string, name: string) => void | Promise<void>;
  onRequest: (p: ProviderCardItem) => void;
};

export const ProvidersDirectory: React.FC<Props> = ({
  providers,
  savedIds,
  onToggleSave,
  onRequest,
}) => {
  const navigate = useNavigate();
  const [cat, setCat] = useState<Cat>("all");
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<string>("all");
  const [sort, setSort] = useState<Sort>("recommended");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");

  const toggleSave = (p: ProviderCardItem) =>
    void onToggleSave(p.userId, p.name);
  const request = onRequest;
  const clearFilters = () => {
    setCat("all");
    setQuery("");
    setArea("all");
    setOnlineOnly(false);
  };

  const all = providers;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = all.filter((p) => {
      if (cat === "saved" && !savedIds.includes(p.userId)) return false;
      if (cat !== "all" && cat !== "saved" && p.serviceType !== cat)
        return false;
      if (area !== "all" && p.area !== area) return false;
      if (onlineOnly && !p.isAvailable) return false;
      if (
        q &&
        !`${p.name} ${p.serviceType} ${p.area}`.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    const by: Record<
      Sort,
      (a: ProviderCardItem, b: ProviderCardItem) => number
    > = {
      recommended: (a, b) =>
        Number(b.isAvailable) - Number(a.isAvailable) ||
        trustScore(b) - trustScore(a),
      rating: (a, b) =>
        (b.rating || 0) - (a.rating || 0) || b.ratingCount - a.ratingCount,
      fee: (a, b) => a.price - b.price,
      errands: (a, b) => b.completedCount - a.completedCount,
    };
    return [...list].sort(by[sort]);
  }, [all, cat, area, onlineOnly, query, sort, savedIds]);

  const online = all.filter((p) => p.isAvailable);
  const express = all.filter((p) => p.expressEligible && p.acceptsExpress);
  const stdFee = modeOf(all.map((p) => p.price));
  const stdExpressFee = modeOf(
    express
      .map((p) => p.expressFee)
      .filter((f): f is number => typeof f === "number"),
  );
  const saved = all.filter((p) => savedIds.includes(p.userId));
  const filtersOn =
    cat !== "all" || area !== "all" || onlineOnly || query.trim() !== "";

  const countFor = (key: Cat) =>
    key === "all"
      ? all.length
      : key === "saved"
        ? saved.length
        : all.filter((p) => p.serviceType === key).length;

  return (
    <div className="pv-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Marketplace</div>
          <h1 className="page-title" tabIndex={-1} id="page-h">
            Providers
          </h1>
          <p className="masthead-sub">
            Find a trusted runner in Nyeri — compare ratings, fees and who is
            online right now.
          </p>
          {all.length > 0 && (
            <p className="pv-pulse">
              <span className="pv-pulse-item">
                <i className="pv-live" aria-hidden="true" />
                <b>{online.length}</b>&nbsp;of {all.length} online now
              </span>
              {express.length > 0 && (
                <span className="pv-pulse-item">
                  <Icon name="bolt" />
                  <b>{express.length}</b>&nbsp;Express-ready
                  {stdExpressFee != null
                    ? ` · from ${fmt.kes(stdExpressFee)}`
                    : ""}
                </span>
              )}
              {stdFee != null && (
                <span className="pv-pulse-item">
                  Standard fee&nbsp;<b>{fmt.kes(stdFee)}</b>
                </span>
              )}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate("/errands/new")}
        >
          Post an errand <Icon name="arrow" />
        </button>
      </div>

      {/* Find bar */}
      <section className="card pv-find" aria-label="Find a provider">
        <div className="pv-find-row">
          <label className="pv-search">
            <span className="sr-only">Search providers</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <input
              className="input"
              type="search"
              placeholder="Search by name, service or area…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="select-wrap pv-select">
            <select
              className="input"
              aria-label="Area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="all">All areas</option>
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="select-wrap pv-select">
            <select
              className="input"
              aria-label="Sort providers"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
            >
              {SORTS.map(([k, l]) => (
                <option key={k} value={k}>
                  Sort: {l}
                </option>
              ))}
            </select>
          </div>
          <label className="pv-online">
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={onlineOnly}
              aria-label="Online only"
              onClick={() => setOnlineOnly((v) => !v)}
            />
            Online only
          </label>
        </div>
        <div
          className="seg pv-cats"
          role="group"
          aria-label="Filter by service"
        >
          {CATS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === cat}
              onClick={() => setCat(key)}
            >
              {key === "saved" && <Icon name="bookmark" />}
              {label}
              <span className="seg-count">{countFor(key)}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Saved runners — quick rebook */}
      {saved.length > 0 && cat !== "saved" && (
        <section className="pv-saved" aria-labelledby="pv-saved-h">
          <div className="pv-section-head">
            <h2 id="pv-saved-h">Your saved runners</h2>
            <button
              type="button"
              className="pv-link"
              onClick={() => setCat("saved")}
            >
              See all {saved.length}
            </button>
          </div>
          <ul className="pv-saved-row">
            {saved.map((p) => (
              <li key={p.userId} className="pv-saved-chip">
                <span className="pv-ava sm" aria-hidden="true">
                  <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                  {p.isAvailable && <span className="pv-dot" />}
                </span>
                <span className="pv-saved-copy">
                  <b>{p.name}</b>
                  <small>
                    {p.serviceType} · {p.isAvailable ? "Online" : "Offline"}
                  </small>
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => request(p)}
                >
                  Rebook
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Results */}
      <section aria-labelledby="pv-results-h">
        <div className="pv-section-head">
          <h2 id="pv-results-h">
            {rows.length} provider{rows.length === 1 ? "" : "s"}
            <span className="pv-sub">
              {" "}
              · {SORTS.find(([k]) => k === sort)?.[1].toLowerCase()}
              {area !== "all" ? ` · ${area}` : ""}
            </span>
          </h2>
          <div className="pv-head-tools">
            {filtersOn && (
              <button type="button" className="pv-link" onClick={clearFilters}>
                Clear filters
              </button>
            )}
            <div className="seg pv-view" role="group" aria-label="Layout">
              <button
                type="button"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
              >
                Grid
              </button>
              <button
                type="button"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                List
              </button>
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="card">
            <div className="state">
              <span className="state-icon">
                <Icon name="inbox" />
              </span>
              <div>
                <strong>No providers match</strong>
                <p>
                  Try another area or service, or post your errand and we will
                  match a runner for you.
                </p>
              </div>
              <div className="pv-state-actions">
                <button type="button" className="btn" onClick={clearFilters}>
                  Clear filters
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigate("/errands/new")}
                >
                  Post an errand
                </button>
              </div>
            </div>
          </div>
        ) : view === "grid" ? (
          <ul className="pv-grid pc-grid">
            {rows.map((p) => {
              const isSaved = savedIds.includes(p.userId);
              const isExpress = p.expressEligible && p.acceptsExpress;
              return (
                <li
                  key={p.userId}
                  className={`pc-card${p.isAvailable ? "" : " is-off"}`}
                >
                  <div className="pc-cover">
                    {p.avatarUrl ? (
                      <img
                        className="pc-photo"
                        src={p.avatarUrl}
                        alt=""
                        loading="lazy"
                      />
                    ) : (
                      <span className="pc-initials" aria-hidden="true">
                        {initials(p.name)}
                      </span>
                    )}
                    <span className="pc-rate">
                      {p.ratingCount ? (
                        <>
                          <span className="pc-star" aria-hidden="true">
                            ★
                          </span>
                          <b>{p.rating.toFixed(1)}</b>
                          <small>
                            ({p.ratingCount}
                            <span className="sr-only"> ratings</span>)
                          </small>
                        </>
                      ) : (
                        <b>New runner</b>
                      )}
                    </span>
                    <button
                      type="button"
                      className="pc-save"
                      aria-pressed={isSaved}
                      aria-label={
                        isSaved ? `Unsave ${p.name}` : `Save ${p.name}`
                      }
                      title={isSaved ? "Saved" : "Save runner"}
                      onClick={() => toggleSave(p)}
                    >
                      <Icon name="bookmark" />
                    </button>
                    <div className="pc-who">
                      <h3 className="pc-name">
                        {p.name}
                        {p.adminVerified && (
                          <span className="pc-verified" title="Admin approved">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <circle cx="12" cy="12" r="9" />
                              <path d="M8 12.3l2.6 2.6L16 9.5" />
                            </svg>
                            <span className="sr-only">Admin approved</span>
                          </span>
                        )}
                      </h3>
                      <span className="pc-where">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
                          <circle cx="12" cy="10" r="2.3" />
                        </svg>
                        {p.area}
                      </span>
                    </div>
                  </div>

                  <div className="pc-body">
                    <p className={`pc-status${p.isAvailable ? " on" : ""}`}>
                      <i aria-hidden="true" />
                      {p.isAvailable ? "Online now" : "Offline"}
                    </p>
                    <div className="pc-tags">
                      <span className="pc-tag">{p.serviceType}</span>
                      {isExpress && (
                        <span className="pc-tag is-express">
                          <Icon name="bolt" />
                          Express
                        </span>
                      )}
                    </div>
                    <dl className="pc-stats">
                      <div>
                        <dd className="num">{p.completedCount}</dd>
                        <dt>Errands</dt>
                      </div>
                      {isExpress && (
                        <div>
                          <dd className="num">
                            {p.expressFee != null
                              ? fmt.kes(p.expressFee)
                              : "Yes"}
                          </dd>
                          <dt>Express</dt>
                        </div>
                      )}
                      <div>
                        <dd className="num">{fmt.kes(p.price)}</dd>
                        <dt>Standard fee</dt>
                      </div>
                    </dl>
                    <div className="pc-actions">
                      <button
                        type="button"
                        className="btn pc-btn"
                        aria-label={`View profile of ${p.name}`}
                        onClick={() => navigate(`/providers/${p.userId}`)}
                      >
                        View profile
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary pc-btn"
                        aria-label={`Choose ${p.name}`}
                        onClick={() => request(p)}
                      >
                        Choose
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="card pv-list-card">
            <table className="pv-table">
              <thead>
                <tr>
                  <th scope="col">Provider</th>
                  <th scope="col">Area</th>
                  <th scope="col">Rating</th>
                  <th scope="col">Errands</th>
                  <th scope="col">From</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.userId} className={p.isAvailable ? "" : "is-off"}>
                    <th scope="row">
                      <span className="pv-ava sm" aria-hidden="true">
                        <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                        {p.isAvailable && <span className="pv-dot" />}
                      </span>
                      <span className="pv-row-who">
                        <b>
                          {p.name}
                          {p.adminVerified && (
                            <span
                              className="pv-verified"
                              title="Admin approved"
                            >
                              <Icon name="shield" />
                            </span>
                          )}
                        </b>
                        <small>
                          {p.serviceType} ·{" "}
                          {p.isAvailable ? "Online" : "Offline"}
                          {p.expressEligible && p.acceptsExpress
                            ? " · Express"
                            : ""}
                        </small>
                      </span>
                    </th>
                    <td>{p.area}</td>
                    <td>
                      {p.ratingCount ? (
                        <>
                          <span className="pv-star" aria-hidden="true">
                            ★
                          </span>
                          {p.rating.toFixed(1)} <small>({p.ratingCount})</small>
                        </>
                      ) : (
                        <span className="pv-new">New</span>
                      )}
                    </td>
                    <td className="num">{p.completedCount}</td>
                    <td className="num">{fmt.kes(p.price)}</td>
                    <td className="pv-row-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => navigate(`/providers/${p.userId}`)}
                      >
                        Profile
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => request(p)}
                      >
                        Request
                      </button>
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
};
