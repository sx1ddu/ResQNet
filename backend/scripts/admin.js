const path = require('node:path');
const mongoose = require('mongoose');
const User = require('../src/adapters/persistence/models/User');
const Session = require('../src/adapters/persistence/models/Session');
const { ROLES, isOrgRole } = require('../src/domain/identity/roles');

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const [command, email, arg3] = process.argv.slice(2);

  if (!command || !email || !['suspend', 'unsuspend', 'set-role'].includes(command)) {
    console.error('Usage: node scripts/admin.js <suspend|unsuspend|set-role> <email> [role]');
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      console.error(`User not found: ${email}`);
      process.exit(1);
    }

    if (command === 'suspend') {
      user.accountStatus = 'suspended';
      await user.save();
      const res = await Session.updateMany(
        { user: user._id, status: 'active' },
        { $set: { status: 'revoked', revokedReason: 'suspended' } }
      );
      console.log(`Suspended ${user.email}. Revoked ${res.modifiedCount} session(s).`);
    } else if (command === 'unsuspend') {
      user.accountStatus = 'active';
      await user.save();
      console.log(`Reactivated ${user.email}.`);
    } else if (command === 'set-role') {
      if (!ROLES.includes(arg3)) {
        console.error(`Invalid role '${arg3}'. Allowed: ${ROLES.join(', ')}`);
        process.exit(1);
      }
      user.role = arg3;
      if (!isOrgRole(arg3)) {
        user.verification = { ...user.verification, status: 'not_required' };
      } else if (!user.verification?.status || user.verification.status === 'not_required') {
        user.verification = { ...user.verification, status: 'not_submitted' };
      }
      await user.save();
      const res = await Session.updateMany(
        { user: user._id, status: 'active' },
        { $set: { status: 'revoked', revokedReason: 'role_changed' } }
      );
      console.log(`Updated ${user.email} role to ${arg3}. Revoked ${res.modifiedCount} session(s).`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[admin] Failed:', err.message);
    process.exit(1);
  });
}
