import React, { useRef } from 'react';
import type { AdminIdCheck } from '../types';
import { AvatarContent, Icon, timeAgo } from './workspaceCore';

/** Reasons offered when asking a runner to send their ID again (an optional note is added after). */
export const ID_REUPLOAD_REASONS = [
  { id: 'blurry', label: 'A photo is blurry or too dark.' },
  { id: 'cut', label: 'Part of the ID is cut off.' },
  { id: 'selfie', label: "The selfie doesn't clearly show your face and the ID." },
  { id: 'number', label: "The ID number doesn't match the photo." },
  { id: 'name', label: "The name on the ID doesn't match your account." },
  { id: 'other', label: 'Something else (explain in the note).' },
] as const;

const typeLabel = (t: AdminIdCheck['idType']) => (t === 'passport' ? 'Passport' : 'National ID');

/**
 * "ID checks" card on /admin/verification (above the Express verification queue):
 * every new runner waiting for an ID review, with the photos, the number and the two decisions.
 */
export const AdminIdChecks: React.FC<{
  checks: AdminIdCheck[];
  busyKey: string | null;
  onApprove: (c: AdminIdCheck) => void;
  onReupload: (c: AdminIdCheck) => void;
  /** Photo links expire after 10 minutes; called (at most once a minute) when one fails to load. */
  onPhotosExpired: () => void;
}> = ({ checks, busyKey, onApprove, onReupload, onPhotosExpired }) => {
  const lastRefresh = useRef(0);
  const photoFailed = () => {
    if (Date.now() - lastRefresh.current < 60_000) return;
    lastRefresh.current = Date.now();
    onPhotosExpired();
  };

  return (
    <section className="card idq" aria-labelledby="h-idq" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <div>
          <h2 id="h-idq">ID checks</h2>
          <p className="sub">New runners waiting for their ID to be approved</p>
        </div>
        <span className="count">{checks.length}</span>
      </div>

      {checks.length === 0 ? (
        <div className="page-empty">
          <div className="state">
            <span className="state-icon">
              <Icon name="check" />
            </span>
            <div>
              <strong>No IDs waiting</strong>
              <p>New runners appear here after they send their ID.</p>
            </div>
          </div>
        </div>
      ) : (
        checks.map((c) => {
          const photos: Array<{ key: string; label: string; url: string | null }> = [
            { key: 'front', label: c.idType === 'passport' ? 'Passport photo page' : 'Front of ID', url: c.photos.front },
            ...(c.idType === 'national_id' ? [{ key: 'back', label: 'Back of ID', url: c.photos.back }] : []),
            { key: 'selfie', label: 'Selfie with ID', url: c.photos.selfie },
          ];
          const busy = busyKey === `idc-${c.userId}`;
          return (
            <article key={c.userId} className="idq-row" aria-label={`ID check for ${c.name}`}>
              <div className="idq-top">
                <div className="desk-person">
                  <span className="request-avatar" aria-hidden="true">
                    <AvatarContent name={c.name} avatarUrl={null} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <strong>{c.name}</strong>
                    <p className="num">
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ''}
                    </p>
                  </div>
                </div>
                <div className="idq-tags">
                  {c.resubmitted && <span className="idq-tag">Sent again</span>}
                  <span className="idq-when">Sent {timeAgo(c.submittedAt)}</span>
                </div>
              </div>

              {c.sameNumberOn.length > 0 && (
                <p className="idq-warn" role="note">
                  <Icon name="alert" />
                  Same ID number on another account: {c.sameNumberOn.map((o) => o.name).join(', ')}
                </p>
              )}
              {c.resubmitted && c.previousReason && (
                <p className="idq-prev">
                  <b>Last time you asked:</b> {c.previousReason}
                </p>
              )}

              <div className="idq-photos" style={{ gridTemplateColumns: `repeat(${photos.length}, minmax(0, 1fr))` }}>
                {photos.map((p) => (
                  <figure key={p.key} className="idq-photo">
                    {p.url ? (
                      <a href={p.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${p.label} full size`}>
                        <img src={p.url} alt={`${p.label} of ${c.name}`} loading="lazy" onError={photoFailed} />
                      </a>
                    ) : (
                      <span className="idq-missing">Photo unavailable</span>
                    )}
                    <figcaption>
                      {p.label}
                      {p.url && (
                        <>
                          {' · '}
                          <a href={p.url} target="_blank" rel="noreferrer noopener">
                            Open full size
                          </a>
                        </>
                      )}
                    </figcaption>
                  </figure>
                ))}
              </div>

              <div className="idq-facts">
                <div>
                  <span className="idq-k">ID type · number</span>
                  <b className="num">
                    {typeLabel(c.idType)} · {c.idNumber}
                  </b>
                </div>
                <div>
                  <span className="idq-k">Check</span>
                  <span>Name matches · Face matches the selfie · Number readable</span>
                </div>
              </div>

              <div className="desk-actions idq-actions">
                <button type="button" className="btn btn-ghost-danger" disabled={busy} onClick={() => onReupload(c)}>
                  Ask to re-upload
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onApprove(c)}>
                  Approve runner
                </button>
              </div>
            </article>
          );
        })
      )}
    </section>
  );
};
