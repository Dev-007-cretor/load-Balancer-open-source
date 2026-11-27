# load-balancer-open-source

Lightweight HTTP load balancer for Node.js with active health checks, automatic failover, and pluggable routing strategies (`round-robin`,`least-connections` and `ip-hash`). Zero external runtime dependencies.

## Features

- **Pluggable Routing Strategies:** `round-robin`,`least-connections` and `ip-hash`.
- **Health Checks & Failover:** Periodically polls backend health endpoints and retries failed upstream connections.
- **CLI & Programmatic API:** Run directly from the terminal or embed inside a Node.js application.

## CLI Usage

```bash
node bin/cli.js --port 8080 --targets [http://127.0.0.1:3001](http://127.0.0.1:3001),[http://127.0.0.1:3002](http://127.0.0.1:3002) --strategy round-robin
```

### Options

| Flag | Default | Description |
| --- | --- | --- |
| `--port <number>` | `8080` | Port for the load balancer to listen on |
| `--targets <urls>` | `http://127.0.0.1:3001` | Comma-separated list of backend URLs |
| `--strategy <name>` | `round-robin` | Routing strategy (`round-robin`,`least-connections` or `ip-hash`) |
| `--interval <ms>` | `3000` | Health check polling interval in milliseconds |
| `--timeout <ms>` | `1000` | Health check request timeout in milliseconds |
| `--health-path <path>` | `/health` | Endpoint path checked on each backend |
| `--help, -h` | - | Display help message |

## Programmatic Usage

```js
const { createLoadBalancer } = require('load-balancer-open-source');

async function main() {
  const lb = createLoadBalancer({
    port: 8080,
    targets: ['[http://127.0.0.1:3001](http://127.0.0.1:3001)', '[http://127.0.0.1:3002](http://127.0.0.1:3002)'],
    strategy: 'least-connections',
    healthCheck: {
      intervalMs: 3000,
      timeoutMs: 1000,
      path: '/health',
    },
  });

  await lb.start();
  console.log('Load balancer running on port 8080');
}

main();
```

## Running Tests

```bash
npm test
```

## License

MIT