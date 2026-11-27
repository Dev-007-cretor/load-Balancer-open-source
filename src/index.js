const { createLoadBalancer } = require('./server');
const { getStrategy } = require('./strategies');

module.exports = {
  createLoadBalancer,
  getStrategy,
};