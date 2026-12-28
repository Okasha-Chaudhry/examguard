import { Card, Empty, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import api from '../../lib/api';
import { useLoad } from '../../lib/useLoad';
import { ExamTable } from '../teacher/TeacherExams';

export default function AllExams() {
  const { data, loading, error, reload } = useLoad(() => api.get('/exams'), []);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader title="All exams" subtitle="Open any exam's monitor, results or integrity reports (admin can reset attempts and purge violations)" />
      <Card bodyClass="p-0">{data.length === 0 ? <Empty icon="exam" title="No exams yet" /> : <ExamTable exams={data} reload={reload} />}</Card>
    </div>
  );
}
