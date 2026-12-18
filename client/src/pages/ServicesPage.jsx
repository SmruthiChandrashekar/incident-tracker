import { useState } from 'react';
import { servicesApi, usersApi } from '../api/resources.js';
import { Alert } from '../components/Alert.jsx';
import { HealthDot } from '../components/Badges.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { FormField } from '../components/FormField.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { EmptyState, LoadError } from '../components/States.jsx';
import { useApi } from '../hooks/useApi.js';
import { useAutoRefresh } from '../hooks/useAutoRefresh.js';
import { timeAgo } from '../lib/format.js';

const EMPTY_FORM = { name: '', description: '', owner: '', healthCheckUrl: '' };

// Add or edit one service. `service` is null when adding.
function ServiceForm({ service, users, onSaved, onCancel }) {
  const [form, setForm] = useState(() =>
    service
      ? {
          name: service.name,
          description: service.description ?? '',
          owner: service.owner?._id ?? '',
          healthCheckUrl: service.healthCheckUrl ?? '',
        }
      : EMPTY_FORM,
  );
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const saved = service
        ? await servicesApi.update(service._id, form)
        : await servicesApi.create(form);
      onSaved(saved);
    } catch (err) {
      const fields = { ...err.fieldErrors };
      // An empty dropdown reaches the server as an invalid id; say what to do instead.
      if (!form.owner && fields.owner) fields.owner = 'Choose an owner';
      setFieldErrors(fields);
      // When every problem is shown next to its field, the summary line adds nothing.
      setError(Object.keys(fields).length > 0 ? '' : err.message);
      setSaving(false);
    }
  }

  return (
    <Card title={service ? `Edit ${service.name}` : 'Add a service'} className="mb-6">
      <form onSubmit={handleSubmit} noValidate className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Alert>{error}</Alert>
        </div>
        <FormField
          label="Name"
          value={form.name}
          onChange={update('name')}
          error={fieldErrors.name}
          placeholder="Payments API"
          required
        />
        <FormField
          as="select"
          label="Owner"
          value={form.owner}
          onChange={update('owner')}
          error={fieldErrors.owner}
          hint="Gets new incidents for this service by default."
          required
        >
          <option value="">Choose a person…</option>
          {users.map((user) => (
            <option key={user._id} value={user._id}>
              {user.name}
            </option>
          ))}
        </FormField>
        <div className="md:col-span-2">
          <FormField
            label="Health check URL (optional)"
            value={form.healthCheckUrl}
            onChange={update('healthCheckUrl')}
            error={fieldErrors.healthCheckUrl}
            placeholder="http://localhost:4001/health"
            hint="If set, this address is checked automatically and problems open incidents."
          />
        </div>
        <div className="md:col-span-2">
          <FormField
            as="textarea"
            rows={2}
            label="Description (optional)"
            value={form.description}
            onChange={update('description')}
            error={fieldErrors.description}
          />
        </div>
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit" loading={saving}>
            {service ? 'Save changes' : 'Add service'}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function ServicesPage() {
  const services = useApi(() => servicesApi.list(), []);
  const users = useApi(() => usersApi.list(), []);
  // Health checks run every 30 s; show their results without a page reload.
  useAutoRefresh(services.reload, 15_000);
  // null = no form open; 'new' = adding; a service = editing that one.
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState('');

  function handleSaved() {
    setEditing(null);
    services.reload();
  }

  async function handleDelete(service) {
    if (!window.confirm(`Delete ${service.name}? This cannot be undone.`)) return;
    setActionError('');
    try {
      await servicesApi.remove(service._id);
      services.reload();
    } catch (err) {
      // e.g. 409: the service still has unresolved incidents.
      setActionError(err.message);
    }
  }

  const items = services.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Services"
        description="The parts of the product that can break, and who owns each one."
        actions={!editing && <Button onClick={() => setEditing('new')}>Add service</Button>}
      />

      {editing && users.data && (
        <ServiceForm
          key={editing === 'new' ? 'new' : editing._id}
          service={editing === 'new' ? null : editing}
          users={users.data.items}
          onSaved={handleSaved}
          onCancel={() => setEditing(null)}
        />
      )}
      {editing && users.loading && !users.data && <Spinner label="Loading people…" />}
      {editing && users.error && <LoadError error={users.error} onRetry={users.reload} />}

      <div className="mb-4">
        <Alert>{actionError}</Alert>
      </div>

      {services.loading && !services.data && <Spinner label="Loading services…" />}
      {services.error && <LoadError error={services.error} onRetry={services.reload} />}
      {services.data && items.length === 0 && (
        <EmptyState title="No services yet">
          Add the parts of your product that can break, like “Payments API” or “Search”.
        </EmptyState>
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Last checked</th>
                <th className="px-4 py-3" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((service) => (
                <tr key={service._id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{service.name}</p>
                    {service.description && <p className="text-slate-500">{service.description}</p>}
                    {service.healthCheckUrl && (
                      <p className="font-mono text-xs text-slate-400">{service.healthCheckUrl}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">{service.owner?.name ?? '—'}</td>
                  <td className="px-4 py-3">
                    {service.healthCheckUrl ? (
                      <>
                        <HealthDot status={service.health?.status} />
                        {service.health?.lastLatencyMs != null && (
                          <span className="ml-2 text-xs text-slate-400">
                            {service.health.lastLatencyMs} ms
                          </span>
                        )}
                        {service.health?.lastError && (
                          <p className="mt-1 max-w-xs text-xs text-red-600">
                            {service.health.lastError}
                          </p>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400">Not monitored</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {service.healthCheckUrl ? timeAgo(service.health?.lastCheckedAt) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button variant="ghost" onClick={() => setEditing(service)}>
                      Edit
                    </Button>
                    <Button variant="ghost" onClick={() => handleDelete(service)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
