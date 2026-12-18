import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { incidentsApi, servicesApi } from '../api/resources.js';
import { SeverityBadge, SourceBadge, StatusBadge } from '../components/Badges.jsx';
import { Button } from '../components/Button.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { EmptyState, LoadError } from '../components/States.jsx';
import { useApi } from '../hooks/useApi.js';
import { timeAgo } from '../lib/format.js';
import { incidentNumber, SEVERITIES, STATUSES } from '../lib/incidents.js';

const PAGE_SIZE = 20;
const FILTER_KEYS = ['status', 'severity', 'service', 'assignee', 'q'];

const selectClass =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:ring-2 focus:ring-slate-200';

// The search box only changes the URL when submitted, not on every key press.
function SearchBox({ initial, onSearch }) {
  const [text, setText] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text.trim());
      }}
      className="flex gap-2"
    >
      <input
        type="search"
        aria-label="Search titles"
        placeholder="Search titles…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className={`${selectClass} w-56`}
      />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}

export function IncidentsPage() {
  // Filters live in the URL (?status=open&page=2), so a filtered list can be bookmarked or
  // shared, and the browser's back button undoes a filter change.
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? '']));
  const page = Number(searchParams.get('page')) || 1;

  const incidents = useApi(
    () => incidentsApi.list({ ...filters, page, limit: PAGE_SIZE }),
    [searchParams.toString()],
    // Keep the current rows (dimmed) while a new filter loads, instead of a blank spinner.
    { keepPreviousData: true },
  );
  const services = useApi(() => servicesApi.list(), []);

  function setFilter(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page'); // a new filter starts again from page 1
    setSearchParams(next);
  }

  function goToPage(number) {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(number));
    setSearchParams(next);
  }

  const hasFilters = FILTER_KEYS.some((key) => filters[key]);
  const data = incidents.data;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Everything that has gone wrong, newest first."
        actions={
          <Link
            to="/incidents/new"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            Report incident
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {/* key: start fresh when the URL's search changes (e.g. the Back button). */}
        <SearchBox key={filters.q} initial={filters.q} onSearch={(q) => setFilter('q', q)} />
        <select
          aria-label="Status"
          value={filters.status}
          onChange={(event) => setFilter('status', event.target.value)}
          className={selectClass}
        >
          <option value="">All statuses</option>
          <option value="unresolved">Not resolved</option>
          {STATUSES.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Severity"
          value={filters.severity}
          onChange={(event) => setFilter('severity', event.target.value)}
          className={selectClass}
        >
          <option value="">All severities</option>
          {SEVERITIES.map((severity) => (
            <option key={severity.value} value={severity.value}>
              {severity.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Service"
          value={filters.service}
          onChange={(event) => setFilter('service', event.target.value)}
          className={selectClass}
        >
          <option value="">All services</option>
          {services.data?.items.map((service) => (
            <option key={service._id} value={service._id}>
              {service.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={filters.assignee === 'me'}
            onChange={(event) => setFilter('assignee', event.target.checked ? 'me' : '')}
          />
          Assigned to me
        </label>
        {hasFilters && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearchParams({});
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {incidents.loading && !data && <Spinner label="Loading incidents…" />}
      {incidents.error && <LoadError error={incidents.error} onRetry={incidents.reload} />}

      {data && data.items.length === 0 && (
        <EmptyState title={hasFilters ? 'No incidents match these filters' : 'No incidents yet'}>
          {hasFilters
            ? 'Try removing a filter.'
            : 'When something breaks, report it here, or let the health checks open one for you.'}
        </EmptyState>
      )}

      {data && data.items.length > 0 && (
        <div
          className={`overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm transition-opacity ${
            incidents.loading ? 'opacity-60' : ''
          }`}
        >
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Incident</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((incident) => (
                <tr key={incident._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/incidents/${incident._id}`} className="font-medium hover:underline">
                      <span className="mr-2 font-mono text-xs text-slate-400">
                        {incidentNumber(incident)}
                      </span>
                      {incident.title}
                    </Link>
                    <span className="ml-2">
                      <SourceBadge source={incident.source} />
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <SeverityBadge severity={incident.severity} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={incident.status} />
                  </td>
                  <td className="px-4 py-3">{incident.service?.name ?? 'Deleted service'}</td>
                  <td className="px-4 py-3">
                    {incident.assignee?.name ?? <span className="text-slate-400">Unassigned</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                    {timeAgo(incident.startedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > PAGE_SIZE && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {page} of {lastPage} · {data.total} incidents
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={page >= lastPage}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
