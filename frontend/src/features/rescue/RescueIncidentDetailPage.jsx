import React from 'react';
import { useParams, Link } from 'react-router-dom';
import RescueLayout from '../../layouts/RescueLayout.jsx';
import { useIncident, useIncidentCommand } from '../incidents/hooks.js';
import { QueryState } from '../../shared/components/QueryState.jsx';
import { ActionBar } from '../incidents/components/ActionBar.jsx';
import { AuthenticatedImage } from '../../shared/components/AuthenticatedImage.jsx';
import { STATUS_LABELS } from '../../shared/constants/incident.js';

export function RescueIncidentDetailPage() {
  const { id } = useParams();
  const query = useIncident(id);
  const commands = useIncidentCommand(id);
  const inc = query.data;

  return (
    <RescueLayout>
      <div className="max-w-3xl mx-auto space-y-5">
        <Link to="/rescue" className="text-xs font-semibold text-blue-700 hover:underline">
          ← Back to Rescue Dashboard
        </Link>

        <QueryState query={query}>
          {inc && (
            <div className="p-5 rounded-panel border border-line bg-white dark:bg-surfaceDark-panel space-y-4">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {STATUS_LABELS[inc.status] || inc.status} · {inc.severity.toUpperCase()} · {inc.category}
                </div>
                <h1 className="text-xl font-extrabold">{inc.title}</h1>
              </div>

              <p className="text-sm text-slate-700 dark:text-slate-300">{inc.description}</p>

              {inc.location && (
                <div className="text-xs font-mono text-slate-600">
                  Location: {inc.location.address || `${inc.location.lat?.toFixed(4)}, ${inc.location.lng?.toFixed(4)}`}
                </div>
              )}

              {inc.reporterContact && (
                <div className="p-3 rounded-control bg-blue-50 border border-blue-200 text-xs text-blue-950">
                  Reporter Contact: <strong>{inc.reporterContact.name}</strong>{' '}
                  {inc.reporterContact.phone && `(${inc.reporterContact.phone})`}
                </div>
              )}

              {inc.aiAnalysis?.summary && (
                <div className="p-3 rounded-control bg-slate-50 border border-line text-xs">
                  <strong>Triage Summary:</strong> {inc.aiAnalysis.summary}
                </div>
              )}

              <ActionBar incident={inc} commands={commands} onConflict={() => query.refetch()} />

              {inc.attachments?.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                  {inc.attachments.map((a) => (
                    <AuthenticatedImage
                      key={a.fileId}
                      url={`/files/${a.fileId}`}
                      alt="Incident photo"
                      className="rounded-control border border-line max-h-40 object-cover"
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </QueryState>
      </div>
    </RescueLayout>
  );
}

export default RescueIncidentDetailPage;
