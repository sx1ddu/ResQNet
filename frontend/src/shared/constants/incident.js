export const OPEN_STATUSES = ['reported', 'acknowledged', 'dispatched', 'in_progress'];
export const ALL_STATUSES = ['reported', 'acknowledged', 'dispatched', 'in_progress', 'resolved', 'merged', 'rejected'];
export const CATEGORIES = ['flood', 'fire', 'earthquake', 'medical', 'structural', 'other'];
export const SEVERITY_LEVELS = ['low', 'medium', 'high', 'critical'];

export const RESOLUTION_CODES = [
  { value: 'rescued', label: 'Rescued' },
  { value: 'assisted', label: 'Assisted on scene' },
  { value: 'false_alarm', label: 'False alarm (note required)' },
  { value: 'duplicate', label: 'Duplicate handled' },
  { value: 'no_action_needed', label: 'No action needed' },
  { value: 'other', label: 'Other (note required)' },
];

export const STATUS_LABELS = {
  reported: 'Reported',
  acknowledged: 'Acknowledged',
  dispatched: 'Dispatched',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  merged: 'Merged',
  rejected: 'Rejected',
};

export const TRUST_LABELS = {
  unverified: 'Unverified',
  suspicious: 'Suspicious',
  verified: 'Verified',
  highly_trusted: 'Highly Trusted',
};
