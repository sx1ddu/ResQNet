const { permissionsForActor } = require('../../domain/identity/permissions');

function presentDocMeta(doc) {
  if (!doc || !doc.fileName) return null;
  return {
    fileName: doc.fileName,
    mimeType: doc.mimeType || null,
    sizeBytes: doc.sizeBytes || 0,
    uploadedAt: doc.uploadedAt || null,
  };
}

function presentUser(view, user) {
  if (!user) return null;
  const id = String(user._id || user.id);

  if (view === 'me') {
    const actor = {
      id,
      role: user.role,
      verification: user.verification?.status || 'not_required',
      accountStatus: user.accountStatus || 'active',
    };
    return {
      id,
      name: user.name,
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus || 'active',
      organizationName: user.organizationName || '',
      phone: user.phone || '',
      verification: {
        status: user.verification?.status || 'not_required',
        reviewNote: user.verification?.reviewNote || '',
        reviewedAt: user.verification?.reviewedAt || null,
        history: user.verification?.history || [],
        document: presentDocMeta(user.verification?.document),
      },
      baseLocation: user.baseLocation?.coordinates
        ? { lng: user.baseLocation.coordinates[0], lat: user.baseLocation.coordinates[1] }
        : null,
      permissions: permissionsForActor(actor),
      createdAt: user.createdAt,
    };
  }

  if (view === 'submission') {
    return {
      id,
      name: user.name,
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus || 'active',
      organizationName: user.organizationName || '',
      phone: user.phone || '',
      verification: {
        status: user.verification?.status || 'not_submitted',
        reviewNote: user.verification?.reviewNote || '',
        reviewedAt: user.verification?.reviewedAt || null,
        history: user.verification?.history || [],
        document: presentDocMeta(user.verification?.document),
      },
      createdAt: user.createdAt,
    };
  }

  return null;
}

module.exports = { presentUser };
