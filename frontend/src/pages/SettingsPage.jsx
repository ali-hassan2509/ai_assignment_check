import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import api from '../api/client';
import FieldError from '../components/FieldError';
import LoadingState from '../components/LoadingState';
import PageHeader from '../components/PageHeader';
import SectionCard from '../components/SectionCard';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage() {
  const { user, refreshCurrentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [error, setError] = useState('');

  const profileForm = useForm({
    defaultValues: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      profile_picture: null,
    },
  });

  const passwordForm = useForm({
    defaultValues: {
      old_password: '',
      new_password: '',
    },
  });

  useEffect(() => {
    const hydrate = async () => {
      try {
        setLoading(true);
        const currentUser = await refreshCurrentUser();
        profileForm.reset({
          first_name: currentUser?.first_name || '',
          last_name: currentUser?.last_name || '',
          email: currentUser?.email || '',
          phone: currentUser?.phone || '',
          profile_picture: null,
        });
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load your profile settings.');
      } finally {
        setLoading(false);
      }
    };

    hydrate();
  }, [profileForm, refreshCurrentUser]);

  const saveProfile = async (values) => {
    try {
      setError('');
      setProfileMessage('');
      const formData = new FormData();
      formData.append('first_name', values.first_name);
      formData.append('last_name', values.last_name);
      formData.append('email', values.email);
      formData.append('phone', values.phone || '');
      if (values.profile_picture?.[0]) {
        formData.append('profile_picture', values.profile_picture[0]);
      }

      await api.patch('/auth/me/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      await refreshCurrentUser();
      setProfileMessage('Profile updated successfully.');
    } catch (err) {
      setError(err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to update profile.');
    }
  };

  const changePassword = async (values) => {
    try {
      setError('');
      setPasswordMessage('');
      await api.post('/auth/change-password/', values);
      passwordForm.reset();
      setPasswordMessage('Password changed successfully.');
    } catch (err) {
      setError(err.response?.data?.detail || Object.values(err.response?.data || {}).flat().join(' ') || 'Unable to change password.');
    }
  };

  if (loading) return <LoadingState label="Loading settings..." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your account details, security settings, and platform profile preferences."
      />

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[0.75fr_1.25fr]">
        <SectionCard title="Account summary" subtitle="Your current platform identity and tenant context.">
          <div className="space-y-4 text-sm text-slate-600">
            <div>
              <p className="text-slate-500">Name</p>
              <p className="font-semibold text-slate-900">{user?.first_name} {user?.last_name}</p>
            </div>
            <div>
              <p className="text-slate-500">Email</p>
              <p className="font-semibold text-slate-900">{user?.email}</p>
            </div>
            <div>
              <p className="text-slate-500">Role</p>
              <div className="mt-1"><StatusBadge value={user?.role} /></div>
            </div>
            <div>
              <p className="text-slate-500">School</p>
              <p className="font-semibold text-slate-900">{user?.school_name || 'Global account'}</p>
            </div>
            <div>
              <p className="text-slate-500">Email verification</p>
              <p className={`font-semibold ${user?.is_email_verified ? 'text-emerald-600' : 'text-amber-600'}`}>
                {user?.is_email_verified ? 'Verified' : 'Pending verification'}
              </p>
            </div>
          </div>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="Profile settings" subtitle="Update your identity, contact information, and profile image.">
            <form onSubmit={profileForm.handleSubmit(saveProfile)} className="space-y-5">
              {profileMessage ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{profileMessage}</div> : null}
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">First name</label>
                  <input {...profileForm.register('first_name', { required: 'First name is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  <FieldError error={profileForm.formState.errors.first_name} />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Last name</label>
                  <input {...profileForm.register('last_name', { required: 'Last name is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  <FieldError error={profileForm.formState.errors.last_name} />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Email</label>
                  <input type="email" {...profileForm.register('email', { required: 'Email is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  <FieldError error={profileForm.formState.errors.email} />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Phone</label>
                  <input {...profileForm.register('phone')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                </div>
              </div>
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">Profile picture</label>
                <input type="file" accept="image/*" {...profileForm.register('profile_picture')} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
              </div>
              <div className="flex justify-end">
                <button className="rounded-2xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
                  Save profile
                </button>
              </div>
            </form>
          </SectionCard>

          <SectionCard title="Security" subtitle="Change your password and keep your account secure.">
            <form onSubmit={passwordForm.handleSubmit(changePassword)} className="space-y-5">
              {passwordMessage ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{passwordMessage}</div> : null}
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">Current password</label>
                  <input type="password" {...passwordForm.register('old_password', { required: 'Current password is required' })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  <FieldError error={passwordForm.formState.errors.old_password} />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">New password</label>
                  <input type="password" {...passwordForm.register('new_password', { required: 'New password is required', minLength: { value: 8, message: 'Use at least 8 characters' } })} className="w-full rounded-2xl border border-slate-200 px-4 py-3" />
                  <FieldError error={passwordForm.formState.errors.new_password} />
                </div>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                Tip: use a long unique password and update it regularly for better security.
              </div>
              <div className="flex justify-end">
                <button className="rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
                  Change password
                </button>
              </div>
            </form>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
