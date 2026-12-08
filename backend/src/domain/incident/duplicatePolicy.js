const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have',
  'has', 'had', 'do', 'does', 'did', 'this', 'that', 'these', 'those', 'it', 'its',
  'we', 'they', 'he', 'she', 'you', 'i', 'me', 'my', 'our', 'your', 'their',
  'please', 'help', 'there', 'here', 'near', 'around', 'very',
]);

const COMPATIBILITY = Object.freeze({
  flood: new Set(['flood', 'structural', 'other']),
  fire: new Set(['fire', 'structural', 'other']),
  earthquake: new Set(['earthquake', 'structural', 'other']),
  medical: new Set(['medical', 'other']),
  structural: new Set(['flood', 'fire', 'earthquake', 'structural', 'other']),
  other: new Set(['flood', 'fire', 'earthquake', 'medical', 'structural', 'other']),
});

function stemToken(token) {
  if (token.length > 4 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 3 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s')) return token.slice(0, -1);
  return token;
}

function tokenize(text = '') {
  const tokens = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !STOP_WORDS.has(t))
    .map(stemToken)
    .filter((t) => t.length >= 2);
  return new Set(tokens);
}

function jaccard(setA, setB) {
  const a = setA instanceof Set ? setA : tokenize(setA);
  const b = setB instanceof Set ? setB : tokenize(setB);
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function isCategoryCompatible(catA = 'other', catB = 'other') {
  const set = COMPATIBILITY[catA] || COMPATIBILITY.other;
  return set.has(catB || 'other');
}

function scoreCandidate(a, b, { maxDistanceMeters = 500, windowHours = 6 } = {}) {
  if (!isCategoryCompatible(a.category, b.category)) {
    return { eligible: false, score: 0, components: { text: 0, distance: 0, time: 0 } };
  }

  const textA = tokenize(`${a.title || ''} ${a.description || ''}`);
  const textB = tokenize(`${b.title || ''} ${b.description || ''}`);
  const text = jaccard(textA, textB);

  const distM = Number.isFinite(b.distanceMeters) ? b.distanceMeters : maxDistanceMeters;
  const distance = Math.max(0, Math.min(1, 1 - distM / maxDistanceMeters));

  const timeA = a.createdAt ? new Date(a.createdAt).getTime() : Date.now();
  const timeB = b.createdAt ? new Date(b.createdAt).getTime() : Date.now();
  const diffMinutes = Math.abs(timeA - timeB) / 60000;
  const maxMinutes = windowHours * 60;
  const time = Math.max(0, Math.min(1, 1 - diffMinutes / maxMinutes));

  const score = Number((0.5 * text + 0.3 * distance + 0.2 * time).toFixed(4));
  const suggest = score >= 0.55 && text >= 0.20;

  return {
    eligible: true,
    suggest,
    score,
    components: {
      text: Number(text.toFixed(4)),
      distance: Number(distance.toFixed(4)),
      time: Number(time.toFixed(4)),
    },
  };
}

module.exports = {
  tokenize,
  jaccard,
  isCategoryCompatible,
  scoreCandidate,
  STOP_WORDS,
};
