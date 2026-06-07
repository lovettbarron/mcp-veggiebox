import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DeliveryService } from '../services/delivery.js';
import type { getConfig, getAllConfig } from '../repositories/config.js';

export interface ResourceServices {
  delivery: DeliveryService;
  config: {
    get: typeof getConfig;
    getAll: typeof getAllConfig;
  };
}

export function registerResources(server: McpServer, services: ResourceServices): void {
  server.resource(
    'current-box',
    'veggie://box/current',
    { description: 'Current veggie box contents with freshness and translation data' },
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        return {
          contents: [
            {
              uri: 'veggie://box/current',
              mimeType: 'application/json',
              text: JSON.stringify(box, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          contents: [
            {
              uri: 'veggie://box/current',
              mimeType: 'application/json',
              text: JSON.stringify({ error: message }),
            },
          ],
        };
      }
    }
  );

  server.resource(
    'freshness-status',
    'veggie://freshness/status',
    { description: 'Freshness state of all active box items' },
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const status = box.items
          .filter((item) => !item.usedAt)
          .map((item) => ({
            nameEnglish: item.nameEnglish,
            nameDanish: item.nameDanish,
            freshness: item.freshness,
          }));
        return {
          contents: [
            {
              uri: 'veggie://freshness/status',
              mimeType: 'application/json',
              text: JSON.stringify({ items: status, fetchedAt: box.fetchedAt }, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          contents: [
            {
              uri: 'veggie://freshness/status',
              mimeType: 'application/json',
              text: JSON.stringify({ error: message }),
            },
          ],
        };
      }
    }
  );

  server.resource(
    'upcoming-schedule',
    'veggie://schedule/upcoming',
    { description: 'Next delivery date and configured schedule' },
    async () => {
      try {
        const schedule = await services.delivery.getDeliverySchedule();
        return {
          contents: [
            {
              uri: 'veggie://schedule/upcoming',
              mimeType: 'application/json',
              text: JSON.stringify(schedule, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          contents: [
            {
              uri: 'veggie://schedule/upcoming',
              mimeType: 'application/json',
              text: JSON.stringify({ error: message }),
            },
          ],
        };
      }
    }
  );

  server.resource(
    'config',
    'veggie://config',
    { description: 'Current server configuration (languages, family profile, delivery settings)' },
    async () => {
      try {
        const allConfig = services.config.getAll();
        const configMap: Record<string, string> = {};
        for (const entry of allConfig) {
          configMap[entry.key] = entry.value;
        }
        return {
          contents: [
            {
              uri: 'veggie://config',
              mimeType: 'application/json',
              text: JSON.stringify(configMap, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          contents: [
            {
              uri: 'veggie://config',
              mimeType: 'application/json',
              text: JSON.stringify({ error: message }),
            },
          ],
        };
      }
    }
  );
}
