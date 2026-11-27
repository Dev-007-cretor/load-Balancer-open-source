const http = require('node:http');
const https = require('node:https');
const { getStrategy } = require('./strategies');
const { startHealthChecks, markFailure } = require('./strategies/healthCheck');

function normalizeUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Target URL cannot be empty');
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const parsed = new URL(withProtocol);
  return parsed.toString().replace(/\/$/, '');
}

function createLoadBalancer(options = {}) {
  const port = options.port ?? 8080;
  const host = options.host ?? '127.0.0.1';
  const strategyName = options.strategy ?? 'round-robin';
  const healthOptions = options.healthCheck ?? {};
  const maxRetries = options.maxRetries ?? 2;

  if (!Array.isArray(options.targets) || options.targets.length === 0) {
    throw new Error('At least one target URL is required');
  }

  const backends = options.targets.map((rawUrl) => ({
    url: normalizeUrl(rawUrl),
    healthy: true,
    activeConnections: 0,
    consecutiveFailures: 0,
    consecutiveSuccesses: 0,
  }));

  const strategy = getStrategy(strategyName);

  function forwardRequest(clientReq, clientRes, attempt = 0) {
    const healthyBackends = backends.filter((b) => b.healthy);
    const pool = healthyBackends.length > 0 ? healthyBackends : backends;
    const target = strategy.pick(pool, clientReq);

    if (!target) {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { 'Content-Type': 'application/json' });
        clientRes.end(JSON.stringify({ error: 'No backend available' }));
      }
      return;
    }

    const targetUrl = new URL(clientReq.url || '/', target.url);
    const client = targetUrl.protocol === 'https:' ? https : http;
    const targetPort = Number(targetUrl.port) || (targetUrl.protocol === 'https:' ? 443 : 80);

    target.activeConnections += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        target.activeConnections = Math.max(0, target.activeConnections - 1);
      }
    };

    const headers = {
      ...clientReq.headers,
      host: targetUrl.host,
      'x-forwarded-for': clientReq.socket.remoteAddress || '',
    };

    const proxyReq = client.request(
      {
        hostname: targetUrl.hostname,
        port: targetPort,
        path: targetUrl.pathname + targetUrl.search,
        method: clientReq.method,
        headers,
      },
      (proxyRes) => {
        release();
        if (!clientRes.headersSent) {
          clientRes.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        }
        proxyRes.pipe(clientRes);
      }
    );

    proxyReq.on('error', () => {
      release();
      markFailure(target, healthOptions.unhealthyThreshold ?? 2);

      if (attempt < maxRetries && !clientRes.headersSent) {
        forwardRequest(clientReq, clientRes, attempt + 1);
      } else if (!clientRes.headersSent) {
        clientRes.writeHead(502, { 'Content-Type': 'application/json' });
        clientRes.end(JSON.stringify({ error: 'Bad gateway' }));
      }
    });

    clientReq.on('aborted', () => {
      release();
      proxyReq.destroy();
    });

    clientReq.pipe(proxyReq);
  }

  const server = http.createServer((req, res) => {
    forwardRequest(req, res, 0);
  });

  let stopHealthChecks = () => {};

  return {
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          stopHealthChecks = startHealthChecks(backends, healthOptions);
          const addr = server.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve({ port: boundPort, host, backends, server });
        });
      });
    },
    stop() {
      return new Promise((resolve, reject) => {
        stopHealthChecks();
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
    backends,
  };
}

module.exports = { createLoadBalancer };