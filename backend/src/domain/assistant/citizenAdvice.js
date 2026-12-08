const ADVICE_BY_CATEGORY = Object.freeze({
  flood: 'Move to higher ground immediately, avoid walking or driving through floodwaters, and stay clear of downed power lines.',
  fire: 'Evacuate using stairs (never elevators), stay low under smoke, and move upwind to an open assembly area.',
  earthquake: 'Drop, cover, and hold on away from windows. Once shaking stops, evacuate carefully watching for structural damage.',
  medical: 'Keep the person still and breathing airway clear. Apply firm pressure to bleeding and await emergency medical responders.',
  structural: 'Evacuate the structure immediately if safe, stay outside collapse zones, and alert nearby residents.',
  other: 'Move to a safe location, follow instructions from local emergency authorities, and keep communication lines open.',
});

function adviceFor(text = '') {
  const lower = String(text).toLowerCase();
  let matched = 'other';
  if (/\b(flood|water|rain|submerged|drowning)\b/.test(lower)) matched = 'flood';
  else if (/\b(fire|smoke|burn|flame)\b/.test(lower)) matched = 'fire';
  else if (/\b(earthquake|tremor|quake|shaking)\b/.test(lower)) matched = 'earthquake';
  else if (/\b(injured|bleeding|medical|heart|ambulance|unconscious)\b/.test(lower)) matched = 'medical';
  else if (/\b(collapse|collapsed|building|wall|structural|rubble)\b/.test(lower)) matched = 'structural';

  return {
    category: matched,
    advice: ADVICE_BY_CATEGORY[matched],
  };
}

module.exports = { adviceFor, ADVICE_BY_CATEGORY };
