const http = require('node:http');
const https = require('node:https');

function markFailure(backend, threshold = 2) {
  backend.consecutiveFailures += 1;
  backend.consecutiveSuccesses = 0;
  if (backend.consecutiveFailures >= threshold) {
    backend.healthy = false;
  }
}

function startHealthChecks(backends, options = {}) {
  const intervalMs = options.intervalMs ?? 3000;
  const timeoutMs = options.timeoutMs ?? 1000;
  const healthPath = options.path ?? '/health';
  const unhealthyThreshold = options.unhealthyThreshold ?? 2;
  const healthyThreshold = options.healthyThreshold ?? 1;

  const timer = setInterval(() => {
    for (const backend of backends) {
      const targetUrl = new URL(healthPath, backend.url);
      const client = targetUrl.protocol === 'https:' ? https : http;
      const port = Number(targetUrl.port) || (targetUrl.protocol === 'https:' ? 443 : 80);

      const req = client.get(
        {
          hostname: targetUrl.hostname,
          port,
          path: targetUrl.pathname + targetUrl.search,
          timeout: timeoutMs,
        },
        (res) => {
          res.resume();
          if (res.statusCode >= 200 && res.statusCode < 500) {
            backend.consecutiveSuccesses += 1;
            backend.consecutiveFailures = 0;
            if (backend.consecutiveSuccesses >= healthyThreshold) {
              backend.healthy = true;
            }
          } else {
            markFailure(backend, unhealthyThreshold);
          }
        }
      );

      req.on('timeout', () => {
        req.destroy();
        markFailure(backend, unhealthyThreshold);
      });

      req.on('error', () => {
        markFailure(backend, unhealthyThreshold);
      });
    }
  }, intervalMs);

  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { startHealthChecks, markFailure };