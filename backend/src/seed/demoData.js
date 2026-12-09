// All people, organisations and phone numbers below are fictional demo data. Place names are used
// only to make the demo map realistic; no real emergency service is represented.
const { derive } = require('../domain/incident/derive');
const { wilsonLowerBound } = require('../domain/incident/trustPolicy');
const { isOrgRole } = require('../domain/identity/roles');
const { createRuleClassifier } = require('../adapters/ai/ruleClassifier');

const IDS = {
  users: {
    citizen: '650000000000000000000001',
    eoc: '650000000000000000000002',
    rescue: '650000000000000000000003',
    hospital: '650000000000000000000004',
    shelter: '650000000000000000000005',
    volunteer: '650000000000000000000006',
  },
  facilities: {
    sionShelter: '650000000000000000000101',
    dadarShelter: '650000000000000000000102',
    kurlaShelter: '650000000000000000000103',
    sionHospital: '650000000000000000000111',
    kemHospital: '650000000000000000000112',
    bkcHospital: '650000000000000000000113',
  },
  incidents: {
    hindmataSos: '650000000000000000000201',
    sionRoad: '650000000000000000000202',
    bkcSupplies: '650000000000000000000203',
    kurlaMedical: '650000000000000000000204',
    dadarElectrical: '650000000000000000000205',
    parelBuilding: '650000000000000000000206',
    bycullaFire: '650000000000000000000207',
    duplicateHindmata: '650000000000000000000208',
    chemburMissing: '650000000000000000000209',
    thaneTremor: '650000000000000000000210',
  },
  alerts: {
    flood: '650000000000000000000301',
    evacuation: '650000000000000000000302',
    hospital: '650000000000000000000303',
  },
};

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'Demo@1234';
const DEMO_EMAILS = [
  'citizen@demo.resqnet.app',
  'eoc@demo.resqnet.app',
  'rescue@demo.resqnet.app',
  'hospital@demo.resqnet.app',
  'shelter@demo.resqnet.app',
  'volunteer@demo.resqnet.app',
];

