import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, useToast } from '../../components/ui';
import api, { errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

export default function StudentAssignments() {
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(async () => {
    const { data: list } = await api.get('/assignments');
    const mine = await Promise.all(list.map((a) => api.get(`/assignments/${a.id}/my-submission`).then((r) => r.data).catch(() => null)));
    return list.map((a, i) => ({ ...a, mine: mine[i] }));
  }, []);
  const [open, setOpen] = useState(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  function openAssignment(a) {
    setOpen(a);
    setText(a.mine?.text || '');
  }

  async function submit() {
    setSaving(true);
    try {
      await api.post(`/assignments/${open.id}/submit`, { text });
      toast('Assignment submitted');
      setOpen(null);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  return (
    <div>
      <PageHeader title="Assignments" subtitle="Submit your work before the due date. Marks appear after your teacher approves and publishes them." />
      {data.length === 0 ? (
        <Card>
          <Empty icon="file" title="No assignments yet" />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((a) => {
            const overdue = new Date(a.dueAt) < new Date();
            return (
              <Card key={a.id}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-semibold">{a.title}</h3>
                  {a.mine?.graded ? (
                    <Badge color="green">
                      {a.mine.score} / {a.mine.maxMarks}
                    </Badge>
                  ) : a.mine ? (
                    <Badge color="blue">Submitted</Badge>
                  ) : overdue ? (
                    <Badge color="red">Missed</Badge>
                  ) : (
                    <Badge color="amber">To do</Badge>
                  )}
                </div>
                <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{a.description}</p>
                <div className="mt-3 text-xs text-slate-500">
                  Due {formatDate(a.dueAt)} · {a.maxMarks} marks
                </div>
                {a.mine?.feedback && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">
                    <b>Feedback:</b> {a.mine.feedback}
                  </div>
                )}
                <Button className="mt-4" variant={a.mine ? 'secondary' : 'primary'} size="sm" onClick={() => openAssignment(a)}>
                  {a.mine ? (overdue ? 'View my answer' : 'View / edit answer') : overdue ? 'View task' : 'Write answer'}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!open}
        wide
        title={open?.title}
        onClose={() => setOpen(null)}
        footer={
          open && new Date(open.dueAt) > new Date() ? (
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button onClick={submit} loading={saving} disabled={!text.trim()}>
                {open?.mine ? 'Re-submit' : 'Submit'}
              </Button>
            </>
          ) : null
        }
      >
        {open && (
          <>
            <div className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{open.description}</div>
            <div className="mt-2 text-xs text-slate-500">
              Due {formatDate(open.dueAt)} · {open.maxMarks} marks
              {open.mine && ` · last submitted ${formatDate(open.mine.submittedAt)}`}
            </div>
            <textarea
              className="input mt-4 min-h-64"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write your answer..."
              disabled={new Date(open.dueAt) <= new Date()}
            />
          </>
        )}
      </Modal>
    </div>
  );
}
