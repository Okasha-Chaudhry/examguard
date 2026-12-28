import { useState } from 'react';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import api from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function AuditLogs() {
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/audit-logs'), []);
  const [search, setSearch] = useState('');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const logs = data.filter((l) => !search || `${l.userName} ${l.action}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <PageHeader title="Audit logs" subtitle="The last 100 important actions" />
      <Card bodyClass="p-0" title={<input className="input w-72 py-1.5" placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} />}>
        {logs.length === 0 ? (
          <Empty icon="list" title="No log entries" />
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-head">When</th>
                <th className="table-head">Who</th>
                <th className="table-head">Action</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l, i) => (
                <tr key={i}>
                  <td className="table-cell whitespace-nowrap text-xs text-slate-500">{formatDate(l.at)}</td>
                  <td className="table-cell">
                    <span className="font-semibold">{l.userName || 'Deleted user'}</span> {l.userRole && <Badge>{l.userRole}</Badge>}
                  </td>
                  <td className="table-cell">{l.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
