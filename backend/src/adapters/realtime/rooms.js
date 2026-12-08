const { AUTHORITY, FACILITY_STAFF, isVerifiedOrg } = require('../../domain/identity/roles');

function roomsFor(actor, sid = null) {
  const rooms = ['public'];
  if (!actor || actor.anonymous || !actor.id || actor.accountStatus !== 'active') {
    return rooms;
  }
  rooms.push(`user:${actor.id}`);
  if (sid) rooms.push(`session:${sid}`);
  if (AUTHORITY.includes(actor.role)) {
    rooms.push('role:eoc');
  }
  if (actor.role === 'rescue_team' && isVerifiedOrg(actor)) {
    rooms.push('responders');
  }
  if (FACILITY_STAFF.includes(actor.role) && isVerifiedOrg(actor)) {
    rooms.push('facility-staff');
  }
  return rooms;
}

module.exports = { roomsFor };
