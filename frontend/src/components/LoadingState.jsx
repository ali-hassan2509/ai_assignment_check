export default function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex min-h-[200px] items-center justify-center rounded-2xl bg-white shadow-sm">
      <div className="flex items-center gap-3 text-slate-500">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
        <span className="text-sm font-medium">{label}</span>
      </div>
    </div>
  );
}
