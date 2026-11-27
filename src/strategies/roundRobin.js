function createRoundRobin() {
  let cursor = 0;

  return {
    name: 'round-robin',
    pick(backends) {
      if (!Array.isArray(backends) || backends.length === 0) {
        return null;
      }
      const target = backends[cursor % backends.length];
      cursor = (cursor + 1) % backends.length;
      return target;
    },
  };
}

module.exports = { createRoundRobin };