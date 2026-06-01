import { useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import PageHeader from '../components/PageHeader';
import SectionCard from '../components/SectionCard';
import SimpleBarChart from '../components/SimpleBarChart';
import StatCard from '../components/StatCard';
import { useAuth } from '../context/AuthContext';
import { extractResults } from '../utils/data';
import { formatDateTime, formatNumber } from '../utils/format';

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [feedbackItems, setFeedbackItems] = useState([]);
  const [charts, setCharts] = useState({});

  useEffect(() => {
    const loadAnalytics = async () => {
      try {
        setLoading(true);
        setError('');

        if (user?.role === 'super_admin') {
          const [schoolsResponse, usersResponse, assignmentsResponse, submissionsResponse, usageResponse] = await Promise.all([
            api.get('/schools/', { params: { page_size: 100 } }),
            api.get('/auth/users/', { params: { page_size: 100 } }),
            api.get('/assignments/items/', { params: { page_size: 100 } }),
            api.get('/submissions/', { params: { page_size: 100 } }),
            api.get('/billing/usage/', { params: { page_size: 12 } }),
          ]);

          const schools = extractResults(schoolsResponse.data);
          const users = extractResults(usersResponse.data);
          const assignments = extractResults(assignmentsResponse.data);
          const submissions = extractResults(submissionsResponse.data);
          const usage = extractResults(usageResponse.data);

          const submissionStatuses = Object.entries(
            submissions.reduce((acc, submission) => {
              acc[submission.status] = (acc[submission.status] || 0) + 1;
              return acc;
            }, {})
          ).map(([label, value]) => ({ label, value }));

          setStats([
            { label: 'Schools', value: schools.length, helper: 'Tenant schools on the platform', accent: 'brand' },
            { label: 'Teachers', value: users.filter((entry) => entry.role === 'teacher').length, helper: 'Teaching staff across schools', accent: 'emerald' },
            { label: 'Students', value: users.filter((entry) => entry.role === 'student').length, helper: 'Student accounts across schools', accent: 'amber' },
            { label: 'Submissions', value: submissions.length, helper: 'Total assignment submissions', accent: 'rose' },
          ]);

          setHighlights(
            schools.map((school) => ({
              title: school.name,
              body: `${school.subscription_plan_name} plan · ${school.email}`,
            }))
          );

          setFeedbackItems(
            usage.map((record) => ({
              title: record.school_name,
              body: `AI requests: ${record.ai_requests_used} · Docs uploaded: ${record.documents_uploaded}`,
            }))
          );

          setCharts({
            primary: submissionStatuses,
            secondary: usage.map((record) => ({
              label: record.school_name,
              value: record.ai_requests_used,
            })),
            tertiary: usage.map((record) => ({
              label: record.school_name,
              value: record.documents_uploaded,
            })),
          });
          return;
        }

        const endpointByRole = {
          school_admin: '/analytics/school/',
          teacher: '/analytics/teacher/',
          student: '/analytics/student/',
        };

        const [analyticsResponse, submissionsResponse, aiRequestsResponse] = await Promise.all([
          api.get(endpointByRole[user?.role] || '/analytics/student/'),
          api.get('/submissions/', { params: { page_size: 20 } }),
          api.get('/ai-engine/requests/', { params: { page_size: 20 } }),
        ]);

        const data = analyticsResponse.data || {};
        const submissions = extractResults(submissionsResponse.data);
        const aiRequests = extractResults(aiRequestsResponse.data);

        if (user?.role === 'school_admin') {
          setStats([
            { label: 'Teachers', value: data.teacher_count || 0, helper: 'Teachers in your school', accent: 'brand' },
            { label: 'Students', value: data.student_count || 0, helper: 'Students in your school', accent: 'emerald' },
            { label: 'Assignments', value: data.assignment_count || 0, helper: 'Assignments created', accent: 'amber' },
            { label: 'AI usage', value: data.ai_usage || 0, helper: 'AI requests logged', accent: 'rose' },
          ]);
          setHighlights(
            submissions.map((submission) => ({
              title: `Submission ${submission.id.slice(0, 8)}...`,
              body: `Status: ${submission.status} · Score: ${submission.ai_score ?? 'Pending'}`,
            }))
          );
          setFeedbackItems(
            aiRequests.map((request) => ({
              title: request.model_name,
              body: `Provider: ${request.provider} · Status: ${request.status} · ${formatDateTime(request.created_at)}`,
            }))
          );
          setCharts({
            primary: data.status_distribution || [],
            secondary: data.score_distribution || [],
            tertiary: data.weak_topics || [],
          });
        }

        if (user?.role === 'teacher') {
          setStats([
            { label: 'Assignments', value: data.total_assignments || 0, helper: 'Assignments you authored', accent: 'brand' },
            { label: 'Submissions', value: data.total_submissions || 0, helper: 'Student submissions received', accent: 'emerald' },
            { label: 'Average marks', value: formatNumber((data.average_marks || 0).toFixed ? data.average_marks.toFixed(1) : data.average_marks || 0), helper: 'Average AI score', accent: 'amber' },
            { label: 'Plagiarism reports', value: data.plagiarism_reports || 0, helper: 'Submissions with plagiarism data', accent: 'rose' },
          ]);
          setHighlights(
            submissions.map((submission) => ({
              title: `Submission ${submission.id.slice(0, 8)}...`,
              body: `Status: ${submission.status} · Score: ${submission.ai_score ?? 'Pending'} · Plagiarism: ${submission.plagiarism_score ?? 'Pending'}`,
            }))
          );
          setFeedbackItems(
            aiRequests.map((request) => ({
              title: `${request.provider} / ${request.model_name}`,
              body: `Status: ${request.status} · ${formatDateTime(request.created_at)}`,
            }))
          );
          setCharts({
            primary: data.score_distribution || [],
            secondary: data.status_distribution || [],
            tertiary: data.weak_topics || [],
          });
        }

        if (user?.role === 'student') {
          const assignmentHistory = Array.isArray(data.assignment_history) ? data.assignment_history : [];
          const feedback = Array.isArray(data.ai_feedback) ? data.ai_feedback : [];
          setStats([
            { label: 'Assignment history', value: assignmentHistory.length, helper: 'Submitted assignments in your record', accent: 'brand' },
            { label: 'Feedback entries', value: feedback.length, helper: 'AI feedback results', accent: 'emerald' },
            { label: 'Scored submissions', value: (data.scores || []).filter((score) => score !== null).length, helper: 'Submissions with a score', accent: 'amber' },
            { label: 'Average score', value: data.average_score || 0, helper: 'Average score across evaluated submissions', accent: 'rose' },
          ]);
          setHighlights(
            assignmentHistory.map((item) => ({
              title: item.assignment__title,
              body: `Submitted: ${formatDateTime(item.submitted_at)} · Score: ${item.ai_score ?? 'Pending'}`,
            }))
          );
          setFeedbackItems(
            feedback.map((item) => ({
              title: item.assignment__title,
              body: JSON.stringify(item.feedback || {}),
            }))
          );
          setCharts({
            primary: data.progress || [],
            secondary: data.status_distribution || [],
            tertiary: [],
          });
        }
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load analytics.');
      } finally {
        setLoading(false);
      }
    };

    loadAnalytics();
  }, [user?.role]);

  const hasData = useMemo(() => stats.length || highlights.length || feedbackItems.length, [stats, highlights, feedbackItems]);

  if (loading) return <LoadingState label="Loading analytics..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Explore school, teacher, student, and AI processing insights derived from your live platform data."
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      {hasData ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {stats.map((card) => (
              <StatCard key={card.label} {...card} />
            ))}
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <SimpleBarChart title="Primary chart" subtitle="Role-aware performance distribution." data={charts.primary || []} />
            <SimpleBarChart title="Secondary chart" subtitle="Additional status or score insights." data={charts.secondary || []} />
            <SimpleBarChart title="Tertiary chart" subtitle="Weak topics, usage, or supporting metrics." data={charts.tertiary || []} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Highlights" subtitle="Important trends and recent analytical summaries.">
              {highlights.length ? (
                <div className="space-y-3">
                  {highlights.map((item, index) => (
                    <div key={`${item.title}-${index}`} className="rounded-2xl border border-slate-100 p-4">
                      <p className="font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No highlights yet" description="Analytical highlights will appear after more platform activity is generated." />
              )}
            </SectionCard>

            <SectionCard title="AI activity and feedback" subtitle="Latest AI usage events and role-specific insights.">
              {feedbackItems.length ? (
                <div className="space-y-3">
                  {feedbackItems.map((item, index) => (
                    <div key={`${item.title}-${index}`} className="rounded-2xl border border-slate-100 p-4">
                      <p className="font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-1 text-sm text-slate-600 break-words">{item.body}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No AI activity yet" description="AI request logs and feedback summaries will show up once processing starts." />
              )}
            </SectionCard>
          </div>
        </>
      ) : (
        <EmptyState title="No analytics available" description="Create assignments and submissions to generate measurable insights." />
      )}
    </div>
  );
}
