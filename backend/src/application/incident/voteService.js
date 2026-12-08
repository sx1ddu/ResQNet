const { assertCan } = require('../../domain/identity/permissions');
const { assertVoteEligible } = require('../../domain/incident/incidentRules');
const { wilsonLowerBound } = require('../../domain/incident/trustPolicy');
const { NotFoundError } = require('../../shared/errors');

function createVoteService({ models, repo, incidentService, rateLimitService = null, clock = () => new Date() }) {
  const { IncidentVote } = models;

  async function recomputeCrowdSummary(incidentId) {
    const now = clock();
    const stats = await IncidentVote.aggregate([
      { $match: { incident: repo.toObjectId ? repo.toObjectId(incidentId) : incidentId } },
      {
        $group: {
          _id: '$vote',
          weighted: { $sum: '$weight' },
          fullVoters: {
            $sum: { $cond: [{ $eq: ['$weight', 1] }, 1, 0] },
          },
        },
      },
    ]);

    const byType = new Map(stats.map((s) => [s._id, s]));
    const confirmWeighted = Math.floor(byType.get('confirm')?.weighted || 0);
    const disputeWeighted = Math.floor(byType.get('dispute')?.weighted || 0);
    const confirmVoters = byType.get('confirm')?.fullVoters || 0;
    const disputeVoters = byType.get('dispute')?.fullVoters || 0;
    const n = confirmWeighted + disputeWeighted;

    const crowdSummary = {
      confirmCount: confirmWeighted,
      disputeCount: disputeWeighted,
      confirmVoters,
      disputeVoters,
      wilsonConfirmLB: wilsonLowerBound(confirmWeighted, n),
      wilsonDisputeLB: wilsonLowerBound(disputeWeighted, n),
      updatedAt: now,
    };

    const { result, events } = await incidentService.recompute(incidentId, () => ({ crowdSummary }));
    return { crowdSummary, incident: result, events };
  }

  async function vote(actor, incidentId, { vote: voteVal, location = null }) {
    const incident = await repo.findById(incidentId, { populateTeam: false });
    if (!incident) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    assertCan(actor, 'incident.vote', incident);
    const now = clock();
    const { weight, claimedDistanceMeters } = assertVoteEligible(actor, incident, location, now);

    if (rateLimitService) {
      rateLimitService.checkLimit(`vote:1h:${actor.id}`, 30, 60 * 60 * 1000);
    }

    const filter = { incident: incident._id, voter: actor.id };
    const update = {
      $set: {
        vote: voteVal,
        weight,
        claimedDistanceMeters,
        voterRoleAtVote: actor.role,
      },
      $setOnInsert: {
        incident: incident._id,
        voter: actor.id,
      },
    };

    try {
      await IncidentVote.updateOne(filter, update, { upsert: true });
    } catch (err) {
      if (err?.code === 11000) {
        await IncidentVote.updateOne(filter, update);
      } else {
        throw err;
      }
    }

    const { crowdSummary, incident: updatedIncident, events } = await recomputeCrowdSummary(incident._id);
    return {
      result: {
        vote: voteVal,
        weight,
        crowdSummary,
        trustScore: updatedIncident?.verification?.trustScore,
        trustState: updatedIncident?.verification?.trustState,
      },
      events,
    };
  }

  async function withdraw(actor, incidentId) {
    const incident = await repo.findById(incidentId, { populateTeam: false });
    if (!incident) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    assertCan(actor, 'incident.vote', incident);
    await IncidentVote.deleteOne({ incident: incident._id, voter: actor.id });

    const { crowdSummary, incident: updatedIncident, events } = await recomputeCrowdSummary(incident._id);
    return {
      result: {
        vote: null,
        crowdSummary,
        trustScore: updatedIncident?.verification?.trustScore,
        trustState: updatedIncident?.verification?.trustState,
      },
      events,
    };
  }

  async function getOwnVote(actor, incidentId) {
    const doc = await IncidentVote.findOne({ incident: incidentId, voter: actor.id }).lean();
    return doc ? { vote: doc.vote, weight: doc.weight } : { vote: null };
  }

  return { vote, withdraw, getOwnVote };
}

module.exports = { createVoteService };
