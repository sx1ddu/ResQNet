const crypto = require('node:crypto');

function requestId() {
  return `req_${crypto.randomUUID()}`;
}

function eventId() {
  return `evt_${crypto.randomUUID()}`;
}

function uuid() {
  return crypto.randomUUID();
}

module.exports = { requestId, eventId, uuid };
