// Security policy: violation weights, risk levels, default violation limit, banned apps and websites
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorBox, Field, PageHeader, Spinner, Toggle, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { VIOLATION_LABELS } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

function ListEditor({ title, hint, items, onChange, placeholder }) {
  const [value, setValue] = useState('');
  function add(e) {
    e.preventDefault();
    const v = value.trim().toLowerCase();
    if (v && !items.includes(v)) onChange([...items, v]);
    setValue('');
  }
  return (
    <Card title={`${title} (${items.length})`}>
      <p className="mb-3 text-xs text-slate-500">{hint}</p>
      <form onSubmit={add} className="mb-3 flex gap-2">
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
        <Button type="submit" size="sm">
          Add
        </Button>
      </form>
      <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
        {items.map((item) => (
          <span key={item} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs font-medium">
            {item}
            <button className="rounded-full px-1 text-slate-400 hover:bg-red-100 hover:text-red-600" onClick={() => onChange(items.filter((i) => i !== item))}>
              ×
            </button>
          </span>
        ))}
      </div>
    </Card>
  );
}

export default function SecurityPolicy() {
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/security-policy'), []);
  const [policy, setPolicy] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setPolicy(data);
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      const weights = {};
      for (const [k, v] of Object.entries(policy.violationWeights)) weights[k] = Number(v);
      const { data: saved } = await api.patch('/admin/security-policy', {
        violationWeights: weights,
        mediumRiskScore: Number(policy.mediumRiskScore),
        highRiskScore: Number(policy.highRiskScore),
        defaultMaxViolations: Number(policy.defaultMaxViolations),
        bannedApps: policy.bannedApps,
        bannedSites: policy.bannedSites,
        closeBannedApps: policy.closeBannedApps,
      });
      setPolicy(saved);
      toast('Security policy saved');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading || (!policy && !error)) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const set = (key, value) => setPolicy({ ...policy, [key]: value });

  return (
    <div>
      <PageHeader
        title="Security policy"
        subtitle="The browser reports, the server decides: these weights turn violations into a risk score"
        actions={
          <Button onClick={save} loading={saving}>
            Save policy
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Violation weights">
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {Object.entries(policy.violationWeights).map(([type, weight]) => (
              <label key={type} className="flex items-center justify-between gap-3 text-sm">
                <span>{VIOLATION_LABELS[type] || type}</span>
                <input
                  className="input w-20 py-1"
                  type="number"
                  min={0}
                  step={0.5}
                  value={weight}
                  onChange={(e) => set('violationWeights', { ...policy.violationWeights, [type]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </Card>
        <Card title="Risk levels & limits">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge color="green">Low: 0 – {Number(policy.mediumRiskScore) - 1}</Badge>
              <Badge color="amber">
                Medium: {policy.mediumRiskScore} – {Number(policy.highRiskScore) - 1}
              </Badge>
              <Badge color="red">High: {policy.highRiskScore}+</Badge>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Medium risk from score">
                <input className="input" type="number" min={1} value={policy.mediumRiskScore} onChange={(e) => set('mediumRiskScore', e.target.value)} />
              </Field>
              <Field label="High risk from score">
                <input className="input" type="number" min={1} value={policy.highRiskScore} onChange={(e) => set('highRiskScore', e.target.value)} />
              </Field>
            </div>
            <Field label="Default max violations for new exams">
              <input className="input" type="number" min={1} value={policy.defaultMaxViolations} onChange={(e) => set('defaultMaxViolations', e.target.value)} />
            </Field>
            <Toggle
              label="Close banned apps (lab lockdown app)"
              hint="On: the desktop app closes them. Off: it only reports them."
              checked={policy.closeBannedApps}
              onChange={(v) => set('closeBannedApps', v)}
            />
          </div>
        </Card>
        <ListEditor
          title="Banned apps"
          hint="Program names (without .exe) the ExamGuard desktop app blocks during an exam. Remove one to allow it."
          items={policy.bannedApps}
          onChange={(v) => set('bannedApps', v)}
          placeholder="e.g. chatgpt"
        />
        <ListEditor
          title="Banned websites"
          hint="Websites the ExamGuard Chrome extension blocks during an exam (subdomains too)."
          items={policy.bannedSites}
          onChange={(v) => set('bannedSites', v)}
          placeholder="e.g. chatgpt.com"
        />
      </div>
    </div>
  );
}
