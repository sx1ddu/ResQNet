function presentAlert(view, alert) {
  if (!alert) return null;
  const pub = {
    id: String(alert._id || alert.id),
    message: alert.message,
    severity: alert.severity,
    createdAt: alert.createdAt,
    expiresAt: alert.expiresAt || null,
  };
  if (view === 'public') return pub;
  return {
    ...pub,
    active: Boolean(alert.active),
    issuedBy: alert.issuedBy ? String(alert.issuedBy) : null,
    dismissedBy: alert.dismissedBy ? String(alert.dismissedBy) : null,
    dismissedAt: alert.dismissedAt || null,
  };
}

module.exports = { presentAlert };
