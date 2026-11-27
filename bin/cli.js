#!/usr/bin/env node
const { createLoadBalancer } = require('../src');

function printHelp() {
  console.log(`
Usage: node-lb [options]

Options:
  --port <number>          Port to listen on (default: 8080)
  --targets <urls>         Comma-separated backend URLs (default: http://127.0.0.1:3001)
  --strategy <name>        Routing strategy: round-robin | least-connections (default: round-robin)
  --interval <ms>          Health check interval in ms (default: 3000)
  --timeout <ms>           Health check timeout in ms (default: 1000)
  --health-path <path>     Health check path (default: /health)
  --help, -h               Show this help message
`);
}

function parseArgs(argv) {
  const args = { healthCheck: {} };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]);
    } else if (token === '--targets' && argv[i + 1]) {
      args.targets = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (token === '--strategy' && argv[i + 1]) {
      args.strategy = argv[++i];
    } else if (token === '--interval' && argv[i + 1]) {
      args.healthCheck.intervalMs = Number(argv[++i]);
    } else if (token === '--timeout' && argv[i + 1]) {
      args.healthCheck.timeoutMs = Number(argv[++i]);
    } else if (token === '--health-path' && argv[i + 1]) {
      args.healthCheck.path = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete option: ${token}`);
    }
  }

  return args;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));

  if (parsed.help) {
    printHelp();
    process.exit(0);
  }

  const port = parsed.port ?? 8080;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${port}. Must be between 1 and 65535.`);
  }

  const targets = parsed.targets ?? ['http://127.0.0.1:3001'];
  if (targets.length === 0) {
    throw new Error('At least one target URL is required.');
  }

  const lb = createLoadBalancer({
    port,
    targets,
    strategy: parsed.strategy ?? 'round-robin',
    healthCheck: parsed.healthCheck,
  });

  const { port: boundPort, host, backends } = await lb.start();
  console.log(`Load balancer listening on http://${host}:${boundPort}`);
  console.log(`Strategy: ${parsed.strategy ?? 'round-robin'}`);
  console.log(`Backends: ${backends.map((b) => b.url).join(', ')}`);

  const shutdown = async () => {
    await lb.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});