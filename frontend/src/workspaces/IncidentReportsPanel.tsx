/* Incident reports the signed-in person filed (customer about a runner, or runner about a
   customer). One calm row per report; tapping a row opens what was sent, the 3 steps and
   what happens next. The reporter sees the outcome, never the penalty given. */
import React, { useEffect, useRef, useState } from 'react';
import type { Report } from '../types';
import {
  REPORTER_STATUS,
  categoryLabel,
  firstName,
  isReportLate,
  reportAboutName,
  reportDueMs,
  reportTitle,
} from './incidentReports';
import './incidentReports.css';

const TZ = 'Africa/Nairobi';
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: TZ });
const whenFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TZ,
});
const when = (iso: string | number) => whenFmt.format(new Date(iso)).replace(' am', ' AM').replace(' pm', ' PM');
const serviceText = (r: Report) =>
  r.errand ? `${r.errand.serviceType.charAt(0).toUpperCase()}${r.errand.serviceType.slice(1)} · ${r.errand.area}` : 'Errand';

type View = 'all' | 'waiting' | 'decided';
const PAGE = 6;

export interface IncidentReportsPanelProps {
  role: 'customer' | 'provider';
  reports: Report[];
  onNavigate: (path: string) => void;
  /** Scroll here and open the newest decided report (from the bell). */
  focus?: boolean;
}

export const IncidentReportsPanel: React.FC<IncidentReportsPanelProps> = ({ role, reports, onNavigate, focus }) => {
  const [view, setView] = useState<View>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const ref = useRef<HTMLElement>(null);

  const sorted = reports.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const waiting = sorted.filter((r) => r.status === 'open');
  const decided = sorted.filter((r) => r.status !== 'open');
  const list = view === 'waiting' ? waiting : view === 'decided' ? decided : sorted;

  useEffect(() => {
    if (!focus) return;
    const latest = reports
      .filter((r) => r.status !== 'open' && r.reviewedAt)
      .sort((a, b) => Date.parse(b.reviewedAt!) - Date.parse(a.reviewedAt!))[0];
    if (latest) setOpenId(latest.id);
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus, reports]);

  const isCustomer = role === 'customer';
  const title = isCustomer ? 'Your incident reports' : 'Reports you filed';
  const sub = isCustomer
    ? 'Formal complaints about a runner. The team decides within 48 hours.'
    : 'Problems you reported about a customer. The team decides within 48 hours.';

  return (
    <section className="card sd-tickets ir-panel" id="incident-reports" ref={ref} aria-labelledby="h-incident-reports">
      <div className="sd-tickets-head">
        <div>
          <h2 id="h-incident-reports">{title}</h2>
          <p className="sd-sub">{sub}</p>
        </div>
        <span className="count" aria-label={`${waiting.length} waiting for a decision`}>
          {waiting.length}
        </span>
      </div>

      {sorted.length > 0 && (
        <div className="seg sd-seg ir-seg" role="group" aria-label="Filter reports">
          {(
            [
              ['all', 'All', sorted.length],
              ['waiting', 'Waiting', waiting.length],
              ['decided', 'Decided', decided.length],
            ] as const
          ).map(([val, label, n]) => (
            <button
              key={val}
              type="button"
              aria-pressed={view === val}
              onClick={() => {
                setView(val);
                setShown(PAGE);
              }}
            >
              {label}
              <span className="seg-count">{n}</span>
            </button>
          ))}
        </div>
      )}

      {list.length > 0 ? (
        <ul className="sd-list ir-list">
          {list.slice(0, shown).map((r) => {
            const st = REPORTER_STATUS[r.status] || REPORTER_STATUS.open;
            const about = reportAboutName(r);
            const cat = categoryLabel(r.category);
            const isOpen = openId === r.id;
            const late = isReportLate(r);
            const dueMs = reportDueMs(r);
            const panelId = `ir-detail-${r.id}`;
            return (
              <li key={r.id} className={isOpen ? 'is-open' : undefined}>
                <button
                  type="button"
                  className="ir-row"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenId(isOpen ? null : r.id)}
                >
                  <span className="ir-copy">
                    <strong>{reportTitle(r)}</strong>
                    <small>
                      {about} · {serviceText(r)}
                    </small>
                  </span>
                  <span className={`ir-state is-${st.tone}`}>
                    <i aria-hidden="true" />
                    {st.label}
                  </span>
                  <span className="ir-date">{dayFmt.format(new Date(r.createdAt))}</span>
                  <span className="ir-chev" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </span>
                </button>

                {isOpen && (
                  <div className="ir-detail" id={panelId}>
                    <p className="ir-meta">
                      Filed {when(r.createdAt)} · Errand: {serviceText(r)}
                      {cat ? ` · ${cat}` : ''}
                    </p>
                    <blockquote className="ir-quote">“{r.reason}”</blockquote>

                    <ol className="ir-steps" aria-label="Progress">
                      <li className="is-done">
                        <b>1. Sent</b>
                      </li>
                      <li className={r.status === 'open' ? 'is-now' : 'is-done'}>
                        <b>2. Being reviewed</b>
                        {r.status === 'open' && (
                          <span>{late ? 'Running late. Still with the team' : `by ${when(dueMs)}`}</span>
                        )}
                      </li>
                      <li className={r.status === 'open' ? '' : r.status === 'upheld' ? 'is-done' : 'is-done is-quiet'}>
                        <b>3. Decision</b>
                        {r.status !== 'open' && (
                          <span>
                            {st.label}
                            {r.reviewedAt ? ` · ${dayFmt.format(new Date(r.reviewedAt))}` : ''}
                          </span>
                        )}
                      </li>
                    </ol>

                    <p className="ir-next">
                      {r.status === 'open' ? (
                        <>
                          <b>What happens next:</b> we'll tell you here and in your bell when it's decided.
                          {isCustomer ? '' : ` ${firstName(about)} isn't told who reported them.`}
                        </>
                      ) : r.status === 'upheld' ? (
                        <>
                          <b>The team took action</b> on this report. What was done stays private. Thank you for telling us.
                        </>
                      ) : (
                        <>
                          <b>The team looked into it</b> and didn't find enough to act on. If it happens again, report
                          it again or message support.
                        </>
                      )}
                    </p>

                    <div className="ir-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onNavigate(isCustomer ? `/errands/${r.errandId}` : `/provider/jobs/${r.errandId}`)}
                      >
                        Open errand
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="note sd-note">
          {sorted.length > 0
            ? view === 'waiting'
              ? 'Nothing waiting. Every report you filed has a decision.'
              : 'No decisions yet.'
            : isCustomer
              ? "No reports yet. If something goes wrong on an errand, open it and tap Report issue. You can report while it's underway and up to 7 days after it's confirmed."
              : 'No reports yet. You can report a customer from the job page, from Accept until 7 days after the errand is confirmed.'}
        </p>
      )}

      {list.length > shown && (
        <div className="sd-foot">
          <span>
            Showing {shown} of {list.length}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setShown((n) => n + PAGE)}>
            Show more
          </button>
        </div>
      )}
    </section>
  );
};

export default IncidentReportsPanel;
