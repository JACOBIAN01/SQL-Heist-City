import { Link } from 'react-router';
import { consentIsCurrent, type ClassRecord } from '@heist/shared';
import { useLive } from '../api/classes';

/** What a class's room is doing, in a few words. */
export function roomLine(live: ReturnType<typeof useLive>['data']): string {
  if (!live) return 'Checking the room…';
  if (!live.connected) return 'Game server unreachable';
  if (live.status.state === 'live') return `Room open, ${live.status.players ?? 0} playing`;
  return 'Room closed';
}

/**
 * A class as a night card (Phase 50.2): the city at dusk while the room is closed, lit when it is
 * open. The one dark, game-flavoured surface in an otherwise quiet console.
 */
export function ClassCard({ record }: { record: ClassRecord }) {
  const live = useLive(record.id);
  const isLive = live.data?.status.state === 'live';
  const termsOk = consentIsCurrent(record.consent);
  const banks = record.banksOpen.length;
  return (
    <Link className="night-card" to={`/classes/${record.id}`} data-live={isLive}>
      <div className="night-sky" aria-hidden="true" />
      <div className="night-strip">
        {isLive && <span className="live-dot" aria-hidden="true" />}
        <span>{roomLine(live.data)}</span>
      </div>
      <div className="night-body">
        <h3>{record.name}</h3>
        <div className="night-meta">
          <span className="night-chip">
            Code <span className="join-code">{record.code}</span>
          </span>
          <span className="night-chip">
            {banks === 5 ? 'All 5 banks' : `${banks} bank${banks === 1 ? '' : 's'} open`}
          </span>
          {!termsOk && <span className="night-chip warn">Terms not accepted</span>}
          {record.locked && <span className="night-chip">Locked</span>}
        </div>
      </div>
    </Link>
  );
}
