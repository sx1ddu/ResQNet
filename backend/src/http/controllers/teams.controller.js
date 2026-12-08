const asyncHandler = require('express-async-handler');

function createTeamsController({ teamQueryService }) {
  return {
    list: asyncHandler(async (req, res) => {
      const { near } = req.valid.query;
      const teams = await teamQueryService.eligibleTeams(req.actor, { near });
      res.json({
        data: teams,
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createTeamsController };
