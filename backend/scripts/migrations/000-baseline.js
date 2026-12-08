module.exports = {
  id: '000-baseline',
  description: 'No-op baseline migration establishing the migrations collection',
  async up(_db, { dryRun }) {
    return { dryRun, noop: true };
  },
  async verify(_db) {
    return true;
  },
};
