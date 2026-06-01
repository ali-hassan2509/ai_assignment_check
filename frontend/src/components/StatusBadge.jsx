import { capitalize } from '../utils/format';

const STATUS_STYLES = {
  draft: 'bg-slate-100 text-slate-700',
  published: 'bg-emerald-100 text-emerald-700',
  closed: 'bg-rose-100 text-rose-700',
  pending: 'bg-amber-100 text-amber-700',
  processing: 'bg-sky-100 text-sky-700',
  completed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-rose-100 text-rose-700',
  evaluating: 'bg-indigo-100 text-indigo-700',
  evaluated: 'bg-emerald-100 text-emerald-700',
  ocr_completed: 'bg-sky-100 text-sky-700',
  success: 'bg-emerald-100 text-emerald-700',
  sent: 'bg-emerald-100 text-emerald-700',
  free: 'bg-slate-100 text-slate-700',
  pro: 'bg-violet-100 text-violet-700',
  enterprise: 'bg-amber-100 text-amber-700',
  super_admin: 'bg-rose-100 text-rose-700',
  school_admin: 'bg-violet-100 text-violet-700',
  teacher: 'bg-sky-100 text-sky-700',
  student: 'bg-emerald-100 text-emerald-700',
};

export default function StatusBadge({ value }) {
  const normalized = `${value || ''}`.toLowerCase();
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[normalized] || 'bg-slate-100 text-slate-700'}`}>
      {capitalize(value)}
    </span>
  );
}
