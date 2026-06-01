export default function SectionCard({ title, subtitle, actions, children, className = '' }) {
  return (
    <section className={`rounded-2xl bg-white p-6 shadow-sm ${className}`.trim()}>
      {(title || subtitle || actions) && (
        <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            {title ? <h2 className="text-lg font-semibold text-slate-900">{title}</h2> : null}
            {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}
