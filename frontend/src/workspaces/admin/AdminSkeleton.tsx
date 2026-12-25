/**
 * Loading placeholders shaped like the redesigned admin pages (big title over a rule, figure tiles,
 * white cards, tables), so a page keeps the same layout while its data loads.
 */
import type { CSSProperties } from 'react';
import { ArHead } from './adminUi';

export type AdminSkeletonKind = 'overview' | 'finance' | 'list' | 'detail';

const Sk = ({ w = '100%', h = 14, r, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) => (
  <span className="ar-sk" style={{ width: w, height: h, borderRadius: r, ...style }} />
);

const Tiles = ({ tall = false }: { tall?: boolean }) => (
  <div className="ar-sk-tiles">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="ar-sk-tile">
        {!tall && <Sk w={38} h={38} r={12} />}
        <Sk w="55%" h={tall ? 14 : 30} />
        <Sk w={tall ? '60%' : '70%'} h={tall ? 28 : 14} />
        <Sk w="45%" h={12} />
      </div>
    ))}
  </div>
);

const Rows = ({ n = 6 }: { n?: number }) => (
  <div className="ar-sk-rows">
    <Sk h={38} r={10} />
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="ar-sk-row">
        <Sk w={34} h={34} r={99} />
        <Sk w="28%" h={14} />
        <Sk w="16%" h={14} />
        <Sk w="12%" h={22} r={99} />
        <Sk w="10%" h={14} style={{ marginLeft: 'auto' }} />
      </div>
    ))}
  </div>
);

const Chart = ({ h = 240 }: { h?: number }) => (
  <div className="ar-sk-chart" style={{ height: h }}>
    {[46, 72, 58, 88, 40, 66, 80, 54].map((v, i) => (
      <Sk key={i} h={undefined} r={6} style={{ height: `${v}%` }} />
    ))}
  </div>
);

export function AdminSkeleton({ kind, title }: { kind: AdminSkeletonKind; title: string }) {
  return (
    <div className="ar-page ar-sk-page" role="status" aria-busy="true" aria-live="polite">
      <span className="ar-sk-sr">Loading {title}…</span>
      <ArHead
        title={kind === 'detail' ? <span className="ar-sk-title"><Sk w={120} h={12} /><Sk w={280} h={28} /></span> : title}
        note={kind === 'detail' ? undefined : <Sk w="min(420px, 70%)" h={14} />}
      >
        {kind === 'list' && <Sk w={300} h={44} r={12} />}
        {kind === 'finance' && <Sk w={120} h={40} r={99} />}
        {kind === 'detail' && <Sk w={150} h={40} r={12} />}
      </ArHead>

      {kind === 'overview' && (
        <>
          <Tiles />
          <div className="ar-sk-grid g-chart">
            <div className="ar-sk-card"><Sk w="40%" h={18} /><Chart /></div>
            <div className="ar-sk-card"><Sk w="50%" h={18} /><Rows n={4} /></div>
          </div>
          <div className="ar-sk-card"><Sk w="30%" h={18} /><Rows n={5} /></div>
        </>
      )}

      {kind === 'finance' && (
        <>
          <Tiles tall />
          <div className="ar-sk-grid g-chart">
            <div className="ar-sk-card"><Sk w="40%" h={18} /><Chart h={230} /></div>
            <div className="ar-sk-card"><Sk w="45%" h={18} /><Rows n={3} /></div>
          </div>
          <div className="ar-sk-card"><Sk w="30%" h={18} /><Rows n={6} /></div>
        </>
      )}

      {kind === 'list' && (
        <>
          <div className="ar-sk-chips">{[64, 88, 76, 92].map((w, i) => <Sk key={i} w={w} h={34} r={99} />)}</div>
          <div className="ar-sk-card"><Rows n={8} /></div>
        </>
      )}

      {kind === 'detail' && (
        <div className="ar-sk-grid g-detail">
          <div className="ar-sk-col">
            <div className="ar-sk-card">
              <div className="ar-sk-row"><Sk w={48} h={48} r={14} /><Sk w="45%" h={20} /><Sk w={110} h={24} r={99} style={{ marginLeft: 'auto' }} /></div>
              <Sk h={14} /><Sk w="80%" h={14} /><Sk w="60%" h={14} />
            </div>
            <div className="ar-sk-card"><Sk w="30%" h={18} /><Rows n={4} /></div>
          </div>
          <div className="ar-sk-col">
            <div className="ar-sk-card"><Sk w="40%" h={18} />{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ar-sk-row"><Sk w={14} h={14} r={99} /><Sk w="60%" h={14} /></div>)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
