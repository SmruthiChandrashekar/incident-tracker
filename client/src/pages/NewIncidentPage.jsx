import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { aiApi, incidentsApi, servicesApi, usersApi } from '../api/resources.js';
import { AiNote } from '../components/AiNote.jsx';
import { Alert } from '../components/Alert.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { FormField } from '../components/FormField.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { Spinner } from '../components/Spinner.jsx';
import { EmptyState, LoadError } from '../components/States.jsx';
import { useAiEnabled } from '../hooks/useAiEnabled.js';
import { useApi } from '../hooks/useApi.js';
import { SEVERITIES } from '../lib/incidents.js';

// The assignee dropdown has two special choices besides real people.
const OWNER = 'owner'; // leave it to the server: the service owner
const NOBODY = 'nobody'; // deliberately unassigned

export function NewIncidentPage() {
  const navigate = useNavigate();
  const services = useApi(() => servicesApi.list(), []);
  const users = useApi(() => usersApi.list(), []);
  const aiEnabled = useAiEnabled();

  const [form, setForm] = useState({
    service: '',
    severity: 'SEV3',
    title: '',
    description: '',
    assignee: OWNER,
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // AI triage: { reason } after a suggestion was applied, { failed: message } otherwise.
  const [aiResult, setAiResult] = useState(null);
  const [suggesting, setSuggesting] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const chosenService = services.data?.items.find((service) => service._id === form.service);
  const ownerName = chosenService?.owner?.name;

  // Ask the AI for a severity and service, and fill them in. The person can still change
  // both before reporting: the AI only suggests.
  async function suggest() {
    setSuggesting(true);
    setAiResult(null);
    try {
      const { suggestion } = await aiApi.triage({
        title: form.title,
        description: form.description || undefined,
      });
      if (!suggestion) {
        setAiResult({
          failed: 'The AI could not make a suggestion. Please choose these yourself.',
        });
        return;
      }
      setForm((current) => ({
        ...current,
        severity: suggestion.severity,
        service: suggestion.service?._id ?? current.service,
      }));
      setAiResult({ ...suggestion });
    } catch (err) {
      setAiResult({ failed: err.message });
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setFieldErrors({});

    const input = {
      service: form.service,
      severity: form.severity,
      title: form.title,
      description: form.description,
    };
    if (form.assignee === NOBODY) input.assignee = null;
    else if (form.assignee !== OWNER) input.assignee = form.assignee;

    try {
      const incident = await incidentsApi.create(input);
      navigate(`/incidents/${incident._id}`);
    } catch (err) {
      const fields = { ...err.fieldErrors };
      // An empty dropdown reaches the server as an invalid id; say what to do instead.
      if (!form.service && fields.service) fields.service = 'Choose a service';
      setFieldErrors(fields);
      // When every problem is shown next to its field, the summary line adds nothing.
      setError(Object.keys(fields).length > 0 ? '' : err.message);
      setSaving(false);
    }
  }

  const loadError = services.error ?? users.error;
  if (loadError) {
    return (
      <LoadError
        error={loadError}
        onRetry={() => {
          services.reload();
          users.reload();
        }}
      />
    );
  }
  if (!services.data || !users.data) return <Spinner />;

  if (services.data.items.length === 0) {
    return (
      <EmptyState title="Add a service first">
        Every incident belongs to a service.{' '}
        <Link to="/services" className="font-medium underline">
          Go to Services
        </Link>
      </EmptyState>
    );
  }

  const severityHint = SEVERITIES.find((severity) => severity.value === form.severity)?.hint;

  return (
    <>
      <PageHeader title="Report an incident" description="Something is broken. Tell the team." />
      <Card className="max-w-2xl">
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Alert>{error}</Alert>
          <FormField
            label="Title"
            value={form.title}
            onChange={update('title')}
            error={fieldErrors.title}
            placeholder="Checkout fails with a 500 error"
            required
          />
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              as="select"
              label="Service"
              value={form.service}
              onChange={update('service')}
              error={fieldErrors.service}
              required
            >
              <option value="">Choose a service…</option>
              {services.data.items.map((service) => (
                <option key={service._id} value={service._id}>
                  {service.name}
                </option>
              ))}
            </FormField>
            <FormField
              as="select"
              label="Severity"
              value={form.severity}
              onChange={update('severity')}
              error={fieldErrors.severity}
              hint={severityHint}
            >
              {SEVERITIES.map((severity) => (
                <option key={severity.value} value={severity.value}>
                  {severity.label}
                </option>
              ))}
            </FormField>
          </div>
          <FormField
            as="select"
            label="Assignee"
            value={form.assignee}
            onChange={update('assignee')}
            error={fieldErrors.assignee}
          >
            <option value={OWNER}>
              {ownerName ? `Service owner (${ownerName})` : 'Service owner'}
            </option>
            <option value={NOBODY}>Unassigned</option>
            {users.data.items.map((user) => (
              <option key={user._id} value={user._id}>
                {user.name}
              </option>
            ))}
          </FormField>
          <FormField
            as="textarea"
            rows={4}
            label="What's happening? (optional)"
            value={form.description}
            onChange={update('description')}
            error={fieldErrors.description}
            placeholder="Who is affected, since when, any error messages…"
          />
          {aiEnabled && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={suggest}
                  loading={suggesting}
                  disabled={form.title.trim().length < 5}
                >
                  Suggest severity and service
                </Button>
                <span className="text-xs text-slate-500">
                  {form.title.trim().length < 5
                    ? 'Write a title first.'
                    : 'AI reads the title and description. You can change what it picks.'}
                </span>
              </div>
              {aiResult?.failed && <p className="text-sm text-slate-600">{aiResult.failed}</p>}
              {aiResult?.reason && (
                <AiNote>
                  <p>
                    {aiResult.severity}
                    {aiResult.service ? ` · ${aiResult.service.name}` : ' · no matching service'}
                  </p>
                  <p className="mt-1 text-indigo-900/80">{aiResult.reason}</p>
                </AiNote>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" loading={saving}>
              Report incident
            </Button>
            <Button type="button" variant="secondary" onClick={() => navigate('/incidents')}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
