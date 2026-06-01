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
import { formatDate, roleLabel } from '../utils/format';

const roleOptions = [
  { value: 'school_admin', label: 'School Admin' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'student', label: 'Student' },
  { value: 'super_admin', label: 'Super Admin' },
];

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  const canManageUsers = ['super_admin', 'school_admin'].includes(currentUser?.role);
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      role: 'student',
      school: currentUser?.school || '',
      password: '',
      is_active: true,
    },
  });

  const selectedRole = watch('role');

  const loadUsers = async () => {
    const [usersResponse, schoolsResponse] = await Promise.all([
      api.get('/auth/users/', { params: { page_size: 100 } }),
      api.get('/schools/', { params: { page_size: 100 } }),
    ]);
    setUsers(extractResults(usersResponse.data));
    setSchools(extractResults(schoolsResponse.data));
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError('');
        await loadUsers();
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load users.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const filteredUsers = useMemo(() => {
    const needle = search.toLowerCase();
    return users.filter((entry) => {
      const matchesSearch = [entry.first_name, entry.last_name, entry.email, entry.school_name]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(needle));
      const matchesRole = roleFilter ? entry.role === roleFilter : true;
      return matchesSearch && matchesRole;
    });
  }, [users, search, roleFilter]);

  const summary = useMemo(() => ({
    total: users.length,
    teachers: users.filter((entry) => entry.role === 'teacher').length,
    students: users.filter((entry) => entry.role === 'student').length,
    active: users.filter((entry) => entry.is_active).length,
  }), [users]);

  const openCreate = () => {
    setEditingUser(null);
    reset({
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      role: 'student',
      school: currentUser?.school || '',
      password: '',
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (entry) => {
    setEditingUser(entry);
    reset({
      first_name: entry.first_name,
      last_name: entry.last_name,
      email: entry.email,
      phone: entry.phone || '',
      role: entry.role,
      school: entry.school || currentUser?.school || '',
      password: '',
      is_active: entry.is_active,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    try {
      setSaving(true);
      setError('');

      if (editingUser) {
        const payload = {
          first_name: values.first_name,
          last_name: values.last_name,
          email: values.email,
          phone: values.phone,
          role: values.role,
          school: isSuperAdmin ? values.school || null : currentUser?.school || null,
          is_active: values.is_active,
        };
        await api.patch(`/auth/users/${editingUser.id}/`, payload);
      } else {
        const payload = {
          first_name: values.first_name,
          last_name: values.last_name,
          email: values.email,
          phone: values.phone,
          role: values.role,
          school: isSuperAdmin ? values.school || null : currentUser?.school || null,
          password: values.password,
        };
        await api.post('/auth/users/', payload);
      }

      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      const detail = err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to save user.';
      setError(detail);
    } finally {
      setSaving(false);
    }
  };

  const deleteUser = async (userId) => {
    if (!window.confirm('Are you sure you want to delete this user?')) return;
    try {
      await api.delete(`/auth/users/${userId}/`);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Unable to delete user.');
    }
  };

  if (loading) return <LoadingState label="Loading users..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Create and manage school administrators, teachers, and students with role-based access control."
        actions={canManageUsers ? [
          <button key="create" onClick={openCreate} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
            Add user
          </button>,
        ] : null}
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={summary.total} helper="Users visible in your workspace" accent="brand" />
        <StatCard label="Teachers" value={summary.teachers} helper="Teaching staff" accent="emerald" />
        <StatCard label="Students" value={summary.students} helper="Student accounts" accent="amber" />
        <StatCard label="Active accounts" value={summary.active} helper="Currently enabled users" accent="rose" />
      </div>

      <SectionCard
        title="User directory"
        subtitle="Search by name or email, and filter by role."
        actions={
          <div className="flex flex-col gap-3 lg:flex-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search users"
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
            />
            <select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
            >
              <option value="">All roles</option>
              {roleOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
        }
      >
        {filteredUsers.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="pb-3 font-medium">Name</th>
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Role</th>
                  <th className="pb-3 font-medium">School</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Created</th>
                  <th className="pb-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-4 pr-4">
                      <p className="font-semibold text-slate-900">{entry.first_name} {entry.last_name}</p>
                      <p className="text-xs text-slate-500">{entry.phone || 'No phone number'}</p>
                    </td>
                    <td className="py-4 pr-4 text-slate-600">
                      <div className="flex flex-col gap-1">
                        <span>{entry.email}</span>
                        <span className={`text-xs ${entry.is_email_verified ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {entry.is_email_verified ? 'Email verified' : 'Email pending'}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 pr-4"><StatusBadge value={entry.role} /></td>
                    <td className="py-4 pr-4 text-slate-600">{entry.school_name || 'Global'}</td>
                    <td className="py-4 pr-4">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${entry.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                        {entry.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-4 pr-4 text-slate-600">{formatDate(entry.created_at)}</td>
                    <td className="py-4">
                      <div className="flex flex-wrap gap-2">
                        {canManageUsers ? (
                          <>
                            <button onClick={() => openEdit(entry)} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                              Edit
                            </button>
                            <button onClick={() => deleteUser(entry.id)} className="rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50">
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
          <EmptyState title="No users found" description="Adjust the filters or create a new user to populate this list." />
        )}
      </SectionCard>

      <Modal open={modalOpen} title={editingUser ? 'Edit user' : 'Create user'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">First name</label>
              <input {...register('first_name', { required: 'First name is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.first_name} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Last name</label>
              <input {...register('last_name', { required: 'Last name is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              <FieldError error={errors.last_name} />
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
              <label className="mb-2 block text-sm font-medium text-slate-700">Role</label>
              <select {...register('role', { required: 'Role is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3">
                {roleOptions
                  .filter((option) => currentUser?.role === 'school_admin' ? option.value !== 'super_admin' : true)
                  .map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
              </select>
              <FieldError error={errors.role} />
            </div>

            {isSuperAdmin ? (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">School</label>
                <select {...register('school')} className="w-full rounded-2xl border border-slate-200 px-4 py-3">
                  <option value="">No school</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>{school.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">School</label>
                <input value={currentUser?.school_name || 'Assigned automatically'} readOnly className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3" />
              </div>
            )}

            {!editingUser ? (
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">Temporary password</label>
                <input type="password" {...register('password', { required: 'Password is required', minLength: { value: 8, message: 'Password must be at least 8 characters' } })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                <FieldError error={errors.password} />
              </div>
            ) : null}
          </div>

          {editingUser ? (
            <label className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <input type="checkbox" {...register('is_active')} className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
              Keep this user account active
            </label>
          ) : null}

          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-900">Selected role</p>
            <p className="mt-1">{roleLabel(selectedRole)} users receive permissions based on their role and school assignment.</p>
          </div>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
              Cancel
            </button>
            <button disabled={saving} className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {saving ? 'Saving...' : editingUser ? 'Update user' : 'Create user'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
