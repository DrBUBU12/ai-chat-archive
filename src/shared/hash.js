/**
 * 64-bit string hash (two independent FNV-1a passes).
 *
 * Used for stable message ids so re-capturing the same conversation is
 * idempotent. A single 32-bit hash collides noticeably at ~20k messages, hence
 * the extra pass.
 */
function fnv1a(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function hashString(input) {
  const str = String(input ?? '');
  const a = fnv1a(str, 0x811c9dc5);
  const b = fnv1a(str, 0x01000193);
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
