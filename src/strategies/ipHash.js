function getClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || '127.0.0.1';
}

function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createIpHash() {
  return {
    name: 'ip-hash',
    pick(backends, req) {
      if (!Array.isArray(backends) || backends.length === 0) {
        return null;
      }
      const ip = getClientIp(req);
      const index = hashString(ip) % backends.length;
      return backends[index];
    },
  };
}

module.exports = { createIpHash };