import React from 'react';
import PublicLayout from '../../layouts/PublicLayout.jsx';

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto space-y-4 py-6">
        <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">Privacy & Data Handling Notice</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          ResQNet is a student portfolio demonstration platform modelling emergency coordination. It is not a certified or operational emergency service.
        </p>
        <div className="p-4 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-2 text-xs text-slate-700 dark:text-slate-300">
          <p><strong>Role-Projected Visibility:</strong> Reporter identities, phone numbers, and descriptions are restricted to the reporter, assigned rescue teams, and Emergency Operations Center operators.</p>
          <p><strong>Public Projections:</strong> Nearby citizen maps round incident coordinates to approximately 110 meters and exclude reporter identities and descriptions.</p>
          <p><strong>Automated Triage:</strong> When enabled, incident descriptions are stripped of phone numbers, emails, and flat/unit numbers before optional AI triage classification.</p>
        </div>
      </div>
    </PublicLayout>
  );
}

export default PrivacyPage;
