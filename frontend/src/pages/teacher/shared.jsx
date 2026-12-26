// Small pieces shared by the teacher pages
import { useEffect, useState } from 'react';
import api from '../../lib/api';
import { useLoad } from '../../lib/useLoad';

// Courses of the teacher (admin: all). Remembers the last chosen course.
export function useCourseChoice() {
  const courses = useLoad(() => api.get('/courses'), []);
  const [courseId, setCourseIdState] = useState(() => localStorage.getItem('courseId') || '');

  useEffect(() => {
    const list = courses.data || [];
    if (list.length && !list.some((c) => String(c.id) === String(courseId))) {
      setCourseIdState(String(list[0].id));
    }
  }, [courses.data, courseId]);

  function setCourseId(id) {
    localStorage.setItem('courseId', id);
    setCourseIdState(String(id));
  }

  return { courses: courses.data || [], loadingCourses: courses.loading, courseId, setCourseId };
}

export function CourseSelect({ courses, value, onChange, className = '' }) {
  return (
    <select className={`input w-auto min-w-56 ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      {courses.length === 0 && <option value="">No courses yet</option>}
      {courses.map((c) => (
        <option key={c.id} value={c.id}>
          {c.code} · {c.title}
          {c.archived ? ' (archived)' : ''}
        </option>
      ))}
    </select>
  );
}

// Where an exam is in its life: draft -> scheduled -> live -> closed -> results published
export function examPhase(exam, now = new Date()) {
  if (!exam.isPublished) return { key: 'draft', label: 'Draft', color: 'gray' };
  if (exam.resultsPublished) return { key: 'published', label: 'Results published', color: 'green' };
  if (now < new Date(exam.opensAt)) return { key: 'scheduled', label: 'Scheduled', color: 'purple' };
  if (now < new Date(exam.closesAt)) return { key: 'live', label: 'Live', color: 'red' };
  return { key: 'closed', label: 'Closed', color: 'blue' };
}

export function questionCount(exam) {
  return (exam.distribution || []).reduce((sum, rule) => sum + (rule.count || 0), 0);
}
