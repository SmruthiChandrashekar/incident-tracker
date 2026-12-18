import { Link } from 'react-router';
import { statsApi } from '../api/resources.js';
import { useAuth } from '../auth/useAuth.js';
import { SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { Card } from '../components/Card.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { LoadError } from '../components/States.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDuration, timeAgo } from '../lib/format.js';
import { incidentNumber, SEVERITIES } from '../lib/incidents.js';

const SEVERITY_CARD = {
  SEV1: 'border-red-200 bg-red-50',
  SEV2: 'border-orange-200 bg-orange-50',
  SEV3: 'border-amber-200 bg-amber-50',
  SEV4: 'border-slate-200 bg-white',
};

function Stat({ label, value, detail }) {
  return (
    <Card>
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {detail && <p className="mt-1 text-sm text-slate-500">{detail}</p>}
    </Card>
  );
}

function IncidentLine({ incident }) {
  return (
    <Link
      to={`/incidents/${incident._id}`}
      className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-slate-50"
    >
      <SeverityBadge severity={incident.severity} />
      <span className="font-mono text-xs text-slate-400">{incidentNumber(incident)}</span>
      <span className="min-w-0 flex-1 truncate font-medium">{incident.title}</span>
      <StatusBadge status={incident.status} />
      <span className="text-xs whitespace-nowrap text-slate-500">
        {timeAgo(incident.startedAt)}
      </span>
    </Link>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const stats = useApi(() => statsApi.dashboard(), []);

  if (stats.error) return <LoadError error={stats.error} onRetry={stats.reload} />;
  if (!stats.data) return <Spinner label="Loading dashboard…" />;

  const { openBySeverity, myOpen, oldestUnresolved, timeToResolve, topServiceThisMonth } =
    stats.data;
  const totalOpen = Object.values(openBySeverity).reduce((sum, count) => sum + count, 0);

  return (
    <>
      <PageHeader
        title={`Hi, ${user.name.split(' ')[0]}`}
        description={
          totalOpen === 0
            ? 'Nothing is broken right now. 🎉'
            : `${totalOpen} unresolved incident${totalOpen === 1 ? '' : 's'}.`
        }
      />

      <h2 className="mb-2 text-sm font-medium text-slate-600">Open incidents by severity</h2>
      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {SEVERITIES.map(({ value, label }) => (
          <Link
            key={value}
            to={`/incidents?status=unresolved&severity=${value}`}
            className={`rounded-lg border p-4 shadow-sm hover:shadow ${SEVERITY_CARD[value]}`}
          >
            <p className="text-sm text-slate-600">{label}</p>
            <p className="mt-1 text-3xl font-semibold">{openBySeverity[value]}</p>
          </Link>
        ))}
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-3">
        <Stat
          label="Average time to resolve"
          value={formatDuration(timeToResolve.averageMs)}
          detail={
            timeToResolve.resolvedCount > 0
              ? `${timeToResolve.resolvedCount} resolved in the last 30 days`
              : 'Nothing resolved in the last 30 days'
          }
        />
        <Stat
          label="Most incidents this month"
          value={topServiceThisMonth?.service.name ?? '—'}
          detail={
            topServiceThisMonth
              ? `${topServiceThisMonth.count} incident${topServiceThisMonth.count === 1 ? '' : 's'}`
              : 'No incidents this month'
          }
        />
        <Card>
          <p className="text-xs uppercase tracking-wide text-slate-500">Oldest unresolved</p>
          {oldestUnresolved ? (
            <Link to={`/incidents/${oldestUnresolved._id}`} className="mt-1 block hover:underline">
              <span className="font-mono text-xs text-slate-400">
                {incidentNumber(oldestUnresolved)}
              </span>{' '}
              <span className="font-medium">{oldestUnresolved.title}</span>
              <span className="block text-sm text-slate-500">
                Opened {timeAgo(oldestUnresolved.startedAt)}
              </span>
            </Link>
          ) : (
            <p className="mt-1 text-2xl font-semibold">—</p>
          )}
        </Card>
      </div>

      <Card
        title={`Assigned to me (${myOpen.total})`}
        actions={
          myOpen.total > 0 && (
            <Link
              to="/incidents?status=unresolved&assignee=me"
              className="text-sm font-medium hover:underline"
            >
              See all
            </Link>
          )
        }
      >
        {myOpen.items.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing assigned to you. 👍</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {myOpen.items.map((incident) => (
              <IncidentLine key={incident._id} incident={incident} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
