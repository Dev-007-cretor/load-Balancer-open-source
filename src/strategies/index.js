const { createRoundRobin } = require('./roundRobin');
const { createLeastConnections } = require('./leastConnection');
const { createIpHash } = require('./ipHash.js');

function getStrategy(name = 'round-robin') {
  switch (name) {
    case 'round-robin':
      return createRoundRobin();
    case 'least-connections':
      return createLeastConnections();
    case 'ip-hash':
      return createIpHash();
    default:
      throw new Error(`Unsupported strategy: ${name}`);
  }
}

module.exports = { getStrategy };