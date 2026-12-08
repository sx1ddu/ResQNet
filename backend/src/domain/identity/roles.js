const ROLES = Object.freeze([
  'citizen',
  'volunteer',
  'ngo',
  'rescue_team',
  'hospital',
  'shelter',
  'eoc',
  'admin',
]);

const AUTHORITY = Object.freeze(['eoc', 'admin']);
const ORG_ROLES = Object.freeze(['rescue_team', 'hospital', 'shelter', 'volunteer', 'ngo']);
const FACILITY_STAFF = Object.freeze(['hospital', 'shelter']);
const PUBLIC_REGISTRATION = Object.freeze(['citizen', 'rescue_team', 'hospital', 'shelter']);
const VOTE_ELIGIBLE_ROLES = Object.freeze([
  'citizen',
  'volunteer',
  'ngo',
  'rescue_team',
  'hospital',
  'shelter',
]);

function isAuthority(actor) {
  return Boolean(actor && !actor.anonymous && AUTHORITY.includes(actor.role));
}

function isOrgRole(role) {
  return ORG_ROLES.includes(role);
}

function isVerifiedOrg(actor) {
  return Boolean(actor && !actor.anonymous && ORG_ROLES.includes(actor.role) && actor.verification === 'approved');
}

module.exports = {
  ROLES,
  AUTHORITY,
  ORG_ROLES,
  FACILITY_STAFF,
  PUBLIC_REGISTRATION,
  VOTE_ELIGIBLE_ROLES,
  isAuthority,
  isOrgRole,
  isVerifiedOrg,
};
