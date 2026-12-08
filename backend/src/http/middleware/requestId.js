const { requestId: makeRequestId } = require('../../shared/ids');
const { withRequestContext } = require('../../config/logger');

const VALID_INCOMING_ID = /^[A-Za-z0-9\-_]{1,64}$/;

function requestIdMiddleware(req, res, next) {
  const incoming = req.get('X-Request-Id');
  const id = incoming && VALID_INCOMING_ID.test(incoming) ? incoming : makeRequestId();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  withRequestContext({ requestId: id, actorId: null }, () => next());
}

module.exports = { requestIdMiddleware };
