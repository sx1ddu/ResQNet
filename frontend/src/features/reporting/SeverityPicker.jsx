import React from 'react';

const SEVERITY_OPTIONS = [
  { value: 'low', label: 'Low', desc: 'Advisory / minor issue' },
  { value: 'medium', label: 'Medium', desc: 'Needs local attention' },
  { value: 'high', label: 'High', desc: 'Urgent safety risk' },
  { value: 'critical', label: 'Life-threatening', desc: 'Immediate rescue needed' },
];

export function SeverityPicker({ value, onChange, isSos = false, suggested = null }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span id="severity-picker-label" className="text-xs font-semibold">
          Urgency Assessment <span className="font-normal text-slate-500">(optional)</span>
        </span>
        {suggested && (
          <span className="text-[11px] font-mono text-slate-500">
            Suggested: <strong className="uppercase">{suggested}</strong>
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-labelledby="severity-picker-label">
        {SEVERITY_OPTIONS.map((opt) => {
          const disabled = isSos && (opt.value === 'low' || opt.value === 'medium');
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onChange(active ? null : opt.value)}
              className={`p-2.5 rounded-control border text-left transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-950 font-semibold'
                  : 'border-line bg-white dark:bg-ink-950 text-slate-700 dark:text-slate-200'
              } ${disabled ? 'opacity-40 cursor-not-allowed' : 'hover:border-slate-400'}`}
            >
              <div className="text-xs font-bold">{opt.label}</div>
              <div className="text-[10px] text-slate-500">{opt.desc}</div>
            </button>
          );
        })}
      </div>
      {isSos && (
        <p className="text-[11px] text-coral-700 font-medium">
          SOS emergencies always enforce a minimum severity of High. Leave urgency unselected if you are not sure.
        </p>
      )}
    </div>
  );
}
