const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createLoadBalancer } = require('../src');

function createMockServer(name) {
  return http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200);
      return res.end('ok');
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(name);
  });
}

function getText(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve(body));
    }).on('error', reject);
  });
}

function getTextWithIp(url, ip) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    http
      .get(
        {
          hostname: parsed.hostname,
          port: Number(parsed.port),
          path: parsed.pathname + parsed.search,
          headers: ip ? { 'x-forwarded-for': ip } : {},
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => resolve(body));
        }
      )
      .on('error', reject);
  });
}

test('distributes traffic across healthy backends using round-robin', async () => {
  const s1 = createMockServer('backend-1');
  const s2 = createMockServer('backend-2');

  await new Promise((r) => s1.listen(0, '127.0.0.1', r));
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));

  const url1 = `http://127.0.0.1:${s1.address().port}`;
  const url2 = `http://127.0.0.1:${s2.address().port}`;

  const lb = createLoadBalancer({
    port: 0,
    targets: [url1, url2],
    strategy: 'round-robin',
  });

  const { port } = await lb.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const r1 = await getText(baseUrl);
  const r2 = await getText(baseUrl);
  const r3 = await getText(baseUrl);

  assert.equal(r1, 'backend-1');
  assert.equal(r2, 'backend-2');
  assert.equal(r3, 'backend-1');

  await lb.stop();
  await new Promise((r) => s1.close(r));
  await new Promise((r) => s2.close(r));
});

test('fails over to healthy backend when one backend stops', async () => {
  const s1 = createMockServer('backend-1');
  const s2 = createMockServer('backend-2');

  await new Promise((r) => s1.listen(0, '127.0.0.1', r));
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));

  const url1 = `http://127.0.0.1:${s1.address().port}`;
  const url2 = `http://127.0.0.1:${s2.address().port}`;

  const lb = createLoadBalancer({
    port: 0,
    targets: [url1, url2],
    strategy: 'round-robin',
    healthCheck: { intervalMs: 100, timeoutMs: 300, unhealthyThreshold: 1 },
    maxRetries: 2,
  });

  const { port } = await lb.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  // Stop backend-1 completely
  await new Promise((r) => s1.close(r));

  // Give health check a brief tick to run
  await new Promise((r) => setTimeout(r, 150));

  const r1 = await getText(baseUrl);
  const r2 = await getText(baseUrl);

  assert.equal(r1, 'backend-2');
  assert.equal(r2, 'backend-2');

  await lb.stop();
  await new Promise((r) => s2.close(r));
});

test('routes concurrent requests using least-connections', async () => {
  const slowBackend = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200);
      return res.end('ok');
    }
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('slow-backend');
    }, 120);
  });

  const fastBackend = createMockServer('fast-backend');

  await new Promise((r) => slowBackend.listen(0, '127.0.0.1', r));
  await new Promise((r) => fastBackend.listen(0, '127.0.0.1', r));

  const slowUrl = `http://127.0.0.1:${slowBackend.address().port}`;
  const fastUrl = `http://127.0.0.1:${fastBackend.address().port}`;

  const lb = createLoadBalancer({
    port: 0,
    targets: [slowUrl, fastUrl],
    strategy: 'least-connections',
    healthCheck: { intervalMs: 60000 },
  });

  const { port } = await lb.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  // First request goes to slow-backend (0 vs 0) and holds an active connection
  const firstReq = getText(baseUrl);
  await new Promise((r) => setTimeout(r, 20));

  // Second request arrives while slow-backend has 1 active connection and fast-backend has 0
  const secondResult = await getText(baseUrl);
  const firstResult = await firstReq;

  assert.equal(firstResult, 'slow-backend');
  assert.equal(secondResult, 'fast-backend');

  await lb.stop();
  await new Promise((r) => slowBackend.close(r));
  await new Promise((r) => fastBackend.close(r));
});


test('routes requests from the same IP to the same backend using ip-hash', async () => {
  const s1 = createMockServer('backend-1');
  const s2 = createMockServer('backend-2');

  await new Promise((r) => s1.listen(0, '127.0.0.1', r));
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));

  const url1 = `http://127.0.0.1:${s1.address().port}`;
  const url2 = `http://127.0.0.1:${s2.address().port}`;

  const lb = createLoadBalancer({
    port: 0,
    targets: [url1, url2],
    strategy: 'ip-hash',
    healthCheck: { intervalMs: 60000 },
  });

  const { port } = await lb.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const r1 = await getTextWithIp(baseUrl, '192.168.1.10');
  const r2 = await getTextWithIp(baseUrl, '192.168.1.10');
  const r3 = await getTextWithIp(baseUrl, '192.168.1.10');

  assert.equal(r1, r2);
  assert.equal(r2, r3);

  await lb.stop();
  await new Promise((r) => s1.close(r));
  await new Promise((r) => s2.close(r));
});

test('distributes different client IPs across backends using ip-hash', async () => {
  const s1 = createMockServer('backend-1');
  const s2 = createMockServer('backend-2');

  await new Promise((r) => s1.listen(0, '127.0.0.1', r));
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));

  const url1 = `http://127.0.0.1:${s1.address().port}`;
  const url2 = `http://127.0.0.1:${s2.address().port}`;

  const lb = createLoadBalancer({
    port: 0,
    targets: [url1, url2],
    strategy: 'ip-hash',
    healthCheck: { intervalMs: 60000 },
  });

  const { port } = await lb.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const ips = ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4', '10.0.0.5'];
  const results = new Set();

  for (const ip of ips) {
    results.add(await getTextWithIp(baseUrl, ip));
  }

  assert.ok(results.size >= 2);

  await lb.stop();
  await new Promise((r) => s1.close(r));
  await new Promise((r) => s2.close(r));
});