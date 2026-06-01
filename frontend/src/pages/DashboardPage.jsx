import { useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import PageHeader from '../components/PageHeader';
import SectionCard from '../components/SectionCard';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { extractCount, extractResults } from '../utils/data';
import { formatDate, formatDateTime, formatNumber } from '../utils/format';

async function fetchCount(endpoint, params = {}) {
  const response = await api.get(endpoint, { params: { page_size: 1, ...params } });
  return extractCount(response.data);
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState([]);
  const [recentAssignments, setRecentAssignments] = useState([]);
  const [recentSubmissions, setRecentSubmissions] = useState([]);
  const [insights, setInsights] = useState([]);

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        setLoading(true);
        setError('');

        const [assignmentResponse, submissionResponse] = await Promise.all([
          api.get('/assignments/items/', { params: { page_size: 5 } }),
          api.get('/submissions/', { params: { page_size: 5 } }),
        ]);

        setRecentAssignments(extractResults(assignmentResponse.data));
        setRecentSubmissions(extractResults(submissionResponse.data));

        if (user?.role === 'super_admin') {
          const [schools, users, assignments, submissions] = await Promise.all([
            fetchCount('/schools/'),
            fetchCount('/auth/users/'),
            fetchCount('/assignments/items/'),
            fetchCount('/submissions/'),
          ]);

          setStats([
            { label: 'Schools', value: formatNumber(schools), helper: 'Tenants on the platform', accent: 'brand' },
            { label: 'Users', value: formatNumber(users), helper: 'Admins, teachers, and students', accent: 'emerald' },
            { label: 'Assignments', value: formatNumber(assignments), helper: 'Assignments created across schools', accent: 'amber' },
            { label: 'Submissions', value: formatNumber(submissions), helper: 'Student submissions processed', accent: 'rose' },
          ]);
          setInsights([
            'Monitor overall platform adoption, active schools, and submission throughput.',
            'Use the Schools and Users pages to onboard new tenants and administrators.',
          ]);
          return;
        }

        const endpointByRole = {
          school_admin: '/analytics/school/',
          teacher: '/analytics/teacher/',
          student: '/analytics/student/',
        };

        const analyticsResponse = await api.get(endpointByRole[user?.role] || '/analytics/student/');
        const data = analyticsResponse.data || {};

        if (user?.role === 'school_admin') {
          setStats([
            { label: 'Teachers', value: formatNumber(data.teacher_count || 0), helper: 'Teachers in your school', accent: 'brand' },
            { label: 'Students', value: formatNumber(data.student_count || 0), helper: 'Students in your school', accent: 'emerald' },
            { label: 'Assignments', value: formatNumber(data.assignment_count || 0), helper: 'Assignments created for this tenant', accent: 'amber' },
            { label: 'AI Usage', value: formatNumber(data.ai_usage || 0), helper: 'AI requests consumed', accent: 'rose' },
          ]);
          setInsights([
            'Track staffing levels, student activity, and AI consumption for your school.',
            'Use the Users page to create teachers and students, then assign work from the Assignments page.',
          ]);
        }

        if (user?.role === 'teacher') {
          setStats([
            { label: 'Assignments', value: formatNumber(data.total_assignments || 0), helper: 'Assignments you own', accent: 'brand' },
            { label: 'Submissions', value: formatNumber(data.total_submissions || 0), helper: 'Incoming student submissions', accent: 'emerald' },
            { label: 'Average Marks', value: formatNumber((data.average_marks || 0).toFixed ? data.average_marks.toFixed(1) : data.average_marks || 0), helper: 'Average AI score', accent: 'amber' },
            { label: 'Plagiarism Reports', value: formatNumber(data.plagiarism_reports || 0), helper: 'Cases with plagiarism analysis', accent: 'rose' },
          ]);
          setInsights([
            'Publish assignments, upload reference material, and review AI-generated feedback.',
            'Use the Submissions page to inspect extracted text, scores, and plagiarism details.',
          ]);
        }

        if (user?.role === 'student') {
          const assignmentHistory = Array.isArray(data.assignment_history) ? data.assignment_history : [];
          const scores = Array.isArray(data.scores) ? data.scores.filter((value) => value !== null) : [];
          const averageScore = scores.length ? scores.reduce((sum, score) => sum + Number(score || 0), 0) / scores.length : 0;

          setStats([
            { label: 'Submitted Assignments', value: formatNumber(assignmentHistory.length), helper: 'Assignments in your history', accent: 'brand' },
            { label: 'Average Score', value: formatNumber(averageScore.toFixed(1)), helper: 'Average AI score across submissions', accent: 'emerald' },
            { label: 'Feedback Items', value: formatNumber((data.ai_feedback || []).length), helper: 'Submission feedback records', accent: 'amber' },
            { label: 'Recommendations', value: formatNumber((data.recommendations || []).length), helper: 'Improvement suggestions available', accent: 'rose' },
          ]);
          setInsights([
            'Upload clear PDF, DOCX, or image submissions to maximize OCR quality.',
            'Review the feedback and recommendations sections after evaluation completes.',
          ]);
        }
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load dashboard data.');
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, [user?.role]);

  const hasContent = useMemo(() => stats.length || recentAssignments.length || recentSubmissions.length, [stats, recentAssignments, recentSubmissions]);

  if (loading) {
    return <LoadingState label="Loading dashboard..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Monitor your workspace, recent activity, and AI-powered academic processing from one place."
      />

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      ) : null}

      {hasContent ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {stats.map((card) => (
              <StatCard key={card.label} {...card} />
            ))}
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
            <SectionCard title="Recent assignments" subtitle="Latest assignments visible to your role.">
              {recentAssignments.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="pb-3 font-medium">Title</th>
                        <th className="pb-3 font-medium">Due date</th>
                        <th className="pb-3 font-medium">Marks</th>
                        <th className="pb-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recentAssignments.map((assignment) => (
                        <tr key={assignment.id}>
                          <td className="py-3 pr-4 font-medium text-slate-900">{assignment.title}</td>
                          <td className="py-3 pr-4 text-slate-600">{formatDate(assignment.due_date)}</td>
                          <td className="py-3 pr-4 text-slate-600">{assignment.total_marks}</td>
                          <td className="py-3"><StatusBadge value={assignment.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState title="No assignments yet" description="Create your first assignment to start receiving submissions." />
              )}
            </SectionCard>

            <SectionCard title="Actionable insights" subtitle="Suggested next steps based on your role.">
              <div className="space-y-3">
                {insights.map((insight) => (
                  <div key={insight} className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                    {insight}
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>

          <SectionCard title="Recent submissions" subtitle="Most recent submission activity visible in your workspace.">
            {recentSubmissions.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {recentSubmissions.map((submission) => (
                  <div key={submission.id} className="rounded-2xl border border-slate-100 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm text-slate-500">Submission ID</p>
                        <h3 className="mt-1 font-semibold text-slate-900">{submission.id.slice(0, 8)}...</h3>
                      </div>
                      <StatusBadge value={submission.status} />
                    </div>
                    <div className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                      <p><span className="font-medium text-slate-900">Submitted:</span> {formatDateTime(submission.submitted_at)}</p>
                      <p><span className="font-medium text-slate-900">AI score:</span> {submission.ai_score ?? 'Pending'}</p>
                      <p><span className="font-medium text-slate-900">Plagiarism:</span> {submission.plagiarism_score ?? 'Pending'}</p>
                      <p><span className="font-medium text-slate-900">File type:</span> {submission.file_type || '—'}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No submissions yet" description="Submissions will appear here after students upload their work." />
            )}
          </SectionCard>
        </>
      ) : (
        <EmptyState title="No dashboard data yet" description="Start by creating users, assignments, and submissions to populate the dashboard." />
      )}
    </div>
  );
}
