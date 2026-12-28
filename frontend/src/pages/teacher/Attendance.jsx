// Lab attendance for one exam: only students marked present can start when "attendance required" is on
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Toggle, useToast, Icon } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatTime } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function Attendance() {
  const { examId } = useParams();
  const toast = useToast();
  const { data, setData, loading, error, reload } = useLoad(() => api.get(`/exams/${examId}/attendance`), [examId]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  async function mark(studentIds, present) {
    setBusy(true);
    try {
      const { data: updated } = await api.put(`/exams/${examId}/attendance`, { studentIds, present });
      setData(updated);
      setSelected([]);
      toast(`${studentIds.length} student(s) marked ${present ? 'present' : 'absent'}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setRequired(value) {
    try {
      await api.patch(`/exams/${examId}`, { attendanceRequired: value });
      setData({ ...data, attendanceRequired: value });
      toast(value ? 'Attendance is now required for this exam' : 'Attendance is no longer required');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  const students = data.students.filter((s) => !search || `${s.name} ${s.rollNo}`.toLowerCase().includes(search.toLowerCase()));
  const presentCount = data.students.filter((s) => s.present).length;
  const allSelected = students.length > 0 && students.every((s) => selected.includes(s.id));

  return (
    <div>
      <PageHeader
        title="Attendance"
        subtitle={`${presentCount} of ${data.students.length} students present`}
        actions={
          <Link to={`/teacher/exams/${examId}/monitor`}>
            <Button variant="secondary"><Icon name="radio" className="h-4 w-4" /> Live monitor</Button>
          </Link>
        }
      />
      <Card className="mb-4">
        <Toggle label="Attendance required" hint="When on, only students marked present can start and submit this exam (lab exams)." checked={data.attendanceRequired} onChange={setRequired} />
      </Card>
      <Card
        bodyClass="p-0"
        title={
          <input className="input w-64 py-1.5" placeholder="Search name or roll no..." value={search} onChange={(e) => setSearch(e.target.value)} />
        }
        actions={
          <>
            <Button size="sm" variant="success" disabled={!selected.length} loading={busy} onClick={() => mark(selected, true)}>
              Mark present ({selected.length})
            </Button>
            <Button size="sm" variant="secondary" disabled={!selected.length} onClick={() => mark(selected, false)}>
              Mark absent
            </Button>
            <Button size="sm" variant="secondary" onClick={() => mark(data.students.map((s) => s.id), true)}>
              All present
            </Button>
          </>
        }
      >
        {data.students.length === 0 ? (
          <Empty icon="users" title="No students in this course" />
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-head w-10">
                  <input type="checkbox" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? students.map((s) => s.id) : [])} />
                </th>
                <th className="table-head">Roll no</th>
                <th className="table-head">Name</th>
                <th className="table-head">Status</th>
                <th className="table-head text-right" />
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <td className="table-cell">
                    <input
                      type="checkbox"
                      checked={selected.includes(s.id)}
                      onChange={(e) => setSelected(e.target.checked ? [...selected, s.id] : selected.filter((id) => id !== s.id))}
                    />
                  </td>
                  <td className="table-cell font-mono">{s.rollNo}</td>
                  <td className="table-cell font-semibold">{s.name}</td>
                  <td className="table-cell">
                    {s.present ? <Badge color="green">Present · {formatTime(s.markedAt)}</Badge> : <Badge>Not marked</Badge>}
                  </td>
                  <td className="table-cell text-right">
                    <Button size="sm" variant={s.present ? 'secondary' : 'success'} onClick={() => mark([s.id], !s.present)}>
                      {s.present ? 'Mark absent' : 'Mark present'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
