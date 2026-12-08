async function isDemoOnlyDb(db) {
  const collections = ['users', 'incidents', 'facilities', 'alerts'];
  for (const name of collections) {
    const nonDemoCount = await db.collection(name).countDocuments({ isDemoData: { $ne: true } });
    if (nonDemoCount > 0) return false;
  }
  return true;
}

module.exports = { isDemoOnlyDb };
