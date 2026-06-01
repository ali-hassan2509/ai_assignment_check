import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import api from '../api/client';
import EmptyState from '../components/EmptyState';
import FieldError from '../components/FieldError';
import LoadingState from '../components/LoadingState';
import Modal from '../components/Modal';
import PageHeader from '../components/PageHeader';
import SectionCard from '../components/SectionCard';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { extractResults } from '../utils/data';
import { formatDateTime } from '../utils/format';

function formatApiError(error, fallback) {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data === 'string') return data;

  const messages = [];
  Object.entries(data).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      messages.push(`${key}: ${value.join(' ')}`);
    } else if (typeof value === 'string') {
      messages.push(`${key}: ${value}`);
    }
  });

  return messages.join(' ') || fallback;
}

export default function SubmissionsPage() {
  const { user } = useAuth();
  const [submissions, setSubmissions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState('');
  const [evaluatingId, setEvaluatingId] = useState('');
  const [downloadingReportId, setDownloadingReportId] = useState('');

  const uploadForm = useForm({
    defaultValues: {
      assignment: '',
      file: null,
    },
  });

  const reviewForm = useForm({
    defaultValues: {
      ai_score: '',
      strengths_text: '',
      weaknesses_text: '',
      recommendations_text: '',
      teacher_comments: '',
    },
  });

  const isStudent = user?.role === 'student';
  const canManualEvaluate = !isStudent;

  const loadData = async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const requests = [
        api.get('/submissions/', { params: { page_size: 100 } }),
        api.get('/assignments/items/', { params: { page_size: 100 } }),
      ];

      if (!isStudent) {
        requests.push(api.get('/auth/users/', { params: { page_size: 100 } }));
      }

      const responses = await Promise.all(requests);
      const [submissionResponse, assignmentResponse, userResponse] = responses;
      const nextSubmissions = extractResults(submissionResponse.data);
      const nextAssignments = extractResults(assignmentResponse.data);
      const nextUsers = isStudent ? [user] : extractResults(userResponse?.data);

      setSubmissions(nextSubmissions);
      setAssignments(nextAssignments);
      setUsers(nextUsers);

      setSelectedSubmissionId((current) => {
        if (current && nextSubmissions.some((submission) => submission.id === current)) {
          return current;
        }
        return nextSubmissions[0]?.id || '';
      });
    } catch (err) {
      setError(formatApiError(err, 'Unable to load submissions.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setError('');
    loadData();
  }, [isStudent]);

  const activeProcessing = useMemo(
    () => submissions.some((submission) => ['pending', 'ocr_completed', 'evaluating'].includes(submission.status)),
    [submissions]
  );

  useEffect(() => {
    if (!activeProcessing) return undefined;

    const timer = setInterval(() => {
      loadData({ silent: true });
    }, 8000);

    return () => clearInterval(timer);
  }, [activeProcessing, isStudent]);

  const assignmentMap = useMemo(
    () => Object.fromEntries(assignments.map((assignment) => [assignment.id, assignment])),
    [assignments]
  );
  const userMap = useMemo(
    () => Object.fromEntries(users.filter(Boolean).map((entry) => [entry.id, entry])),
    [users]
  );

  const filteredSubmissions = useMemo(() => {
    const needle = search.toLowerCase();
    return submissions.filter((submission) => {
      const assignmentTitle = submission.assignment_title || assignmentMap[submission.assignment]?.title || '';
      const studentName = submission.student_name || userMap[submission.student]?.first_name || '';
      const studentEmail = submission.student_email || userMap[submission.student]?.email || '';
      const matchesSearch = [assignmentTitle, studentName, studentEmail]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(needle));
      const matchesStatus = statusFilter ? submission.status === statusFilter : true;
      return matchesSearch && matchesStatus;
    });
  }, [submissions, assignmentMap, userMap, search, statusFilter]);

  const selectedSubmission = useMemo(
    () => filteredSubmissions.find((submission) => submission.id === selectedSubmissionId)
      || submissions.find((submission) => submission.id === selectedSubmissionId)
      || null,
    [filteredSubmissions, submissions, selectedSubmissionId]
  );

  const evaluationRaw = selectedSubmission?.evaluation?.raw_response || {};
  const questionBreakdown = evaluationRaw.question_breakdown?.items || [];
  const rubricBreakdown = evaluationRaw.rubric_breakdown?.items || [];
  const topicCoverage = evaluationRaw.topic_coverage || {};
  const grammarAnalysis = evaluationRaw.grammar_analysis || {};
  const criterionEntries = Object.entries(selectedSubmission?.evaluation?.criterion_scores || {});

  useEffect(() => {
    if (!selectedSubmission) return;
    reviewForm.reset({
      ai_score: selectedSubmission.ai_score ?? '',
      strengths_text: (selectedSubmission.feedback?.strengths || []).join('\n'),
      weaknesses_text: (selectedSubmission.feedback?.weaknesses || []).join('\n'),
      recommendations_text: (selectedSubmission.feedback?.recommendations || []).join('\n'),
      teacher_comments: selectedSubmission.feedback?.teacher_comments || '',
    });
  }, [selectedSubmission?.id]);

  const summary = useMemo(() => {
    const scored = submissions.filter((submission) => submission.ai_score !== null && submission.ai_score !== undefined);
    const averageScore = scored.length
      ? scored.reduce((sum, submission) => sum + Number(submission.ai_score || 0), 0) / scored.length
      : 0;

    return {
      total: submissions.length,
      evaluating: submissions.filter((submission) => ['pending', 'ocr_completed', 'evaluating'].includes(submission.status)).length,
      evaluated: submissions.filter((submission) => submission.status === 'evaluated').length,
      averageScore: averageScore.toFixed(1),
    };
  }, [submissions]);

  const availableAssignments = useMemo(() => {
    if (!isStudent) return assignments;
    return assignments.filter((assignment) => assignment.status === 'published');
  }, [assignments, isStudent]);

  const submitUpload = async (values) => {
    try {
      setSaving(true);
      setError('');
      setSuccess('');

      const formData = new FormData();
      formData.append('assignment', values.assignment);
      if (values.file?.[0]) {
        formData.append('file', values.file[0]);
      }

      const response = await api.post('/submissions/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      uploadForm.reset({ assignment: '', file: null });
      setModalOpen(false);
      setSuccess('Submission uploaded successfully. OCR and AI evaluation are now processing in the background. If you submit again for the same assignment, your previous submission will be replaced.');
      await loadData({ silent: true });
      setSelectedSubmissionId(response.data.id);
    } catch (err) {
      setError(formatApiError(err, 'Unable to upload submission.'));
    } finally {
      setSaving(false);
    }
  };

  const triggerEvaluation = async (submissionId) => {
    try {
      setEvaluatingId(submissionId);
      setError('');
      setSuccess('');
      await api.post(`/ai-engine/evaluate/${submissionId}/`);
      setSuccess('Evaluation has been queued successfully.');
      await loadData({ silent: true });
    } catch (err) {
      setError(formatApiError(err, 'Unable to queue evaluation.'));
    } finally {
      setEvaluatingId('');
    }
  };

  const downloadReport = async (submissionId, type = 'report') => {
    try {
      setDownloadingReportId(`${type}:${submissionId}`);
      setError('');
      const endpoint = type === 'plagiarism' ? `/submissions/${submissionId}/plagiarism-report/` : `/submissions/${submissionId}/report/`;
      const filename = type === 'plagiarism' ? `plagiarism-report-${submissionId}.pdf` : `submission-report-${submissionId}.pdf`;
      const response = await api.get(endpoint, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatApiError(err, 'Unable to download the PDF report.'));
    } finally {
      setDownloadingReportId('');
    }
  };

  const saveTeacherReview = async (values) => {
    if (!selectedSubmission) return;
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const toList = (text) => text.split('\n').map((item) => item.trim()).filter(Boolean);
      await api.post(`/submissions/${selectedSubmission.id}/teacher-review/`, {
        ai_score: Number(values.ai_score),
        strengths: toList(values.strengths_text),
        weaknesses: toList(values.weaknesses_text),
        recommendations: toList(values.recommendations_text),
        teacher_comments: values.teacher_comments,
      });
      setSuccess('Teacher review saved successfully.');
      await loadData({ silent: true });
    } catch (err) {
      setError(formatApiError(err, 'Unable to save teacher review.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading submissions..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Submissions"
        description="Upload assignment files, monitor OCR progress, and review AI scores, plagiarism checks, and feedback."
        actions={[
          <button
            key="refresh"
            onClick={() => loadData({ silent: true })}
            className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>,
          <button
            key="upload"
            onClick={() => setModalOpen(true)}
            className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            New submission
          </button>,
        ]}
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
      {success ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}
      {activeProcessing ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700">
          OCR or evaluation is still running. This page refreshes automatically every few seconds.
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Submissions" value={summary.total} helper="Total submission records" accent="brand" />
        <StatCard
          label="Processing"
          value={summary.evaluating}
          helper={summary.evaluating ? 'Currently in OCR or AI evaluation' : 'No OCR or AI jobs are pending right now'}
          accent="emerald"
        />
        <StatCard label="Evaluated" value={summary.evaluated} helper="Completed scoring workflows" accent="amber" />
        <StatCard label="Average AI score" value={summary.averageScore} helper="Average score across evaluated submissions" accent="rose" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <SectionCard
          title="Submission queue"
          subtitle="Browse submission activity and inspect individual records."
          actions={
            <div className="flex flex-col gap-3 lg:flex-row">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={isStudent ? 'Search by assignment title' : 'Search by assignment or student'}
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
              />
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
              >
                <option value="">All statuses</option>
                <option value="pending">Pending</option>
                <option value="ocr_completed">OCR completed</option>
                <option value="evaluating">Evaluating</option>
                <option value="evaluated">Evaluated</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          }
        >
          {filteredSubmissions.length ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="pb-3 font-medium">Assignment</th>
                    {!isStudent ? <th className="pb-3 font-medium">Student</th> : null}
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">AI score</th>
                    <th className="pb-3 font-medium">Submitted</th>
                    <th className="pb-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSubmissions.map((submission) => {
                    const assignmentTitle = submission.assignment_title || assignmentMap[submission.assignment]?.title || submission.assignment;
                    const studentLabel = submission.student_name || `${userMap[submission.student]?.first_name || ''} ${userMap[submission.student]?.last_name || ''}`.trim() || submission.student_email || submission.student;

                    return (
                      <tr key={submission.id}>
                        <td className="py-4 pr-4">
                          <div>
                            <p className="font-semibold text-slate-900">{assignmentTitle}</p>
                            <p className="text-xs text-slate-500">{submission.file_type?.toUpperCase() || 'FILE'} · {submission.id.slice(0, 8)}...</p>
                          </div>
                        </td>
                        {!isStudent ? <td className="py-4 pr-4 text-slate-600">{studentLabel}</td> : null}
                        <td className="py-4 pr-4"><StatusBadge value={submission.status} /></td>
                        <td className="py-4 pr-4 text-slate-600">{submission.ai_score ?? 'Pending'}</td>
                        <td className="py-4 pr-4 text-slate-600">{formatDateTime(submission.submitted_at)}</td>
                        <td className="py-4">
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => setSelectedSubmissionId(submission.id)}
                              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Details
                            </button>
                            {canManualEvaluate ? (
                              <button
                                onClick={() => triggerEvaluation(submission.id)}
                                disabled={evaluatingId === submission.id}
                                className="rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                              >
                                {evaluatingId === submission.id ? 'Queueing...' : 'Evaluate'}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No submissions found" description="Upload a submission or adjust the active search and status filters." />
          )}
        </SectionCard>

        <SectionCard title="Submission details" subtitle="Detailed OCR output, plagiarism information, and AI feedback for the selected submission.">
          {selectedSubmission ? (
            <div className="space-y-4 text-sm text-slate-600">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <p><span className="font-medium text-slate-900">Assignment:</span> {selectedSubmission.assignment_title || assignmentMap[selectedSubmission.assignment]?.title || selectedSubmission.assignment}</p>
                  <p><span className="font-medium text-slate-900">Student:</span> {selectedSubmission.student_name || selectedSubmission.student_email || user?.email}</p>
                  <p><span className="font-medium text-slate-900">AI score:</span> {selectedSubmission.ai_score ?? 'Pending'}</p>
                  <p><span className="font-medium text-slate-900">Plagiarism:</span> {selectedSubmission.plagiarism_score ?? 'Pending'}</p>
                  <p><span className="font-medium text-slate-900">Status:</span> <StatusBadge value={selectedSubmission.status} /></p>
                  <p><span className="font-medium text-slate-900">Submitted:</span> {formatDateTime(selectedSubmission.submitted_at)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => downloadReport(selectedSubmission.id, 'report')}
                    disabled={downloadingReportId === `report:${selectedSubmission.id}`}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {downloadingReportId === `report:${selectedSubmission.id}` ? 'Preparing PDF...' : 'Download grading PDF'}
                  </button>
                  <button
                    onClick={() => downloadReport(selectedSubmission.id, 'plagiarism')}
                    disabled={downloadingReportId === `plagiarism:${selectedSubmission.id}`}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {downloadingReportId === `plagiarism:${selectedSubmission.id}` ? 'Preparing PDF...' : 'Download plagiarism PDF'}
                  </button>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-slate-900">Extracted text</h3>
                <div className="mt-2 max-h-56 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 whitespace-pre-wrap">
                  {selectedSubmission.extracted_text || 'OCR text is not available yet. If the file was uploaded recently, wait for processing to complete and the page will refresh automatically.'}
                </div>
              </div>

              {selectedSubmission.evaluation?.raw_response?.fallback_mode ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  Fallback evaluation was used because the external AI provider was unavailable or quota-limited. The displayed score is a rubric-aware heuristic estimate based on question coverage, topic coverage, grammar, and reference alignment.
                </div>
              ) : null}

              {criterionEntries.length ? (
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Criterion score breakdown</h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {criterionEntries.map(([key, value]) => (
                      <div key={key} className="rounded-2xl bg-slate-50 p-3">
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{key.replaceAll('_', ' ')}</p>
                        <p className="mt-2 text-xl font-bold text-slate-900">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {questionBreakdown.length ? (
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Per-question scoring</h4>
                  <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead className="text-slate-500">
                        <tr>
                          <th className="pb-2 font-medium">Question</th>
                          <th className="pb-2 font-medium">Marks</th>
                          <th className="pb-2 font-medium">Awarded</th>
                          <th className="pb-2 font-medium">Coverage</th>
                          <th className="pb-2 font-medium">Feedback</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {questionBreakdown.map((item) => (
                          <tr key={item.question_number}>
                            <td className="py-2 pr-4 align-top font-medium text-slate-900">Q{item.question_number}</td>
                            <td className="py-2 pr-4 align-top text-slate-600">{item.marks}</td>
                            <td className="py-2 pr-4 align-top text-slate-600">{item.awarded_marks}</td>
                            <td className="py-2 pr-4 align-top text-slate-600">{Math.round((item.score_ratio || 0) * 100)}%</td>
                            <td className="py-2 align-top text-slate-600">{item.feedback}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {(rubricBreakdown.length || topicCoverage.topics?.length || grammarAnalysis.score !== undefined) ? (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-2xl border border-slate-100 p-4">
                    <h4 className="font-semibold text-slate-900">Rubric alignment</h4>
                    <ul className="mt-3 space-y-2 text-sm text-slate-600">
                      {rubricBreakdown.length ? rubricBreakdown.slice(0, 6).map((item, index) => (
                        <li key={`${item.criterion}-${index}`} className="rounded-xl bg-slate-50 px-3 py-2">
                          <span className="font-medium text-slate-900">{item.matched ? 'Matched' : 'Missing'}:</span> {item.criterion}
                        </li>
                      )) : <li className="rounded-xl bg-slate-50 px-3 py-2">No rubric criteria were available.</li>}
                    </ul>
                  </div>
                  <div className="rounded-2xl border border-slate-100 p-4">
                    <h4 className="font-semibold text-slate-900">Topic coverage</h4>
                    <div className="mt-3 space-y-3 text-sm text-slate-600">
                      <div>
                        <p className="font-medium text-emerald-700">Covered topics</p>
                        <p className="mt-1">{topicCoverage.covered_topics?.length ? topicCoverage.covered_topics.join(', ') : 'No major topics covered yet.'}</p>
                      </div>
                      <div>
                        <p className="font-medium text-amber-700">Missing topics</p>
                        <p className="mt-1">{topicCoverage.missing_topics?.length ? topicCoverage.missing_topics.join(', ') : 'No missing topics detected.'}</p>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-100 p-4">
                    <h4 className="font-semibold text-slate-900">Grammar analysis</h4>
                    <div className="mt-3 space-y-2 text-sm text-slate-600">
                      <p><span className="font-medium text-slate-900">Grammar score:</span> {grammarAnalysis.score ?? '—'} / 10</p>
                      <p><span className="font-medium text-slate-900">Word count:</span> {grammarAnalysis.word_count ?? '—'}</p>
                      <p><span className="font-medium text-slate-900">Average sentence length:</span> {grammarAnalysis.avg_sentence_length ?? '—'}</p>
                      {grammarAnalysis.notes?.length ? (
                        <ul className="list-disc space-y-1 pl-5">
                          {grammarAnalysis.notes.map((note, index) => (
                            <li key={`${note}-${index}`}>{note}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Strengths</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {(selectedSubmission.feedback?.strengths || selectedSubmission.evaluation?.strengths || []).map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                    {!(selectedSubmission.feedback?.strengths || selectedSubmission.evaluation?.strengths || []).length ? <li>No strengths available yet.</li> : null}
                  </ul>
                </div>
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Weaknesses</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {(selectedSubmission.feedback?.weaknesses || selectedSubmission.evaluation?.weaknesses || []).map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                    {!(selectedSubmission.feedback?.weaknesses || selectedSubmission.evaluation?.weaknesses || []).length ? <li>No weaknesses available yet.</li> : null}
                  </ul>
                </div>
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Recommendations</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {(selectedSubmission.feedback?.recommendations || selectedSubmission.evaluation?.recommendations || []).map((item, index) => (
                      <li key={`${item}-${index}`}>{item}</li>
                    ))}
                    {!(selectedSubmission.feedback?.recommendations || selectedSubmission.evaluation?.recommendations || []).length ? <li>No recommendations available yet.</li> : null}
                  </ul>
                </div>
              </div>

              {canManualEvaluate ? (
                <div className="rounded-2xl border border-slate-100 p-4">
                  <h4 className="font-semibold text-slate-900">Teacher grading review</h4>
                  <p className="mt-1 text-sm text-slate-500">Override the automatic result with a teacher-reviewed score and feedback.</p>
                  <form onSubmit={reviewForm.handleSubmit(saveTeacherReview)} className="mt-4 space-y-4">
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">Reviewed score</label>
                      <input type="number" step="0.01" {...reviewForm.register('ai_score', { required: true })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Strengths (one per line)</label>
                        <textarea rows="6" {...reviewForm.register('strengths_text')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Weaknesses (one per line)</label>
                        <textarea rows="6" {...reviewForm.register('weaknesses_text')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">Recommendations (one per line)</label>
                        <textarea rows="6" {...reviewForm.register('recommendations_text')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                      </div>
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">Teacher comments</label>
                      <textarea rows="4" {...reviewForm.register('teacher_comments')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                    </div>
                    <div className="flex justify-end">
                      <button disabled={saving} className="rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
                        {saving ? 'Saving review...' : 'Save teacher review'}
                      </button>
                    </div>
                  </form>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState title="Select a submission" description="Choose any submission from the table to inspect OCR output, plagiarism status, and AI feedback." />
          )}
        </SectionCard>
      </div>

      <Modal open={modalOpen} title={isStudent ? 'Upload assignment submission' : 'Upload a new submission'} onClose={() => setModalOpen(false)}>
        <form onSubmit={uploadForm.handleSubmit(submitUpload)} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Assignment</label>
            <select
              {...uploadForm.register('assignment', { required: 'Assignment is required' })}
              className="w-full rounded-2xl border border-slate-200 px-4 py-3"
            >
              <option value="">Select an assignment</option>
              {availableAssignments.map((assignment) => (
                <option key={assignment.id} value={assignment.id}>{assignment.title}</option>
              ))}
            </select>
            <FieldError error={uploadForm.formState.errors.assignment} />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Submission file</label>
            <input
              type="file"
              accept=".pdf,.docx,.png,.jpg,.jpeg"
              {...uploadForm.register('file', { required: 'A file is required' })}
              className="w-full rounded-2xl border border-slate-200 px-4 py-3"
            />
            <FieldError error={uploadForm.formState.errors.file} />
          </div>
          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
            Supported file types: PDF, DOCX, PNG, JPG, and JPEG. If you upload a new file for the same assignment, your previous submission will be replaced and re-evaluated automatically.
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
            <button disabled={saving} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Uploading...' : 'Upload submission'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
