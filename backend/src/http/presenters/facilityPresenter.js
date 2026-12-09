function presentFacility(view, facility) {
  if (!facility) return null;
  const coords = facility.location?.coordinates || [];
  const total = Number(facility.capacityTotal || 1);
  const used = Number(facility.capacityUsed || 0);
  const occupancyPercent = Math.min(100, Math.max(0, Math.round((used / total) * 100)));

  const base = {
    view,
    id: String(facility._id || facility.id),
    type: facility.type,
    name: facility.name,
    location: {
      lng: coords[0] ?? null,
      lat: coords[1] ?? null,
      address: facility.location?.address || '',
    },
    status: facility.status,
    occupancyPercent,
    resources: facility.resources || [],
    updatedAt: facility.updatedAt,
  };

  if (view === 'public') return base;

  const staffView = {
    ...base,
    capacityTotal: facility.capacityTotal,
    capacityUsed: facility.capacityUsed,
    statusMode: facility.statusMode || 'auto',
    revision: facility.revision ?? 0,
    contactPhone: facility.contactPhone || '',
  };

  if (view === 'staff') return staffView;

  return {
    ...staffView,
    managedBy:
      facility.managedBy && typeof facility.managedBy === 'object'
        ? {
            id: String(facility.managedBy._id),
            name: facility.managedBy.organizationName || facility.managedBy.name,
          }
        : facility.managedBy
        ? { id: String(facility.managedBy) }
        : null,
  };
}

module.exports = { presentFacility };
