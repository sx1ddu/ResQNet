const MIN_BYTES = 10;
const MAX_BYTES = 72;

function checkPassword(password, { email = '', name = '' } = {}, commonSet = new Set()) {
  if (typeof password !== 'string') {
    return { valid: false, code: 'PASSWORD_INVALID', message: 'Password must be a string' };
  }
  const byteLength = Buffer.byteLength(password, 'utf8');
  if (byteLength < MIN_BYTES) {
    return { valid: false, code: 'PASSWORD_TOO_SHORT', message: `Password must be at least ${MIN_BYTES} bytes` };
  }
  if (byteLength > MAX_BYTES) {
    return { valid: false, code: 'PASSWORD_TOO_LONG', message: `Password must not exceed ${MAX_BYTES} bytes` };
  }

  const lower = password.toLowerCase();
  if (commonSet && commonSet.has(lower)) {
    return { valid: false, code: 'PASSWORD_TOO_COMMON', message: 'Password is too common; choose a stronger password' };
  }

  const localPart = String(email || '').split('@')[0]?.trim().toLowerCase();
  if (localPart && localPart.length >= 3 && lower.includes(localPart)) {
    return { valid: false, code: 'PASSWORD_CONTAINS_EMAIL', message: 'Password must not contain your email address' };
  }

  const trimmedName = String(name || '').trim().toLowerCase();
  if (trimmedName && trimmedName.length >= 3 && lower.includes(trimmedName)) {
    return { valid: false, code: 'PASSWORD_CONTAINS_NAME', message: 'Password must not contain your name' };
  }

  return { valid: true };
}

module.exports = { checkPassword, MIN_BYTES, MAX_BYTES };
