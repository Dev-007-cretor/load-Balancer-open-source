function createLeastConnections() {
  return {
    name: 'least-connections',
    pick(backends) {
      if (!Array.isArray(backends) || backends.length === 0) {
        return null;
      }
      let chosen = backends[0];
      for (let i = 1; i < backends.length; i += 1) {
        if (backends[i].activeConnections < chosen.activeConnections) {
          chosen = backends[i];
        }
      }
      return chosen;
    },
  };
}

module.exports = { createLeastConnections };