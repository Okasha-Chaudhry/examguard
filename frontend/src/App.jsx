// All pages and who may open them
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { homePath, useAuth } from './lib/auth';

import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Profile from './pages/Profile';

import StudentDashboard from './pages/student/StudentDashboard';
import StudentCourses from './pages/student/StudentCourses';
import StudentExams from './pages/student/StudentExams';
import ExamPage from './pages/student/ExamPage';
import StudentResults from './pages/student/StudentResults';
import StudentAssignments from './pages/student/StudentAssignments';

import TeacherDashboard from './pages/teacher/TeacherDashboard';
import TeacherCourses from './pages/teacher/TeacherCourses';
import CourseDetail from './pages/teacher/CourseDetail';
import QuestionBanks from './pages/teacher/QuestionBanks';
import TeacherExams from './pages/teacher/TeacherExams';
import ExamBuilder from './pages/teacher/ExamBuilder';
import LiveMonitor from './pages/teacher/LiveMonitor';
import Attendance from './pages/teacher/Attendance';
import ExamResults from './pages/teacher/ExamResults';
import IntegrityReport from './pages/teacher/IntegrityReport';
import TeacherAssignments from './pages/teacher/TeacherAssignments';
import Announcements from './pages/teacher/Announcements';

import AdminDashboard from './pages/admin/AdminDashboard';
import Users from './pages/admin/Users';
import Departments from './pages/admin/Departments';
import AllCourses from './pages/admin/AllCourses';
import AllExams from './pages/admin/AllExams';
import SecurityPolicy from './pages/admin/SecurityPolicy';
import AuditLogs from './pages/admin/AuditLogs';

// Only logged-in users with one of these roles
function RequireRole({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath(user.role)} replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  const staff = ['teacher', 'admin'];

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={homePath(user.role)} replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to={homePath(user.role)} replace /> : <Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* The exam page is full screen, without the sidebar */}
      <Route path="/exam/:examId" element={<RequireRole roles={['student']}><ExamPage /></RequireRole>} />

      <Route element={<RequireRole><Layout /></RequireRole>}>
        <Route path="/profile" element={<Profile />} />

        <Route path="/student" element={<RequireRole roles={['student']}><StudentDashboard /></RequireRole>} />
        <Route path="/student/courses" element={<RequireRole roles={['student']}><StudentCourses /></RequireRole>} />
        <Route path="/student/exams" element={<RequireRole roles={['student']}><StudentExams /></RequireRole>} />
        <Route path="/student/results" element={<RequireRole roles={['student']}><StudentResults /></RequireRole>} />
        <Route path="/student/assignments" element={<RequireRole roles={['student']}><StudentAssignments /></RequireRole>} />

        <Route path="/teacher" element={<RequireRole roles={['teacher']}><TeacherDashboard /></RequireRole>} />
        <Route path="/teacher/courses" element={<RequireRole roles={['teacher']}><TeacherCourses /></RequireRole>} />
        <Route path="/teacher/courses/:courseId" element={<RequireRole roles={staff}><CourseDetail /></RequireRole>} />
        <Route path="/teacher/banks" element={<RequireRole roles={staff}><QuestionBanks /></RequireRole>} />
        <Route path="/teacher/exams" element={<RequireRole roles={['teacher']}><TeacherExams /></RequireRole>} />
        <Route path="/teacher/exams/new" element={<RequireRole roles={staff}><ExamBuilder /></RequireRole>} />
        <Route path="/teacher/exams/:examId/edit" element={<RequireRole roles={staff}><ExamBuilder /></RequireRole>} />
        <Route path="/teacher/exams/:examId/monitor" element={<RequireRole roles={staff}><LiveMonitor /></RequireRole>} />
        <Route path="/teacher/exams/:examId/attendance" element={<RequireRole roles={staff}><Attendance /></RequireRole>} />
        <Route path="/teacher/exams/:examId/results" element={<RequireRole roles={staff}><ExamResults /></RequireRole>} />
        <Route path="/teacher/attempts/:attemptId" element={<RequireRole roles={staff}><IntegrityReport /></RequireRole>} />
        <Route path="/teacher/assignments" element={<RequireRole roles={['teacher']}><TeacherAssignments /></RequireRole>} />
        <Route path="/teacher/announcements" element={<RequireRole roles={staff}><Announcements /></RequireRole>} />

        <Route path="/admin" element={<RequireRole roles={['admin']}><AdminDashboard /></RequireRole>} />
        <Route path="/admin/users" element={<RequireRole roles={['admin']}><Users /></RequireRole>} />
        <Route path="/admin/departments" element={<RequireRole roles={['admin']}><Departments /></RequireRole>} />
        <Route path="/admin/courses" element={<RequireRole roles={['admin']}><AllCourses /></RequireRole>} />
        <Route path="/admin/exams" element={<RequireRole roles={['admin']}><AllExams /></RequireRole>} />
        <Route path="/admin/policy" element={<RequireRole roles={['admin']}><SecurityPolicy /></RequireRole>} />
        <Route path="/admin/audit" element={<RequireRole roles={['admin']}><AuditLogs /></RequireRole>} />
      </Route>

      <Route path="*" element={<Navigate to={user ? homePath(user.role) : '/login'} replace />} />
    </Routes>
  );
}
