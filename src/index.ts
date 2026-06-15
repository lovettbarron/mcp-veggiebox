import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { db, sqlite } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { runSeeds } from './seed/run.js';

// Repositories
import * as configRepo from './repositories/config.js';
import * as translationRepo from './repositories/translation.js';
import * as freshnessRepo from './repositories/freshness.js';
import * as cacheRepo from './repositories/cache.js';
import * as boxRepo from './repositories/box.js';

// Services
import * as llmService from './services/llm.js';
import { TranslationService } from './services/translation.js';
import { FreshnessService } from './services/freshness.js';
import { DeliveryService } from './services/delivery.js';
import { RecipeService } from './services/recipe.js';
import { AlertService } from './services/alerts.js';
import { PreviewService } from './services/preview.js';
import { ProduceKnowledgeService } from './services/produce-knowledge.js';

// Provider
import { fetchBox } from './providers/aarstiderne.js';

// MCP registrations
import { registerBoxTools } from './tools/box.js';
import { registerConfigTools } from './tools/config.js';
import { registerRecipeTools } from './tools/recipe.js';
import { registerAlertTools } from './tools/alerts.js';
import { registerPreviewTools } from './tools/preview.js';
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

// Instantiate services with dependency injection
const translationService = new TranslationService(
  { get: translationRepo.getTranslation, save: translationRepo.saveTranslation },
  { translateProduceName: llmService.translateProduceName }
);

const freshnessService = new FreshnessService(
  {
    getByName: freshnessRepo.getByName,
    getLLMEstimate: freshnessRepo.getLLMEstimate,
    save: freshnessRepo.saveFreshnessRecord,
    saveLLMEstimate: freshnessRepo.saveLLMEstimate,
  },
  { estimateFreshness: llmService.estimateFreshness }
);

const deliveryService = new DeliveryService(
  fetchBox,
  {
    get: cacheRepo.getCache,
    set: cacheRepo.setCache,
    invalidate: cacheRepo.invalidateCache,
  },
  {
    saveDelivery: boxRepo.saveDelivery,
    getLatestDelivery: boxRepo.getLatestDelivery,
    getItems: boxRepo.getItems,
    markItemUsed: boxRepo.markItemUsed,
    saveItems: boxRepo.saveItems,
  },
  translationService,
  freshnessService,
  { get: configRepo.getConfig }
);

const produceKnowledge = new ProduceKnowledgeService();

const alertService = new AlertService(deliveryService, produceKnowledge);

const previewService = new PreviewService(
  { get: cacheRepo.getCache, set: cacheRepo.setCache },
  { generateSeasonalContextLLM: llmService.generateSeasonalContextLLM }
);

const recipeService = new RecipeService(
  { generateRecipesLLM: llmService.generateRecipesLLM, generateMealPlanLLM: llmService.generateMealPlanLLM },
  { get: cacheRepo.getCache, set: cacheRepo.setCache, invalidate: cacheRepo.invalidateCache },
  { get: configRepo.getConfig },
  produceKnowledge
);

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

  // Register all tools, resources, prompts with services
  registerBoxTools(server, { delivery: deliveryService, freshness: freshnessService, knowledge: produceKnowledge });
  registerRecipeTools(server, { recipe: recipeService, delivery: deliveryService });
  registerAlertTools(server, { alert: alertService });
  registerPreviewTools(server, { preview: previewService });
  registerConfigTools(server, {
    config: { get: configRepo.getConfig, set: configRepo.setConfig },
    cache: { invalidate: cacheRepo.invalidateCache },
  });
  registerResources(server, {
    delivery: deliveryService,
    config: { get: configRepo.getConfig, getAll: configRepo.getAllConfig },
  });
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
