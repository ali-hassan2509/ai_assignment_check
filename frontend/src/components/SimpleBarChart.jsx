export default function SimpleBarChart({ title, subtitle, data = [], emptyLabel = 'No chart data available yet.' }) {
  const max = Math.max(...data.map((item) => Number(item.value || 0)), 0);

  return (
    <div className="rounded-2xl border border-slate-100 p-4">
      <div className="mb-4">
        <h4 className="font-semibold text-slate-900">{title}</h4>
        {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
      </div>

      {data.length ? (
        <div className="space-y-3">
          {data.map((item) => {
            const percentage = max ? Math.max(6, Math.round((Number(item.value || 0) / max) * 100)) : 0;
            return (
              <div key={`${item.label}-${item.value}`}>
                <div className="mb-1 flex items-center justify-between text-sm text-slate-600">
                  <span>{item.label}</span>
                  <span className="font-medium text-slate-900">{item.value}</span>
                </div>
                <div className="h-3 rounded-full bg-slate-100">
                  <div className="h-3 rounded-full bg-brand-600" style={{ width: `${percentage}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-slate-500">{emptyLabel}</p>
      )}
    </div>
  );
}