async function buildDemoData({ now = new Date(), userIds = IDS.users } = {}) {
  const classifier = createRuleClassifier();
  const ago = (days, hours = 0) => new Date(now.getTime() - (days * 86400000 + hours * 3600000));

  const approvedVer = (fileName) => ({
    status: 'approved',
    document: {
      fileId: null,
      fileName: `DEMO-SAMPLE-${fileName}`,
      mimeType: 'image/png',
      sizeBytes: 68,
      uploadedAt: ago(30),
    },
    reviewedBy: userIds.eoc,
    reviewedAt: ago(29),
    reviewNote: 'Demo fixture only; no real identity review was performed.',
    history: [
      { status: 'pending', note: '', by: null, at: ago(30) },
      { status: 'approved', note: 'Demo fixture only', by: userIds.eoc, at: ago(29) },
    ],
  });

  const pendingVer = (fileName) => ({
    status: 'pending',
    document: {
      fileId: null,
      fileName: `DEMO-SAMPLE-${fileName}`,
      mimeType: 'image/png',
      sizeBytes: 68,
      uploadedAt: ago(1),
    },
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: '',
    history: [{ status: 'pending', note: '', by: null, at: ago(1) }],
  });

  const users = [
    { _id: userIds.citizen, email: DEMO_EMAILS[0], name: 'Aarav Sharma', role: 'citizen', phone: '+91 00000 00001' },
    { _id: userIds.eoc, email: DEMO_EMAILS[1], name: 'Demo EOC Duty Officer', role: 'eoc', organizationName: 'Demo City Emergency Operations Centre', phone: '+91 00000 00002' },
    { _id: userIds.rescue, email: DEMO_EMAILS[2], name: 'Demo Rescue Team 4', role: 'rescue_team', organizationName: 'Demo Urban Search and Rescue Unit', phone: '+91 00000 00003', baseLocation: { type: 'Point', coordinates: [72.85, 19.04] }, verification: approvedVer('rescue-organization.png') },
    { _id: userIds.hospital, email: DEMO_EMAILS[3], name: 'Demo Hospital Duty Administrator', role: 'hospital', organizationName: 'Sion Demo General Hospital', phone: '+91 00000 00004', baseLocation: { type: 'Point', coordinates: [72.8619, 19.0448] }, verification: approvedVer('hospital-registration.png') },
    { _id: userIds.shelter, email: DEMO_EMAILS[4], name: 'BKC Relief Camp Coordinator', role: 'shelter', organizationName: 'Bandra Kurla Community Relief Centre', phone: '+91 00000 00005', baseLocation: { type: 'Point', coordinates: [72.8656, 19.0669] }, verification: approvedVer('shelter-registration.png') },
    { _id: userIds.volunteer, email: DEMO_EMAILS[5], name: 'Mira Deshpande', role: 'volunteer', organizationName: 'Mumbai Community Response Network', phone: '+91 00000 00006', verification: pendingVer('volunteer-id.png') },
  ].map((u) => ({
    ...u,
    accountStatus: 'active',
    verification: u.verification || { status: isOrgRole(u.role) ? 'not_submitted' : 'not_required', history: [] },
    isDemoData: true,
    createdAt: ago(30),
  }));

  const facilities = [
    { _id: IDS.facilities.sionShelter, type: 'shelter', name: 'BKC Community Relief Centre', location: { type: 'Point', coordinates: [72.8656, 19.0669], address: 'Bandra Kurla Complex, Mumbai' }, capacityTotal: 200, capacityUsed: 146, contactPhone: '+91 00000 00007', managedBy: userIds.shelter, status: 'operational', statusMode: 'auto', revision: 0 },
    { _id: IDS.facilities.dadarShelter, type: 'shelter', name: 'Dadar Demo School Relief Shelter', location: { type: 'Point', coordinates: [72.8437, 19.0176], address: 'Gokhale Road, Dadar West, Mumbai' }, capacityTotal: 120, capacityUsed: 120, contactPhone: '+91 00000 00008', status: 'full', statusMode: 'auto', revision: 0 },
    { _id: IDS.facilities.kurlaShelter, type: 'shelter', name: 'Kurla East Transit Shelter', location: { type: 'Point', coordinates: [72.8792, 19.0651], address: 'LBS Marg, Kurla East, Mumbai' }, capacityTotal: 90, capacityUsed: 34, contactPhone: '+91 00000 00009', status: 'operational', statusMode: 'auto', revision: 0 },
    { _id: IDS.facilities.sionHospital, type: 'hospital', name: 'Sion Demo General Hospital', location: { type: 'Point', coordinates: [72.8619, 19.0448], address: 'Sion, Mumbai' }, capacityTotal: 80, capacityUsed: 61, resources: ['ICU', 'ambulance', 'oxygen', 'emergency department', 'trauma care'], contactPhone: '+91 00000 00010', managedBy: userIds.hospital, status: 'operational', statusMode: 'auto', revision: 0 },
    { _id: IDS.facilities.kemHospital, type: 'hospital', name: 'Parel Demo Trauma Centre', location: { type: 'Point', coordinates: [72.8417, 19.0006], address: 'Acharya Donde Marg, Parel, Mumbai' }, capacityTotal: 100, capacityUsed: 88, resources: ['ICU', 'oxygen', 'blood bank', 'burn unit'], contactPhone: '+91 00000 00011', status: 'operational', statusMode: 'auto', revision: 0 },
    { _id: IDS.facilities.bkcHospital, type: 'hospital', name: 'Bandra Urban Emergency Clinic', location: { type: 'Point', coordinates: [72.8354, 19.0596], address: 'Bandra West, Mumbai' }, capacityTotal: 40, capacityUsed: 40, resources: ['first aid', 'ambulance', 'oxygen'], contactPhone: '+91 00000 00012', status: 'full', statusMode: 'auto', revision: 0 },
  ].map((facility) => ({ ...facility, isDemoData: true }));

  const incidentFixtures = [
    { id: 'hindmataSos', type: 'sos', title: 'Family stranded on a rooftop as water rises', description: 'Four residents, including an infant, are stranded on the roof of a two-storey home. Water is rising quickly and the ground-floor exits are submerged.', category: 'flood', severity: 'critical', status: 'reported', coords: [72.8339, 19.0016], address: 'Hindmata Junction, Dadar East, Mumbai', days: 0, hours: 1, authority: 'pending', confirms: 3, disputes: 0, gps: 'match' },
    { id: 'sionRoad', type: 'incident_report', title: 'Waterlogging has blocked Sion Circle', description: 'Knee-deep water is blocking the service road near Sion Circle. Two buses are stalled and traffic is backing up toward the hospital entrance.', category: 'flood', severity: 'medium', status: 'acknowledged', coords: [72.861, 19.043], address: 'Sion Circle, Sion, Mumbai', days: 0, hours: 3, authority: 'confirmed', confirms: 2, disputes: 0, gps: 'match', note: 'Traffic police notified; water level being monitored.' },
    { id: 'bkcSupplies', type: 'resource_request', title: 'Drinking water and dry rations needed at BKC camp', description: 'The relief centre is supporting 146 displaced residents. Drinking water, oral rehydration solution and dry food are needed before the evening distribution.', category: 'other', severity: 'high', status: 'dispatched', coords: [72.8656, 19.0669], address: 'Bandra Kurla Complex, Mumbai', days: 0, hours: 5, authority: 'confirmed', confirms: 2, disputes: 0, gps: 'match', assigned: true, note: 'Supply vehicle dispatched from the municipal depot.' },
    { id: 'kurlaMedical', type: 'sos', title: 'Urgent medical evacuation from flooded building', description: 'An older resident with breathing difficulty is on the first floor. The building approach is under water and an ambulance cannot reach the front gate.', category: 'medical', severity: 'critical', status: 'in_progress', coords: [72.85, 19.055], address: 'Nehru Nagar, Kurla East, Mumbai', days: 0, hours: 2, authority: 'confirmed', confirms: 2, disputes: 0, gps: 'match', assigned: true, note: 'Rescue crew is transferring the patient to Sion Hospital.' },
    { id: 'dadarElectrical', type: 'incident_report', title: 'Electrical arcing reported beside flooded market', description: 'Residents report repeated sparks from a street distribution box beside floodwater. The immediate block has been cordoned off pending utility inspection.', category: 'other', severity: 'high', status: 'rejected', coords: [72.845, 19.019], address: 'Dadar Market, Dadar West, Mumbai', days: 0, hours: 8, authority: 'rejected', confirms: 0, disputes: 2, gps: 'mismatch', note: 'Utility crew found no active fault; report was made from a distant location.' },
    { id: 'parelBuilding', type: 'incident_report', title: 'Cracks reported in retaining wall near Parel', description: 'A retaining wall beside the construction access lane has developed a visible crack after prolonged rain. No collapse or injuries reported; area is closed for inspection.', category: 'structural', severity: 'medium', status: 'resolved', coords: [72.8417, 19.0006], address: 'Parel, Mumbai', days: 1, hours: 1, authority: 'confirmed', confirms: 1, disputes: 0, gps: 'match', note: 'Municipal engineer inspected and secured the wall.' },
    { id: 'bycullaFire', type: 'sos', title: 'Smoke visible from ground-floor electrical room', description: 'Smoke is coming from the electrical room of a residential block. Residents have evacuated to the street; building staff have isolated the main supply.', category: 'fire', severity: 'critical', status: 'dispatched', coords: [72.8336, 18.9763], address: 'Byculla West, Mumbai', days: 0, hours: 1, authority: 'confirmed', confirms: 1, disputes: 0, gps: 'unknown', assigned: true, note: 'Fire response unit dispatched; residents accounted for.' },
    { id: 'duplicateHindmata', type: 'incident_report', title: 'People trapped near Hindmata in rising floodwater', description: 'A second caller reports the same rooftop rescue near Hindmata. Location and affected household match the earlier SOS report.', category: 'flood', severity: 'high', status: 'merged', coords: [72.8341, 19.0018], address: 'Hindmata Junction, Dadar East, Mumbai', days: 0, hours: 1, authority: 'confirmed', confirms: 1, disputes: 0, gps: 'match', duplicate: 'hindmataSos', note: 'Merged into the primary Hindmata rescue incident.' },
    { id: 'chemburMissing', type: 'missing_person', title: 'Elderly resident unaccounted for after evacuation', description: 'A 72-year-old resident was last seen near the building entrance during evacuation. Family is at the local ward help desk; police have been informed.', category: 'other', severity: 'low', status: 'reported', coords: [72.8988, 19.0522], address: 'Chembur, Mumbai', days: 0, hours: 6, authority: 'pending', confirms: 0, disputes: 0, gps: 'unknown' },
    { id: 'thaneTremor', type: 'incident_report', title: 'Minor tremor felt in high-rise; stairwell inspection requested', description: 'Residents felt brief shaking and noticed fresh plaster dust in a stairwell. No injuries or visible structural failure reported. Building management has restricted lift use pending inspection.', category: 'earthquake', severity: 'high', status: 'acknowledged', coords: [72.9781, 19.2183], address: 'Thane West, Thane District', days: 0, hours: 4, authority: 'pending', confirms: 1, disputes: 0, gps: 'match', note: 'Ward engineering team requested to inspect the common areas.' },
  ];

  const incidents = [];
  const votes = [];

  for (const item of incidentFixtures) {
    const incidentId = IDS.incidents[item.id];
    const createdAt = ago(item.days, item.hours);
    const rules = await classifier.classify({ title: item.title, description: item.description, type: item.type });

    const voterPoolConfirm = [userIds.hospital, userIds.shelter, userIds.rescue];
    const voterPoolDispute = [userIds.rescue, userIds.volunteer];
    let confirmCount = 0;
    let disputeCount = 0;

    for (const vId of voterPoolConfirm.slice(0, item.confirms)) {
      confirmCount += 1;
      votes.push({
        incident: incidentId,
        voter: vId,
        vote: 'confirm',
        weight: 1.0,
        claimedDistanceMeters: 250,
        voterRoleAtVote: 'rescue_team',
        createdAt: new Date(createdAt.getTime() + 5 * 60000),
      });
    }
    for (const vId of voterPoolDispute.slice(0, item.disputes)) {
      disputeCount += 1;
      votes.push({
        incident: incidentId,
        voter: vId,
        vote: 'dispute',
        weight: 1.0,
        claimedDistanceMeters: 500,
        voterRoleAtVote: 'volunteer',
        createdAt: new Date(createdAt.getTime() + 7 * 60000),
      });
    }

    const n = confirmCount + disputeCount;
    const crowdSummary = {
      confirmCount,
      disputeCount,
      confirmVoters: confirmCount,
      disputeVoters: disputeCount,
      wilsonConfirmLB: wilsonLowerBound(confirmCount, n),
      wilsonDisputeLB: wilsonLowerBound(disputeCount, n),
      updatedAt: createdAt,
    };

    const reporterCoords = item.gps === 'match' ? item.coords : item.gps === 'mismatch' ? [72.98, 19.2] : null;
    const authorityVerification = {
      status: item.authority,
      decidedBy: item.authority === 'pending' ? null : userIds.eoc,
      decidedByRole: item.authority === 'pending' ? null : 'eoc',
      decidedAt: item.authority === 'pending' ? null : new Date(createdAt.getTime() + 20 * 60000),
      note: item.note || '',
    };

    const timeline = [
      { eventType: 'created', fromStatus: null, toStatus: 'reported', actor: userIds.citizen, actorRole: 'citizen', at: createdAt },
    ];
    if (item.status !== 'reported') {
      timeline.push({
        eventType: item.status === 'merged' ? 'merged' : 'status_changed',
        fromStatus: 'reported',
        toStatus: item.status,
        actor: userIds.eoc,
        actorRole: 'eoc',
        reason: item.note || `Updated to ${item.status}`,
        at: new Date(createdAt.getTime() + 35 * 60000),
      });
    }

    const baseState = {
      _id: incidentId,
      type: item.type,
      title: item.title,
      description: item.description,
      categoryAssessment: { reported: item.category, suggested: rules.suggestedCategory, override: null },
      severityAssessment: { reported: item.severity, suggested: rules.suggestedSeverity, suggestedBy: 'rules', override: null },
      status: item.status,
      revision: 0,
      location: { type: 'Point', coordinates: item.coords, address: item.address, source: 'demo' },
      reporterLocation: reporterCoords ? { coordinates: reporterCoords, accuracyMeters: 20, capturedAt: createdAt } : null,
      reportedBy: userIds.citizen,
      assignedTeam: item.assigned ? userIds.rescue : null,
      assignment: item.assigned ? { method: 'eoc', assignedBy: userIds.eoc, assignedAt: new Date(createdAt.getTime() + 15 * 60000), previousTeam: null } : null,
      duplicateSuggestion: null,
      duplicateOf: item.duplicate ? IDS.incidents[item.duplicate] : null,
      crowdSummary,
      authorityVerification,
      aiAnalysis: {
        status: 'skipped',
        provider: 'rules',
        model: rules.model,
        summary: rules.summary,
        suggestedSeverity: rules.suggestedSeverity,
        suggestedCategory: rules.suggestedCategory,
        confidence: rules.confidence,
        generatedAt: new Date(createdAt.getTime() + 2 * 60000),
        attempts: 0,
      },
      resolution: item.status === 'resolved' ? { code: 'assisted', note: item.note, by: userIds.eoc, at: new Date(createdAt.getTime() + 40 * 60000) } : null,
      timeline,
      isDemoData: true,
      createdAt,
      updatedAt: new Date(createdAt.getTime() + 40 * 60000),
    };

    const derived = derive(baseState, { reporterReputation: 0.5, now });
    baseState.severity = derived.severity;
    baseState.severityAssessment.source = derived['severityAssessment.source'];
    baseState.severityAssessment.sosFloor = derived['severityAssessment.sosFloor'];
    baseState.category = derived.category;
    baseState.verification = derived.verification;
    baseState.escalated = derived.escalated;
    baseState.resourcePlan = derived.resourcePlan;

    incidents.push(baseState);
  }

  const alerts = [
    { _id: IDS.alerts.flood, message: 'FLASH FLOOD WATCH: Avoid low-lying roads around Hindmata, Dadar and Sion. Move to higher floors and follow instructions from local responders.', severity: 'critical', active: true },
    { _id: IDS.alerts.evacuation, message: 'Relief shelter open at the BKC Community Relief Centre. Bring essential medicines and identification; assistance is available at the entrance.', severity: 'warning', active: true },
    { _id: IDS.alerts.hospital, message: 'Sion Demo General Hospital emergency department is operational. Parel Demo Trauma Centre is receiving trauma cases; call emergency services before travelling.', severity: 'info', active: true },
  ].map((alert) => ({ ...alert, issuedBy: userIds.eoc, isDemoData: true }));

  return { users, facilities, incidents, votes, alerts };
}

module.exports = { IDS, DEMO_EMAILS, DEMO_PASSWORD, buildDemoData };
