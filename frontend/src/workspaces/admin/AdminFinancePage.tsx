/**
 * Admin Finance page, laid out from the user's Finance mockup (Finance.png):
 * summary line, four figure cards, Weekly ledger (bars / table) beside Needs action,
 * Runner balances (tabs, search, 8 per page) and M-Pesa payment attempts (tabs, search, 6 per page).
 * Real data only; every colour comes from the active theme.
 */
import { useMemo, useRef, useState } from 'react';
import { csvCell, downloadTextFile } from '../workspaceCore';
import type { CommissionPayment, WeeklyCommissionPoint } from '../../types';
import { ArHead, Chips, SearchBox, Tag, kes, type Tone } from './adminUi';

const MS_DAY = 86_400_000;
const BAL_PAGE = 8;
const PAY_PAGE = 6;

export interface FinanceRunnerRow {
  id: string;
  name: string;
  service: string;
  area: string;
  owedKes: number;
  isBlocked: boolean;
  lastPaymentAt: string | null;
  lastPaymentKes: number;
}

type BalTab = 'all' | 'blocked' | 'near';
type PayTab = 'all' | 'failed' | 'success' | 'cancelled';

const dayFmt = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
const dayTimeFmt = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Nairobi',
});
const PAY_WORD: Record<string, [Tone, string]> = {
  success: ['ok', 'Paid'],
  failed: ['bad', 'Failed'],
  cancelled: ['warn', 'Cancelled'],
  pending: ['mute', 'Pending'],
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Pager({ page, size, total, note, onPage }: { page: number; size: number; total: number; note: string; onPage: (p: number) => void }) {
  const from = total ? page * size + 1 : 0;
  const to = Math.min(total, (page + 1) * size);
  return (
    <div className="ar-fin-pager">
      <span>{from}–{to} of {total.toLocaleString('en-KE')}, {note}</span>
      <div>
        <button type="button" className="ar-fin-btn" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
        <button type="button" className="ar-fin-btn" disabled={to >= total} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

function Ledger({ data }: { data: WeeklyCommissionPoint[] }) {
  const [asTable, setAsTable] = useState(false);
  const hasSettled = data.some((d) => typeof d.settled === 'number');
  const max = Math.max(1, ...data.map((d) => Math.max(d.amount, d.settled ?? 0)));
  const step = max <= 500 ? 100 : max <= 1000 ? 250 : max <= 2500 ? 500 : max <= 5000 ? 1000 : Math.ceil(max / 4000) * 1000;
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => top - i * step);
  return (
    <section className="ar-fin-card ar-fin-ledger" aria-labelledby="fin-ledger-h">
      <div className="ar-fin-card-h">
        <h2 id="fin-ledger-h">Weekly ledger (KES)</h2>
        <button type="button" className="ar-fin-soft" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? 'View as chart' : 'View as table'}
        </button>
      </div>
      <div className="ar-fin-legend">
        <span><i className="a" />Accrued</span>
        {hasSettled && <span><i className="s" />Settled</span>}
      </div>
      {asTable ? (
        <div className="ar-tw">
          <table className="ar-table plain">
            <thead><tr><th>Week starting</th><th className="r">Accrued</th>{hasSettled && <th className="r">Settled</th>}</tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.weekLabel}><td>{d.weekLabel}</td><td className="r">{kes(d.amount)}</td>{hasSettled && <td className="r">{kes(d.settled ?? 0)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ar-fin-chart" role="img" aria-label="Commission accrued and settled per week, last 8 weeks">
          <div className="ar-fin-grid">
            {ticks.map((t) => (
              <div key={t} className="ar-fin-gl"><span>{t.toLocaleString('en-KE')}</span></div>
            ))}
          </div>
          <div className="ar-fin-bars">
            {data.map((d) => (
              <div key={d.weekLabel} className="ar-fin-wk" title={`Week of ${d.weekLabel}: accrued ${kes(d.amount)}${hasSettled ? `, settled ${kes(d.settled ?? 0)}` : ''}`}>
                <div className="ar-fin-pair">
                  <i className="a" style={{ height: `${(d.amount / top) * 100}%` }} />
                  {hasSettled && <i className="s" style={{ height: `${((d.settled ?? 0) / top) * 100}%` }} />}
                </div>
                <small>{d.weekLabel}</small>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function AdminFinancePage({
  runners, payments, weekly, totalOwed, totalCollected, warnKes, blockKes, runnerName, onOpenRunner,
}: {
  runners: FinanceRunnerRow[];
  payments: CommissionPayment[];
  weekly: WeeklyCommissionPoint[];
  totalOwed: number;
  totalCollected: number;
  warnKes: number;
  blockKes: number;
  runnerName: (p: CommissionPayment) => string;
  onOpenRunner: (id: string) => void;
}) {
  const [balTab, setBalTab] = useState<BalTab>('all');
  const [balQ, setBalQ] = useState('');
  const [balPage, setBalPage] = useState(0);
  const [payTab, setPayTab] = useState<PayTab>('all');
  const [payQ, setPayQ] = useState('');
  const [payPage, setPayPage] = useState(0);
  const balRef = useRef<HTMLElement>(null);
  const payRef = useRef<HTMLElement>(null);

  const blockedOf = (r: FinanceRunnerRow) => r.isBlocked || r.owedKes >= blockKes;
  const nearOf = (r: FinanceRunnerRow) => !blockedOf(r) && r.owedKes >= warnKes;

  const sortedRunners = useMemo(() => runners.slice().sort((a, b) => b.owedKes - a.owedKes || a.name.localeCompare(b.name)), [runners]);
  const sortedPays = useMemo(() => payments.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [payments]);

  const now = Date.now();
  const inWeek = (iso: string) => now - Date.parse(iso) < 7 * MS_DAY;
  const blocked = sortedRunners.filter(blockedOf);
  const near = sortedRunners.filter(nearOf);
  const owing = sortedRunners.filter((r) => r.owedKes > 0);
  const failedWeek = sortedPays.filter((p) => p.status === 'failed' && inWeek(p.createdAt));
  const settledWeek = sortedPays.filter((p) => p.status === 'success' && inWeek(p.completedAt || p.createdAt));
  const settledWeekKes = settledWeek.reduce((s, p) => s + p.amount, 0);

  const summary =
    blocked.length || failedWeek.length
      ? `${plural(blocked.length, 'listing is', 'listings are')} blocked and ${plural(failedWeek.length, 'payment', 'payments')} failed this week.`
      : 'No blocked listings and no failed payments this week.';

  const bq = balQ.trim().toLowerCase();
  const balList = sortedRunners
    .filter((r) => (balTab === 'blocked' ? blockedOf(r) : balTab === 'near' ? nearOf(r) : true))
    .filter((r) => !bq || [r.name, r.service, r.area].join(' ').toLowerCase().includes(bq));
  const balShown = balList.slice(balPage * BAL_PAGE, (balPage + 1) * BAL_PAGE);

  const pq = payQ.trim().toLowerCase();
  const payCount = (s: PayTab) => (s === 'all' ? sortedPays.length : sortedPays.filter((p) => p.status === s).length);
  const payList = sortedPays
    .filter((p) => payTab === 'all' || p.status === payTab)
    .filter((p) => !pq || [runnerName(p), p.mpesaReceipt, p.checkoutRequestId].join(' ').toLowerCase().includes(pq));
  const payShown = payList.slice(payPage * PAY_PAGE, (payPage + 1) * PAY_PAGE);

  const showBalances = (t: BalTab) => {
    setBalTab(t); setBalQ(''); setBalPage(0);
    requestAnimationFrame(() => balRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const showFailed = () => {
    setPayTab('failed'); setPayQ(''); setPayPage(0);
    requestAnimationFrame(() => payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const exportBalances = () => {
    const csv = [
      'Runner,Service,Area,Standing,Owed KES,Last payment,Last payment KES',
      ...sortedRunners.map((r) =>
        [r.name, r.service, r.area, blockedOf(r) ? 'Blocked' : nearOf(r) ? 'Near limit' : r.owedKes > 0 ? 'Within limit' : 'Clear',
          r.owedKes, r.lastPaymentAt ? dayFmt.format(new Date(r.lastPaymentAt)) : '', r.lastPaymentKes].map(csvCell).join(','),
      ),
    ].join('\n');
    downloadTextFile('nyeri-runner-balances.csv', csv, 'text/csv;charset=utf-8');
  };
  const exportPayments = () => {
    const csv = [
      'Result,Runner,Date,Reference,Amount KES,Phone',
      ...sortedPays.map((p) =>
        [PAY_WORD[p.status]?.[1] ?? p.status, runnerName(p), dayTimeFmt.format(new Date(p.createdAt)), p.mpesaReceipt || '', p.amount, p.phone]
          .map(csvCell).join(','),
      ),
    ].join('\n');
    downloadTextFile('nyeri-mpesa-payments.csv', csv, 'text/csv;charset=utf-8');
  };

  const actions: { n: number; title: string; sub: string; go: () => void }[] = [
    { n: blocked.length, title: plural(blocked.length, 'listing blocked', 'listings blocked'), sub: `At or over ${kes(blockKes)}`, go: () => showBalances('blocked') },
    { n: failedWeek.length, title: plural(failedWeek.length, 'failed payment', 'failed payments'), sub: 'In the last 7 days', go: showFailed },
    { n: near.length, title: `${near.length} near the limit`, sub: `${kes(warnKes)} to ${(blockKes - 1).toLocaleString('en-KE')}`, go: () => showBalances('near') },
  ];
  const openActions = actions.filter((a) => a.n > 0);

  return (
    <div className="ar-page ar-fin">
      <ArHead title="Finance" note={summary}>
        <button type="button" className="ar-fin-primary" onClick={exportBalances}>Export CSV</button>
      </ArHead>

      <div className="ar-fin-kpis" role="group" aria-label="Finance summary">
        <div className="ar-fin-kpi k-owed">
          <span>Outstanding</span>
          <b>{kes(totalOwed)}</b>
          <small>{plural(owing.length, 'runner owing', 'runners owing')}</small>
        </div>
        <div className="ar-fin-kpi k-paid">
          <span>Collected in total</span>
          <b>{kes(totalCollected)}</b>
          <small>M-Pesa confirmed</small>
        </div>
        <div className={`ar-fin-kpi k-block${blocked.length ? ' is-bad' : ''}`}>
          <span>Blocked listings</span>
          <b>{blocked.length}</b>
          <small>{near.length} near the {kes(blockKes)} limit</small>
        </div>
        <div className="ar-fin-kpi k-week">
          <span>Settled this week</span>
          <b>{kes(settledWeekKes)}</b>
          <small>{plural(settledWeek.length, 'payment', 'payments')}</small>
        </div>
      </div>

      <div className="ar-fin-row">
        <Ledger data={weekly} />
        <section className="ar-fin-card ar-fin-act" aria-labelledby="fin-act-h">
          <div className="ar-fin-card-h"><h2 id="fin-act-h">Needs action</h2></div>
          {openActions.length ? (
            <ul>
              {openActions.map((a) => (
                <li key={a.title}>
                  <span><b>{a.title}</b><small>{a.sub}</small></span>
                  <button type="button" className="ar-fin-soft" onClick={a.go}>Show</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ar-fin-calm">Nothing needs action. No blocked listings, failed payments or runners near the limit.</p>
          )}
        </section>
      </div>

      <section ref={balRef} className="ar-fin-card" aria-labelledby="fin-bal-h">
        <div className="ar-fin-card-h">
          <h2 id="fin-bal-h">Runner balances</h2>
          <button type="button" className="ar-fin-btn" onClick={exportBalances}>Export CSV</button>
        </div>
        <div className="ar-fin-tools">
          <Chips id="fin-bal" label="Filter runner balances" value={balTab} onChange={(v) => { setBalTab(v); setBalPage(0); }}
            items={[['all', 'All', sortedRunners.length], ['blocked', 'Blocked', blocked.length], ['near', 'Near limit', near.length]]} />
          <label className="ar-fin-search">
            <span>Search runner</span>
            <SearchBox value={balQ} onChange={(v) => { setBalQ(v); setBalPage(0); }} placeholder="Runner name, service or area" />
          </label>
        </div>
        <div className="ar-tw">
          <table className="ar-table ar-fin-table ar-stack">
            <thead><tr><th>Runner</th><th>Service</th><th>Standing</th><th>Last payment</th><th className="r">Owed</th></tr></thead>
            <tbody>
              {balShown.map((r) => {
                const b = blockedOf(r);
                const n = nearOf(r);
                return (
                  <tr key={r.id}>
                    <td className="ar-cell-main">
                      <a href={`/admin/providers/${r.id}`} className="ar-fin-name" onClick={(e) => { e.preventDefault(); onOpenRunner(r.id); }}>{r.name}</a>
                    </td>
                    <td data-label="Service">{r.service || '–'}</td>
                    <td data-label="Standing">
                      <Tag tone={b ? 'bad' : n ? 'warn' : r.owedKes > 0 ? 'ok' : 'mute'}>{b ? 'Blocked' : n ? 'Near limit' : r.owedKes > 0 ? 'Within limit' : 'Clear'}</Tag>
                    </td>
                    <td data-label="Last payment">{r.lastPaymentAt ? dayFmt.format(new Date(r.lastPaymentAt)) : <span className="ar-fin-dim">None yet</span>}</td>
                    <td className="r ar-fin-amt" data-label="Owed">{kes(r.owedKes)}</td>
                  </tr>
                );
              })}
              {!balShown.length && <tr><td colSpan={5} className="ar-empty-c">No runners match.</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={balPage} size={BAL_PAGE} total={balList.length} note="highest balance first" onPage={setBalPage} />
      </section>

      <section ref={payRef} className="ar-fin-card" aria-labelledby="fin-pay-h">
        <div className="ar-fin-card-h">
          <h2 id="fin-pay-h">M-Pesa payment attempts</h2>
          <button type="button" className="ar-fin-btn" onClick={exportPayments}>Export CSV</button>
        </div>
        <div className="ar-fin-tools">
          <Chips id="fin-pay" label="Filter payment attempts" value={payTab} onChange={(v) => { setPayTab(v); setPayPage(0); }}
            items={[['all', 'All', payCount('all')], ['failed', 'Failed', payCount('failed')], ['success', 'Paid', payCount('success')], ['cancelled', 'Cancelled', payCount('cancelled')]]} />
          <label className="ar-fin-search">
            <span>Search runner or reference</span>
            <SearchBox value={payQ} onChange={(v) => { setPayQ(v); setPayPage(0); }} placeholder="Runner name or M-Pesa reference" />
          </label>
        </div>
        <div className="ar-tw">
          <table className="ar-table ar-fin-table ar-stack">
            <thead><tr><th>Result</th><th>Runner</th><th>Date</th><th>Reference</th><th className="r">Amount</th></tr></thead>
            <tbody>
              {payShown.map((p) => {
                const [tone, word] = PAY_WORD[p.status] ?? ['mute', p.status];
                return (
                  <tr key={p.id}>
                    <td className="ar-cell-main"><Tag tone={tone}>{word}</Tag></td>
                    <td data-label="Runner">
                      <a href={`/admin/providers/${p.providerId}`} className="ar-fin-plain" onClick={(e) => { e.preventDefault(); onOpenRunner(p.providerId); }}>{runnerName(p)}</a>
                    </td>
                    <td data-label="Date">{dayTimeFmt.format(new Date(p.createdAt))}</td>
                    <td data-label="Reference">{p.mpesaReceipt || <span className="ar-fin-dim">No reference</span>}</td>
                    <td className="r ar-fin-amt" data-label="Amount">{kes(p.amount)}</td>
                  </tr>
                );
              })}
              {!payShown.length && <tr><td colSpan={5} className="ar-empty-c">{sortedPays.length ? 'No payment attempts match.' : 'No payment attempts recorded yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={payPage} size={PAY_PAGE} total={payList.length} note="newest first" onPage={setPayPage} />
      </section>
    </div>
  );
}
