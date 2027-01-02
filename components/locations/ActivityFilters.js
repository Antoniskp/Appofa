export default function ActivityFilters({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="mb-4 flex flex-wrap gap-2">
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={option.value === value}
          className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white"
          onClick={() => onChange(option.value)}>
          {option.label} ({option.count})
        </button>
      ))}
    </div>
  );
}
