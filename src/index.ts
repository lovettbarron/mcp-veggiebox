import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { db, sqlite } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { runSeeds } from './seed/run.js';
import { registerBoxTools } from './tools/box.js';
import { registerConfigTools } from './tools/config.js';
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';

const PORT = parseInt(process.env.PORT ?? '3006', 10);
const DB_PATH = process.env.DB_PATH ?? './data/veggie.db';

// Ensure data directory exists
mkdirSync(dirname(DB_PATH), { recursive: true });

// Run migrations and seeds at startup (idempotent)
console.log('Running migrations...');
runMigrations(db);
console.log('Migrations complete.');

runSeeds();

// Express app
const app = express();
app.use(express.json());

// Health endpoint for K8s liveness/readiness probes
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'mcp-veggie' });
});

// MCP endpoint -- stateless per-request transport
app.post('/mcp', async (req, res) => {
  const server = new McpServer({
    name: 'mcp-veggie',
    version: '1.0.0',
  });

  // Register all tools, resources, prompts
  registerBoxTools(server);
  registerConfigTools(server);
  registerResources(server);
  registerPrompts(server);

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Start server
const server = app.listen(PORT, () => {
  console.log(`mcp-veggie listening on port ${PORT}`);
});

// SIGTERM handler -- critical for SQLite WAL safety
process.on('SIGTERM', () => {
  console.log('SIGTERM received -- closing SQLite connection');
  server.close();
  sqlite.close();
  process.exit(0);
});

// SIGINT handler (development)
process.on('SIGINT', () => {
  console.log('SIGINT received -- closing SQLite connection');
  server.close();
  sqlite.close();
  process.exit(0);
});
