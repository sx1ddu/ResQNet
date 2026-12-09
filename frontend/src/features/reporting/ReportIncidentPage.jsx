import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CitizenLayout from '../../layouts/CitizenLayout.jsx';
import { CATEGORIES } from '../../shared/constants/incident.js';
import { VALIDATION as LIMITS } from '../../shared/constants/validation.js';
import { incidentsApi } from '../incidents/api.js';
import { LocationPicker } from './LocationPicker.jsx';
import { SeverityPicker } from './SeverityPicker.jsx';
import { useReportSubmission } from './useReportSubmission.js';

export function ReportIncidentPage() {
  const navigate = useNavigate();
  const { submit, status, error, createdIncident } = useReportSubmission();

  const [type, setType] = useState('incident_report');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('other');
  const [reportedSeverity, setReportedSeverity] = useState(null);
  const [location, setLocation] = useState(null);
  const [reporterLocation, setReporterLocation] = useState(null);
  const [aiPreview, setAiPreview] = useState(null);
  const [attachmentIds, setAttachmentIds] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');

  const handleModeSwitch = (nextType) => {
    setType(nextType);
    if (nextType === 'sos') {
      if (!title.trim()) setTitle('SOS Emergency');
      setReportedSeverity('critical');
    }
  };

  const handleDescriptionBlur = async () => {
    if (title.trim().length < 3 || description.trim().length < 10) return;
    try {
      const preview = await incidentsApi.classifyDraft({
        title: title.trim(),
        description: description.trim(),
        type,
      });
      setAiPreview(preview);
      if (category === 'other' && preview.suggestedCategory) {
        setCategory(preview.suggestedCategory);
      }
    } catch {
      // non-blocking preview
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || attachmentIds.length >= LIMITS.MAX_INCIDENT_ATTACHMENTS) return;
    setUploading(true);
    try {
      const res = await incidentsApi.uploadFile(file, 'incident_photo');
      setAttachmentIds((prev) => [...prev, res.fileId]);
    } catch (err) {
      setFormError(err.message || 'Unable to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!location || location.lng == null || location.lat == null) {
      setFormError('Please select the emergency location using GPS or clicking on the map.');
      return;
    }

    const payload = {
      type,
      title: title.trim(),
      description: description.trim(),
      // 'other' and an unset urgency are not sent: the server then relies on the SOS floor and
      // the classifier instead of a silently pre-selected value.
      ...(category && category !== 'other' ? { category } : {}),
      ...(reportedSeverity ? { reportedSeverity } : {}),
      location,
      ...(reporterLocation ? { reporterLocation } : {}),
      ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
    };

    try {
      const created = await submit(payload);
      if (created) {
        setTimeout(() => navigate('/citizen'), 800);
      }
    } catch (err) {
      setFormError(err.message || 'Unable to submit incident.');
    }
  };

  return (
    <CitizenLayout>
      <div className="max-w-3xl mx-auto space-y-6 py-4">
        <div>
          <div className="text-[11px] font-mono font-bold uppercase text-coral-700 tracking-wider">
            Incident Reporting
          </div>
          <h1 className="text-2xl font-extrabold text-ink-950 dark:text-white">
            Report an Emergency
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Your description may be processed by an automated assistant to help triage. For immediate life-threatening emergencies, call 112.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleModeSwitch('sos')}
            className={`p-4 rounded-panel border-2 text-left transition-colors ${
              type === 'sos'
                ? 'border-coral-600 bg-coral-50 text-coral-950'
                : 'border-line bg-white dark:bg-surfaceDark-panel'
            }`}
          >
            <div className="text-sm font-extrabold text-coral-700">SOS EMERGENCY</div>
            <div className="text-xs text-slate-600 mt-0.5">Immediate life-safety threat</div>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('incident_report')}
            className={`p-4 rounded-panel border-2 text-left transition-colors ${
              type === 'incident_report'
                ? 'border-blue-700 bg-blue-50 text-blue-950'
                : 'border-line bg-white dark:bg-surfaceDark-panel'
            }`}
          >
            <div className="text-sm font-extrabold">Standard Incident Report</div>
            <div className="text-xs text-slate-600 mt-0.5">Hazard, damage, or request</div>
          </button>
        </div>

        {(formError || error) && (
          <div role="alert" className="p-3.5 rounded-control bg-coral-50 border border-coral-300 text-coral-900 text-xs">
            {formError || error?.message}
          </div>
        )}

        {status === 'retrying' && (
          <div role="status" className="p-3.5 rounded-control bg-amber-50 border border-amber-300 text-amber-900 text-xs">
            Connection problem – retrying safely. Retries reuse the same request key, so no duplicate report will be created…
          </div>
        )}

        {status === 'sent' && createdIncident && (
          <div role="status" className="p-3.5 rounded-control bg-teal-50 border border-teal-300 text-teal-900 text-xs font-semibold">
            Sent ✓ (Reference #{createdIncident.id.slice(-6).toUpperCase()})
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 bg-white dark:bg-surfaceDark-panel p-5 rounded-panel border border-line dark:border-surfaceDark-border">
          <div>
            <label htmlFor="report-title" className="block text-xs font-semibold mb-1">
              Title
            </label>
            <input
              id="report-title"
              type="text"
              required
              minLength={LIMITS.TITLE_MIN}
              maxLength={LIMITS.TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Brief summary of the incident"
              className="w-full rounded-control border border-line dark:border-surfaceDark-border bg-white dark:bg-ink-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="report-desc" className="block text-xs font-semibold mb-1">
              What is happening?
            </label>
            <textarea
              id="report-desc"
              rows={4}
              required
              minLength={LIMITS.DESCRIPTION_MIN}
              maxLength={LIMITS.DESCRIPTION_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={handleDescriptionBlur}
              placeholder="Describe people affected, hazards, and access details…"
              className="w-full rounded-control border border-line dark:border-surfaceDark-border bg-white dark:bg-ink-950 px-3 py-2 text-sm"
            />
          </div>

          {aiPreview && (
            <div className="p-3 rounded-control bg-slate-50 dark:bg-ink-950 border border-line text-xs space-y-1">
              <div className="font-mono font-bold text-slate-700 dark:text-slate-200">
                Triage suggestion ({aiPreview.source}): {aiPreview.suggestedCategory} · {aiPreview.suggestedSeverity}
              </div>
              <p className="text-slate-500">{aiPreview.disclaimer}</p>
            </div>
          )}

          <div>
            <label htmlFor="report-category" className="block text-xs font-semibold mb-1">
              Category
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-control border border-line dark:border-surfaceDark-border bg-white dark:bg-ink-950 px-3 py-2 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.charAt(0).toUpperCase() + c.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <SeverityPicker
            value={reportedSeverity}
            onChange={setReportedSeverity}
            isSos={type === 'sos'}
            suggested={aiPreview?.suggestedSeverity}
          />

          <LocationPicker
            value={location}
            onChange={setLocation}
            onReporterFix={setReporterLocation}
          />

          <div>
            <label htmlFor="report-photo" className="block text-xs font-semibold mb-1">
              Photo Attachment (optional, up to 3 PNG/JPEG files)
            </label>
            <input
              id="report-photo"
              type="file"
              accept="image/png,image/jpeg"
              disabled={uploading || attachmentIds.length >= LIMITS.MAX_INCIDENT_ATTACHMENTS}
              onChange={handlePhotoUpload}
              className="text-xs"
            />
            {attachmentIds.length > 0 && (
              <p className="text-[11px] font-mono text-teal-700 mt-1">
                {attachmentIds.length} attachment(s) uploaded.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={status === 'sending' || status === 'retrying'}
            className="w-full py-2.5 px-4 rounded-control bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm disabled:opacity-50"
          >
            {status === 'sending' || status === 'retrying' ? 'Sending…' : 'Submit Report'}
          </button>
        </form>
      </div>
    </CitizenLayout>
  );
}

export default ReportIncidentPage;
