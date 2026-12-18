import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { incidentsApi, usersApi } from '../api/resources.js';
import { Alert } from '../components/Alert.jsx';
import { SeverityBadge, SourceBadge, StatusBadge } from '../components/Badges.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { FormField } from '../components/FormField.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { LoadError } from '../components/States.jsx';
import { useApi } from '../hooks/useApi.js';
import { useAutoRefresh } from '../hooks/useAutoRefresh.js';
import { durationSince, formatDateTime, formatDuration, timeAgo } from '../lib/format.js';
import {
  incidentNumber,
  SEVERITIES,
  SOURCES,
  STATUS_TRANSITIONS,
  STATUSES,
  statusLabel,
} from '../lib/incidents.js';

// ---------- Status stepper: where the incident is in its life ----------

function StatusStepper({ status }) {
  const currentIndex = STATUSES.findIndex((step) => step.value === status);
  return (
    <ol className="flex flex-wrap gap-2 text-xs" aria-label="Status">
      {STATUSES.map((step, index) => {
        // Only the current step is highlighted: an incident can skip steps (investigating -> resolved),
        // so earlier steps aren't necessarily ones it went through.
        const state = index === currentIndex ? 'current' : 'other';
        return (
          <li
            key={step.value}
            aria-current={state === 'current' ? 'step' : undefined}
            className={`rounded-full px-3 py-1 font-medium ${
              state === 'current'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-50 text-slate-400 ring-1 ring-slate-200'
            }`}
          >
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- Status actions: move, resolve, reopen ----------

function StatusActions({ incident, onUpdated, onError }) {
  const [note, setNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [resolveForm, setResolveForm] = useState({ rootCause: '', resolution: '' });
  const [busy, setBusy] = useState(false);

  const nextStatuses = STATUS_TRANSITIONS[incident.status];
  const isResolved = incident.status === 'resolved';

  async function changeStatus(input) {
    setBusy(true);
    onError(null);
    try {
      const updated = await incidentsApi.changeStatus(incident._id, {
        ...input,
        note: note.trim() || undefined,
      });
      setNote('');
      setResolving(false);
      setResolveForm({ rootCause: '', resolution: '' });
      onUpdated(updated);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  if (resolving) {
    return (
      <Card title="Resolve this incident">
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            changeStatus({ status: 'resolved', ...resolveForm });
          }}
        >
          <FormField
            as="textarea"
            rows={2}
            label="Root cause"
            hint="What actually caused it? At least 10 characters."
            value={resolveForm.rootCause}
            onChange={(event) => setResolveForm({ ...resolveForm, rootCause: event.target.value })}
            required
          />
          <FormField
            as="textarea"
            rows={2}
            label="Resolution"
            hint="What fixed it? At least 10 characters."
            value={resolveForm.resolution}
            onChange={(event) => setResolveForm({ ...resolveForm, resolution: event.target.value })}
            required
          />
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>
              Mark as resolved
            </Button>
            <Button type="button" variant="secondary" onClick={() => setResolving(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    );
  }

  return (
    <Card title="Status">
      <div className="space-y-3">
        <StatusStepper status={incident.status} />
        <FormField
          label="Note with the change (optional)"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={isResolved ? 'Why are you reopening it?' : 'e.g. Rolled back the deploy'}
        />
        <div className="flex flex-wrap gap-2">
          {nextStatuses.map((next) =>
            next === 'resolved' ? (
              <Button key={next} onClick={() => setResolving(true)} disabled={busy}>
                Resolve…
              </Button>
            ) : (
              <Button
                key={next}
                variant={isResolved ? 'primary' : 'secondary'}
                loading={busy}
                onClick={() => changeStatus({ status: next })}
              >
                {isResolved ? 'Reopen' : `Move to ${statusLabel(next)}`}
              </Button>
            ),
          )}
        </div>
      </div>
    </Card>
  );
}

// ---------- Severity and assignee ----------

function DetailsEditor({ incident, users, onUpdated, onError }) {
  const current = { severity: incident.severity, assignee: incident.assignee?._id ?? '' };
  const [form, setForm] = useState(current);
  const [saving, setSaving] = useState(false);

  const changed = form.severity !== current.severity || form.assignee !== current.assignee;

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    onError(null);
    // Only send what changed, so the timeline records exactly that.
    const changes = {};
    if (form.severity !== current.severity) changes.severity = form.severity;
    if (form.assignee !== current.assignee) changes.assignee = form.assignee || null;
    try {
      onUpdated(await incidentsApi.update(incident._id, changes));
    } catch (err) {
      onError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Severity and assignee">
      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <FormField
          as="select"
          label="Severity"
          value={form.severity}
          onChange={(event) => setForm({ ...form, severity: event.target.value })}
        >
          {SEVERITIES.map((severity) => (
            <option key={severity.value} value={severity.value}>
              {severity.label}
            </option>
          ))}
        </FormField>
        <FormField
          as="select"
          label="Assignee"
          value={form.assignee}
          onChange={(event) => setForm({ ...form, assignee: event.target.value })}
        >
          <option value="">Unassigned</option>
          {users.map((user) => (
            <option key={user._id} value={user._id}>
              {user.name}
            </option>
          ))}
        </FormField>
        <Button type="submit" loading={saving} disabled={!changed}>
          Save
        </Button>
      </form>
    </Card>
  );
}

// ---------- Timeline ----------

const ENTRY_ICONS = {
  created: '🆕',
  edited: '✏️',
  status_change: '➡️',
  severity_change: '⚠️',
  assignment: '👤',
  note: '💬',
  alert: '🚨',
  recovery: '💚',
  reopened: '↩️',
  resolved: '✅',
};

function Timeline({ incident, onUpdated, onError }) {
  const [message, setMessage] = useState('');
  const [posting, setPosting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!message.trim()) return;
    setPosting(true);
    onError(null);
    try {
      onUpdated(await incidentsApi.addNote(incident._id, message));
      setMessage('');
    } catch (err) {
      onError(err);
    } finally {
      setPosting(false);
    }
  }

  return (
    <Card title="Timeline">
      <ol className="space-y-4">
        {incident.timeline.map((entry) => (
          <li key={entry._id} className="flex gap-3">
            <span className="mt-0.5 text-lg" aria-hidden="true">
              {ENTRY_ICONS[entry.type] ?? '•'}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${entry.type === 'note' ? 'whitespace-pre-wrap' : ''}`}>
                {entry.message}
              </p>
              <p className="text-xs text-slate-500" title={formatDateTime(entry.createdAt)}>
                {entry.author?.name ?? 'System'} · {timeAgo(entry.createdAt)}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <form onSubmit={handleSubmit} className="mt-6 space-y-2 border-t border-slate-100 pt-4">
        <FormField
          as="textarea"
          rows={2}
          label="Add a note"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="What did you find or try?"
        />
        <Button type="submit" loading={posting} disabled={!message.trim()}>
          Post note
        </Button>
      </form>
    </Card>
  );
}

// ---------- The page ----------

function Fact({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

// The route renders a fresh page per incident id (key), so nothing from one incident (forms,
// errors, loaded data) can ever show up on another.
export function IncidentDetailPage() {
  const { id } = useParams();
  return <IncidentDetail key={id} id={id} />;
}

function IncidentDetail({ id }) {
  const incident = useApi(() => incidentsApi.get(id), [id]);
  // Detectors can add alerts and recoveries at any time; show them without a reload.
  useAutoRefresh(incident.reload, 15_000);
  const users = useApi(() => usersApi.list(), []);
  const [actionError, setActionError] = useState(null);

  if (incident.error && !incident.data) {
    return <LoadError error={incident.error} onRetry={incident.reload} />;
  }
  if (!incident.data) return <Spinner label="Loading incident…" />;

  const data = incident.data;
  const isResolved = data.status === 'resolved';
  const actionProps = { incident: data, onUpdated: incident.setData, onError: setActionError };

  return (
    <div className="space-y-6">
      <div>
        <Link to="/incidents" className="text-sm text-slate-500 hover:underline">
          ← All incidents
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-mono text-slate-400">{incidentNumber(data)}</span>
          <h1 className="text-2xl font-semibold">{data.title}</h1>
          <SeverityBadge severity={data.severity} />
          <StatusBadge status={data.status} />
          <SourceBadge source={data.source} />
        </div>
        {data.description && (
          <p className="mt-2 max-w-3xl whitespace-pre-wrap text-slate-700">{data.description}</p>
        )}
      </div>

      {/* The incident is on screen but reloading it failed. */}
      {incident.error && <Alert>{incident.error.message}</Alert>}

      {actionError && (
        <div className="space-y-2">
          <Alert>{actionError.message}</Alert>
          {/* 409: someone else changed it first. Reloading shows their change. */}
          {actionError.status === 409 && (
            <Button
              variant="secondary"
              onClick={() => {
                setActionError(null);
                incident.reload();
              }}
            >
              Reload incident
            </Button>
          )}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-5">
        <Fact label="Service">{data.service?.name ?? 'Deleted service'}</Fact>
        <Fact label="Assignee">{data.assignee?.name ?? 'Unassigned'}</Fact>
        {data.source === 'manual' ? (
          <Fact label="Reported by">{data.reportedBy?.name ?? '—'}</Fact>
        ) : (
          <Fact label="Detected by">
            {SOURCES[data.source]}
            <span className="text-slate-500">
              {' '}
              · {data.alertCount} {data.alertCount === 1 ? 'alert' : 'alerts'}
            </span>
          </Fact>
        )}
        <Fact label="Started">{formatDateTime(data.startedAt)}</Fact>
        <Fact label={isResolved ? 'Time to resolve' : 'Open for'}>
          {isResolved
            ? formatDuration(new Date(data.resolvedAt) - new Date(data.startedAt))
            : durationSince(data.startedAt)}
        </Fact>
      </dl>

      {data.rootCause && (
        <Card title={isResolved ? 'Resolution' : 'Previous resolution (before reopening)'}>
          <dl className="grid gap-4 md:grid-cols-2">
            <Fact label="Root cause">{data.rootCause}</Fact>
            <Fact label="Resolution">{data.resolution}</Fact>
          </dl>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Timeline {...actionProps} />
        </div>
        <div className="space-y-6">
          {/* key: reset a form only when the thing it edits changes (not when a note is posted). */}
          <StatusActions key={data.status} {...actionProps} />
          {!isResolved && users.data && (
            <DetailsEditor
              key={`${data.severity}-${data.assignee?._id ?? 'none'}`}
              users={users.data.items}
              {...actionProps}
            />
          )}
          {isResolved && (
            <p className="text-sm text-slate-500">
              Resolved incidents are read-only. Reopen it to change the severity or assignee.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
