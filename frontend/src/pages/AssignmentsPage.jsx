import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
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
import { formatDate, toDatetimeLocalValue } from '../utils/format';

const emptyQuestion = { question_number: 1, prompt: '', marks: 0, expected_answer: '' };

export default function AssignmentsPage() {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishingId, setPublishingId] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [referenceModal, setReferenceModal] = useState(false);
  const [referenceTarget, setReferenceTarget] = useState(null);

  const canCreateAssignments = ['teacher', 'school_admin'].includes(user?.role);

  const assignmentForm = useForm({
    defaultValues: {
      title: '',
      description: '',
      total_marks: 100,
      due_date: '',
      answer_key: '',
      grading_rubric: '',
      status: 'draft',
      questions: [emptyQuestion],
    },
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = assignmentForm;

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'questions',
  });

  const referenceForm = useForm({
    defaultValues: {
      chapter: '',
      file: null,
    },
  });

  const loadAssignments = async () => {
    const response = await api.get('/assignments/items/', { params: { page_size: 100 } });
    setAssignments(extractResults(response.data));
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError('');
        await loadAssignments();
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load assignments.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const filteredAssignments = useMemo(() => {
    const needle = search.toLowerCase();
    return assignments.filter((assignment) => {
      const matchesSearch = [assignment.title, assignment.description, assignment.teacher_name]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(needle));
      const matchesStatus = statusFilter ? assignment.status === statusFilter : true;
      return matchesSearch && matchesStatus;
    });
  }, [assignments, search, statusFilter]);

  const summary = useMemo(() => ({
    total: assignments.length,
    published: assignments.filter((item) => item.status === 'published').length,
    drafts: assignments.filter((item) => item.status === 'draft').length,
    references: assignments.reduce((sum, item) => sum + (item.reference_documents?.length || 0), 0),
  }), [assignments]);

  const openCreate = () => {
    setEditingAssignment(null);
    reset({
      title: '',
      description: '',
      total_marks: 100,
      due_date: '',
      answer_key: '',
      grading_rubric: '',
      status: 'draft',
      questions: [{ ...emptyQuestion }],
    });
    setModalOpen(true);
  };

  const openEdit = (assignment) => {
    setEditingAssignment(assignment);
    reset({
      title: assignment.title,
      description: assignment.description || '',
      total_marks: assignment.total_marks,
      due_date: toDatetimeLocalValue(assignment.due_date),
      answer_key: assignment.answer_key || '',
      grading_rubric: assignment.grading_rubric || '',
      status: assignment.status,
      questions: assignment.questions?.length
        ? assignment.questions.map((question, index) => ({
            question_number: question.question_number || index + 1,
            prompt: question.prompt || '',
            marks: question.marks || 0,
            expected_answer: question.expected_answer || '',
          }))
        : [{ ...emptyQuestion }],
    });
    setModalOpen(true);
  };

  const submitAssignment = async (values) => {
    try {
      setSaving(true);
      setError('');

      const sanitizedQuestions = values.questions.map((question, index) => ({
        question_number: Number(question.question_number || index + 1),
        prompt: question.prompt,
        marks: Number(question.marks || 0),
        expected_answer: question.expected_answer || '',
      }));

      const payload = {
        title: values.title,
        description: values.description,
        total_marks: Number(values.total_marks),
        due_date: new Date(values.due_date).toISOString(),
        teacher: editingAssignment?.teacher || user?.id,
        school: editingAssignment?.school || user?.school,
        answer_key: values.answer_key,
        grading_rubric: values.grading_rubric,
        status: values.status,
        questions: sanitizedQuestions,
      };

      if (editingAssignment) {
        await api.put(`/assignments/items/${editingAssignment.id}/`, payload);
      } else {
        await api.post('/assignments/items/', payload);
      }

      setModalOpen(false);
      await loadAssignments();
    } catch (err) {
      const detail = err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to save assignment.';
      setError(detail);
    } finally {
      setSaving(false);
    }
  };

  const publishAssignment = async (assignmentId) => {
    try {
      setPublishingId(assignmentId);
      await api.post(`/assignments/items/${assignmentId}/publish/`);
      await loadAssignments();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to publish assignment.');
    } finally {
      setPublishingId('');
    }
  };

  const deleteAssignment = async (assignmentId) => {
    if (!window.confirm('Are you sure you want to delete this assignment?')) return;
    try {
      await api.delete(`/assignments/items/${assignmentId}/`);
      await loadAssignments();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete assignment.');
    }
  };

  const openReferenceUpload = (assignment) => {
    setReferenceTarget(assignment);
    referenceForm.reset({ chapter: '', file: null });
    setReferenceModal(true);
  };

  const submitReference = async (values) => {
    if (!referenceTarget) return;

    try {
      setSaving(true);
      const formData = new FormData();
      formData.append('assignment', referenceTarget.id);
      formData.append('chapter', values.chapter || 'General');
      if (values.file?.[0]) {
        formData.append('file', values.file[0]);
      }

      await api.post('/assignments/references/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setReferenceModal(false);
      await loadAssignments();
    } catch (err) {
      setError(err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to upload reference document.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading assignments..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        description="Create assignments, define question-level expectations, publish work, and upload reference material for RAG evaluation."
        actions={canCreateAssignments ? [
          <button key="create" onClick={openCreate} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
            New assignment
          </button>,
        ] : null}
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assignments" value={summary.total} helper="Total assignments available" accent="brand" />
        <StatCard label="Published" value={summary.published} helper="Assignments visible to students" accent="emerald" />
        <StatCard label="Drafts" value={summary.drafts} helper="Assignments still being prepared" accent="amber" />
        <StatCard label="References" value={summary.references} helper="Uploaded reference documents" accent="rose" />
      </div>

      <SectionCard
        title="Assignment workspace"
        subtitle="Search assignments, review status, and manage reference documents."
        actions={
          <div className="flex flex-col gap-3 lg:flex-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search assignments"
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
            />
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        }
      >
        {filteredAssignments.length ? (
          <div className="space-y-4">
            {filteredAssignments.map((assignment) => (
              <div key={assignment.id} className="rounded-2xl border border-slate-100 p-5">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-lg font-semibold text-slate-900">{assignment.title}</h3>
                      <StatusBadge value={assignment.status} />
                    </div>
                    <p className="mt-2 max-w-3xl text-sm text-slate-600">{assignment.description || 'No description provided.'}</p>
                    <div className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2 xl:grid-cols-4">
                      <p><span className="font-medium text-slate-900">Due:</span> {formatDate(assignment.due_date)}</p>
                      <p><span className="font-medium text-slate-900">Marks:</span> {assignment.total_marks}</p>
                      <p><span className="font-medium text-slate-900">Questions:</span> {assignment.questions?.length || 0}</p>
                      <p><span className="font-medium text-slate-900">References:</span> {assignment.reference_documents?.length || 0}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canCreateAssignments ? (
                      <>
                        <button onClick={() => openEdit(assignment)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                          Edit
                        </button>
                        <button onClick={() => openReferenceUpload(assignment)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                          Upload reference
                        </button>
                        {assignment.status !== 'published' ? (
                          <button
                            onClick={() => publishAssignment(assignment.id)}
                            disabled={publishingId === assignment.id}
                            className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {publishingId === assignment.id ? 'Publishing...' : 'Publish'}
                          </button>
                        ) : null}
                        <button onClick={() => deleteAssignment(assignment.id)} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                          Delete
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">View only</span>
                    )}
                  </div>
                </div>

                {assignment.questions?.length ? (
                  <div className="mt-5 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead className="text-slate-500">
                        <tr>
                          <th className="pb-2 font-medium">#</th>
                          <th className="pb-2 font-medium">Prompt</th>
                          <th className="pb-2 font-medium">Marks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {assignment.questions.map((question) => (
                          <tr key={question.id || question.question_number}>
                            <td className="py-2 pr-4 text-slate-600">{question.question_number}</td>
                            <td className="py-2 pr-4 text-slate-600">{question.prompt}</td>
                            <td className="py-2 text-slate-600">{question.marks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No assignments found" description="Create an assignment or change the active filters to see results." />
        )}
      </SectionCard>

      <Modal open={modalOpen} title={editingAssignment ? 'Edit assignment' : 'Create assignment'} onClose={() => setModalOpen(false)} width="max-w-5xl">
        <form onSubmit={handleSubmit(submitAssignment)} className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Title</label>
              <input {...register('title', { required: 'Title is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.title} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Total marks</label>
              <input type="number" {...register('total_marks', { required: 'Total marks are required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.total_marks} />
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Description</label>
              <textarea rows="4" {...register('description')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Due date</label>
              <input type="datetime-local" {...register('due_date', { required: 'Due date is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.due_date} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Status</label>
              <select {...register('status')} className="w-full rounded-2xl border border-slate-200 px-4 py-3">
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Answer key</label>
              <textarea rows="5" {...register('answer_key')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Grading rubric</label>
              <textarea rows="5" {...register('grading_rubric')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-900">Questions</h3>
                <p className="text-sm text-slate-500">Define every question, marks allocation, and expected answer.</p>
              </div>
              <button
                type="button"
                onClick={() => append({ ...emptyQuestion, question_number: fields.length + 1 })}
                className="rounded-2xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Add question
              </button>
            </div>

            <div className="space-y-4">
              {fields.map((field, index) => (
                <div key={field.id} className="rounded-2xl bg-slate-50 p-4">
                  <div className="grid gap-4 md:grid-cols-[120px_1fr_120px]">
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">Number</label>
                      <input type="number" {...register(`questions.${index}.question_number`, { required: 'Required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">Prompt</label>
                      <textarea rows="3" {...register(`questions.${index}.prompt`, { required: 'Prompt is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">Marks</label>
                      <input type="number" {...register(`questions.${index}.marks`, { required: 'Required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                    </div>
                  </div>
                  <div className="mt-4">
                    <label className="mb-2 block text-sm font-medium text-slate-700">Expected answer</label>
                    <textarea rows="3" {...register(`questions.${index}.expected_answer`)} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  </div>
                  {fields.length > 1 ? (
                    <div className="mt-4 flex justify-end">
                      <button type="button" onClick={() => remove(index)} className="rounded-2xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">
                        Remove question
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
            <button disabled={saving} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving...' : editingAssignment ? 'Update assignment' : 'Create assignment'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={referenceModal} title={`Upload reference${referenceTarget ? `: ${referenceTarget.title}` : ''}`} onClose={() => setReferenceModal(false)}>
        <form onSubmit={referenceForm.handleSubmit(submitReference)} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Chapter / label</label>
            <input {...referenceForm.register('chapter')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" placeholder="Chapter 1" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Reference file</label>
            <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" {...referenceForm.register('file', { required: 'A file is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
            <FieldError error={referenceForm.formState.errors.file} />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setReferenceModal(false)} className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
            <button disabled={saving} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Uploading...' : 'Upload reference'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
