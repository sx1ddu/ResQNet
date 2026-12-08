import React from 'react';

const DEMO_ACCOUNTS = [
  { label: 'Citizen', email: 'citizen@demo.resqnet.app', role: 'Citizen' },
  { label: 'EOC Control', email: 'eoc@demo.resqnet.app', role: 'EOC Operations' },
  { label: 'Rescue Team', email: 'rescue@demo.resqnet.app', role: 'Responder' },
  { label: 'Hospital', email: 'hospital@demo.resqnet.app', role: 'Facility (Beds)' },
  { label: 'Shelter', email: 'shelter@demo.resqnet.app', role: 'Facility (Occupants)' },
  { label: 'Volunteer', email: 'volunteer@demo.resqnet.app', role: 'Community' },
];

export default function DemoAccountsPanel({ selectedEmail, onSelect }) {
  const demoPassword = import.meta.env.VITE_DEMO_PASSWORD || '';

  return (
    <div className="rounded-panel border border-line bg-white p-4.5 space-y-3 shadow-panel">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
          Quick Demo Access Accounts
        </span>
        <span className="text-[10px] font-mono text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
          DEMO MODE ONLY
        </span>
      </div>
      <p className="text-[11px] text-slate-500 leading-normal">
        Click any seeded demo account below to populate credentials for evaluation:
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {DEMO_ACCOUNTS.map((acc) => (
          <button
            key={acc.email}
            type="button"
            onClick={() => onSelect(acc.email, demoPassword)}
            className={`p-2 rounded-control border text-left transition-colors ${
              selectedEmail === acc.email
                ? 'bg-blue-100 border-blue-700 text-blue-900 font-bold'
                : 'border-line hover:border-slate-400 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <p className="text-xs font-semibold truncate">{acc.label}</p>
            <p className="text-[10px] text-slate-400 truncate font-mono">{acc.role}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
