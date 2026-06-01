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
import { formatDate } from '../utils/format';

export default function SchoolsPage() {
  const { user } = useAuth();
  const [schools, setSchools] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      address: '',
      subscription_plan: '',
      logo: null,
    },
  });

  const isSuperAdmin = user?.role === 'super_admin';

  const loadSchools = async () => {
    const [schoolsResponse, plansResponse] = await Promise.all([
      api.get('/schools/', { params: { page_size: 100 } }),
      api.get('/billing/plans/', { params: { page_size: 100 } }),
    ]);
    setSchools(extractResults(schoolsResponse.data));
    setPlans(extractResults(plansResponse.data));
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError('');
        await loadSchools();
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load schools.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const filteredSchools = useMemo(() => {
    const needle = search.toLowerCase();
    return schools.filter((school) => {
      return [school.name, school.email, school.phone, school.subscription_plan_name]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [schools, search]);

  const summary = useMemo(() => {
    const proCount = schools.filter((school) => school.subscription_plan_name === 'pro').length;
    const enterpriseCount = schools.filter((school) => school.subscription_plan_name === 'enterprise').length;
    return {
      total: schools.length,
      plans: plans.length,
      proCount,
      enterpriseCount,
    };
  }, [schools, plans]);

  const openCreate = () => {
    setEditingSchool(null);
    reset({
      name: '',
      email: '',
      phone: '',
      address: '',
      subscription_plan: plans[0]?.id || '',
      logo: null,
    });
    setModalOpen(true);
  };

  const openEdit = (school) => {
    setEditingSchool(school);
    reset({
      name: school.name,
      email: school.email,
      phone: school.phone || '',
      address: school.address || '',
      subscription_plan: school.subscription_plan,
      logo: null,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    try {
      setSaving(true);
      setError('');
      const payload = new FormData();
      payload.append('name', values.name);
      payload.append('email', values.email);
      payload.append('phone', values.phone || '');
      payload.append('address', values.address || '');
      payload.append('subscription_plan', values.subscription_plan);
      if (values.logo?.[0]) {
        payload.append('logo', values.logo[0]);
      }

      const config = { headers: { 'Content-Type': 'multipart/form-data' } };
      if (editingSchool) {
        await api.patch(`/schools/${editingSchool.id}/`, payload, config);
      } else {
        await api.post('/schools/', payload, config);
      }

      setModalOpen(false);
      await loadSchools();
    } catch (err) {
      const detail = err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to save school.';
      setError(detail);
    } finally {
      setSaving(false);
    }
  };

  const deleteSchool = async (schoolId) => {
    if (!window.confirm('Are you sure you want to delete this school?')) return;
    try {
      await api.delete(`/schools/${schoolId}/`);
      await loadSchools();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete school.');
    }
  };

  if (loading) return <LoadingState label="Loading schools..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Schools"
        description="Manage tenant schools, subscription plans, and school contact details."
        actions={isSuperAdmin ? [
          <button key="create" onClick={openCreate} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
            Add school
          </button>,
        ] : null}
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total schools" value={summary.total} helper="Tenants in this workspace" accent="brand" />
        <StatCard label="Available plans" value={summary.plans} helper="Subscription plans configured" accent="emerald" />
        <StatCard label="Pro schools" value={summary.proCount} helper="Schools on Pro tier" accent="amber" />
        <StatCard label="Enterprise schools" value={summary.enterpriseCount} helper="Schools on Enterprise tier" accent="rose" />
      </div>

      <SectionCard
        title="School directory"
        subtitle="Search, review, and maintain all school tenant records."
        actions={
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by school, email, phone, or plan"
            className="w-full rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100 lg:w-80"
          />
        }
      >
        {filteredSchools.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="pb-3 font-medium">School</th>
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Phone</th>
                  <th className="pb-3 font-medium">Plan</th>
                  <th className="pb-3 font-medium">Created</th>
                  <th className="pb-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSchools.map((school) => (
                  <tr key={school.id}>
                    <td className="py-4 pr-4">
                      <div>
                        <p className="font-semibold text-slate-900">{school.name}</p>
                        <p className="text-xs text-slate-500">{school.address || 'No address provided'}</p>
                      </div>
                    </td>
                    <td className="py-4 pr-4 text-slate-600">{school.email}</td>
                    <td className="py-4 pr-4 text-slate-600">{school.phone || '—'}</td>
                    <td className="py-4 pr-4"><StatusBadge value={school.subscription_plan_name} /></td>
                    <td className="py-4 pr-4 text-slate-600">{formatDate(school.created_at)}</td>
                    <td className="py-4">
                      <div className="flex flex-wrap gap-2">
                        {isSuperAdmin ? (
                          <>
                            <button onClick={() => openEdit(school)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                              Edit
                            </button>
                            <button onClick={() => deleteSchool(school.id)} className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                              Delete
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">View only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No schools found" description="Create a school or adjust the search filters to see results." />
        )}
      </SectionCard>

      <Modal
        open={modalOpen}
        title={editingSchool ? 'Edit school' : 'Create school'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">School name</label>
              <input {...register('name', { required: 'School name is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.name} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Email</label>
              <input type="email" {...register('email', { required: 'Email is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.email} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Phone</label>
              <input {...register('phone')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Subscription plan</label>
              <select {...register('subscription_plan', { required: 'Subscription plan is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3">
                <option value="">Select a plan</option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>{plan.name}</option>
                ))}
              </select>
              <FieldError error={errors.subscription_plan} />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Address</label>
            <textarea rows="4" {...register('address')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">Logo</label>
            <input type="file" accept="image/*" {...register('logo')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
            <button disabled={saving} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving...' : editingSchool ? 'Update school' : 'Create school'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
