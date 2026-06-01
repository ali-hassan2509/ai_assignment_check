export default function StatCard({ label, value, helper, accent = 'brand' }) {
  const accentStyles = {
    brand: 'from-brand-500 to-indigo-500',
    emerald: 'from-emerald-500 to-teal-500',
    amber: 'from-amber-500 to-orange-500',
    rose: 'from-rose-500 to-pink-500',
  };

  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <div className={`h-1 bg-gradient-to-r ${accentStyles[accent] || accentStyles.brand}`} />
      <div className="p-5">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
        {helper ? <p className="mt-2 text-sm text-slate-500">{helper}</p> : null}
      </div>
    </div>
  );
}
