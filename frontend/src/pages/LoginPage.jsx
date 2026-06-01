import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import FieldError from '../components/FieldError';

export default function LoginPage() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      email: 'admin@example.com',
      password: 'ChangeMe123!',
    },
  });
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  if (user) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = async (values) => {
    try {
      setServerError('');
      await login(values);
      navigate('/');
    } catch (error) {
      setServerError(error.response?.data?.detail || 'Unable to sign in. Please verify your credentials.');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="grid w-full max-w-6xl gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="hidden rounded-3xl border border-white/10 bg-white/5 p-10 text-white shadow-2xl lg:block">
          <p className="text-sm uppercase tracking-[0.25em] text-white/50">Academic AI SaaS</p>
          <h1 className="mt-4 text-4xl font-bold leading-tight">Grade assignments faster with OCR, RAG, plagiarism detection, and AI feedback.</h1>
          <p className="mt-6 text-base text-white/70">
            Manage schools, teachers, students, assignments, and submissions in one secure multi-tenant platform.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {[
              'Multi-tenant school management',
              'Assignment authoring with rubrics',
              'OCR + AI evaluation pipeline',
              'Analytics dashboards by role',
            ].map((feature) => (
              <div key={feature} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/80">
                {feature}
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="rounded-3xl bg-white p-8 shadow-2xl sm:p-10">
          <p className="text-sm uppercase tracking-[0.25em] text-brand-600">Welcome back</p>
          <h2 className="mt-3 text-3xl font-bold text-slate-900">Sign in to your workspace</h2>
          <p className="mt-2 text-sm text-slate-500">Use your email and password to access the AI Assignment Checker dashboard.</p>

          {serverError ? (
            <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {serverError}
            </div>
          ) : null}

          <div className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Email address</label>
              <input
                {...register('email', { required: 'Email is required' })}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                placeholder="admin@example.com"
              />
              <FieldError error={errors.email} />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Password</label>
              <input
                type="password"
                {...register('password', { required: 'Password is required' })}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                placeholder="••••••••"
              />
              <FieldError error={errors.password} />
            </div>
          </div>

          <button
            disabled={isSubmitting}
            className="mt-8 w-full rounded-2xl bg-brand-600 px-4 py-3 font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>

          <div className="mt-6 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-800">Starter admin credentials</p>
            <p className="mt-2">Email: admin@example.com</p>
            <p>Password: ChangeMe123!</p>
          </div>
        </form>
      </div>
    </div>
  );
}
