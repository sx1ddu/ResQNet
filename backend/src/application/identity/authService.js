const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { PUBLIC_REGISTRATION, isOrgRole } = require('../../domain/identity/roles');
const { checkPassword } = require('../../domain/identity/passwordPolicy');
const { AuthenticationError, AuthorizationError, ConflictError, ValidationError, NotFoundError } = require('../../shared/errors');

const BCRYPT_COST = 12;
// Pre-computed bcrypt hash used for equal-timing login comparison when user is not found
const DUMMY_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKxGhu5iF9Y4cN5vP7dU/z0aQ3p5u/t6j7K8q';

function loadCommonPasswords() {
  try {
    const filePath = path.join(__dirname, '..', '..', 'config', 'common-passwords.txt');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    return new Set(lines.map((l) => l.trim().toLowerCase()).filter(Boolean));
  } catch {
    return new Set();
  }
}

function getBcryptCost(hash) {
  const m = typeof hash === 'string' ? hash.match(/^\$2[aby]\$(\d+)\$/) : null;
  return m ? Number(m[1]) : 0;
}

function createAuthService({ models, sessionService, rateLimitService, logger = console }) {
  const { User } = models;
  const commonPasswords = loadCommonPasswords();

  async function register(input, meta = {}) {
    const role = input.role || 'citizen';
    if (!PUBLIC_REGISTRATION.includes(role)) {
      throw new ValidationError('ROLE_NOT_ALLOWED', `Role '${role}' is not allowed for public registration`);
    }

    const email = String(input.email || '').trim().toLowerCase();
    const pwdCheck = checkPassword(input.password, { email, name: input.name }, commonPasswords);
    if (!pwdCheck.valid) {
      throw new ValidationError(pwdCheck.code, pwdCheck.message);
    }

    const existing = await User.findOne({ email }).select('_id').lean();
    if (existing) {
      throw new ConflictError('EMAIL_UNAVAILABLE', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const verificationStatus = isOrgRole(role) ? 'not_submitted' : 'not_required';

    const user = await User.create({
      name: input.name,
      email,
      password: passwordHash,
      role,
      accountStatus: 'active',
      organizationName: input.organizationName || '',
      phone: input.phone || '',
      verification: {
        status: verificationStatus,
        history: [],
      },
      isDemoData: false,
    });

    const userObj = user.toObject ? user.toObject() : user;
    const { result: sess, events } = await sessionService.create(userObj, meta);

    return {
      result: {
        user: userObj,
        accessToken: sess.accessToken,
        refreshCookie: sess.refreshCookie,
        expiresAt: sess.expiresAt,
        sid: sess.sid,
      },
      events,
    };
  }

  async function login({ email, password }, meta = {}) {
    const normEmail = String(email || '').trim().toLowerCase();
    rateLimitService?.assertAccountLoginAllowed?.(normEmail);

    const userDoc = await User.findOne({ email: normEmail }).select(
      '+password name email role accountStatus verification organizationName phone createdAt'
    );

    const hashToCompare = userDoc ? userDoc.password : DUMMY_HASH;
    const passwordMatch = await bcrypt.compare(String(password || ''), hashToCompare);

    if (!userDoc || !passwordMatch) {
      rateLimitService?.recordLoginFailure?.(normEmail);
      logger.info?.({ event: 'login_failed', emailPresent: Boolean(userDoc) }, 'login_failed');
      throw new AuthenticationError('INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (userDoc.accountStatus === 'suspended') {
      throw new AuthorizationError('ACCOUNT_SUSPENDED', 'This account has been suspended');
    }

    rateLimitService?.clearLoginFailures?.(normEmail);

    // Transparent cost upgrade from legacy cost 10 to 12
    if (getBcryptCost(userDoc.password) < BCRYPT_COST) {
      userDoc.password = await bcrypt.hash(String(password), BCRYPT_COST);
      await userDoc.save();
    }

    const userObj = userDoc.toObject();
    delete userObj.password;

    const { result: sess, events } = await sessionService.create(userObj, meta);

    return {
      result: {
        user: userObj,
        accessToken: sess.accessToken,
        refreshCookie: sess.refreshCookie,
        expiresAt: sess.expiresAt,
        sid: sess.sid,
      },
      events,
    };
  }

  async function me(actor) {
    const user = await User.findById(actor.id)
      .select('name email role accountStatus verification organizationName phone createdAt baseLocation')
      .lean();
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found');
    }
    return user;
  }

  return { register, login, me };
}

module.exports = { createAuthService, loadCommonPasswords, BCRYPT_COST };
