const bcrypt = require('bcryptjs');
const request = require('supertest');

async function createAndLoginUser(app, User, overrides = {}) {
  const email = overrides.email || `user-${Math.random().toString(36).slice(2, 10)}@test.resqnet.app`;
  const password = overrides.password || 'StrongPass#2026';
  const passwordHash = await bcrypt.hash(password, 4);
  const role = overrides.role || 'citizen';
  const verificationStatus =
    overrides.verificationStatus ||
    (['rescue_team', 'hospital', 'shelter', 'volunteer', 'ngo'].includes(role) ? 'approved' : 'not_required');

  const user = await User.create({
    name: overrides.name || 'Test User',
    email,
    password: passwordHash,
    role,
    accountStatus: overrides.accountStatus || 'active',
    organizationName: overrides.organizationName || (role !== 'citizen' ? `${role} Org` : ''),
    phone: overrides.phone || '+91 98200 12345',
    verification: {
      status: verificationStatus,
      history: [],
    },
    createdAt: overrides.createdAt || new Date(Date.now() - 48 * 3600 * 1000),
  });

  if (overrides.createdAt) {
    await User.updateOne({ _id: user._id }, { $set: { createdAt: overrides.createdAt } });
  }

  const res = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', 'http://localhost:5173')
    .send({ email, password });

  return {
    user: res.body?.data?.user || user.toObject(),
    accessToken: res.body?.data?.accessToken,
    cookies: res.headers['set-cookie'],
    password,
    id: String(user._id),
  };
}

module.exports = { createAndLoginUser };
