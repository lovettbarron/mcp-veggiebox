import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DeliveryService } from '../services/delivery.js';
import type { FreshnessService } from '../services/freshness.js';
import type { ProduceKnowledgeService } from '../services/produce-knowledge.js';

export interface BoxToolServices {
  delivery: DeliveryService;
  freshness: FreshnessService;
  knowledge?: ProduceKnowledgeService;
}

export function registerBoxTools(server: McpServer, services: BoxToolServices): void {
  server.tool(
    'get_current_box',
    "Fetch this week's Aarstiderne box contents with Danish and English names, freshness windows, storage tips, and eating order (most perishable first)",
    { force_refresh: z.boolean().optional().describe('Force re-fetch from provider, ignoring cache') },
    async (params) => {
      try {
        const box = await services.delivery.getCurrentBox({
          forceRefresh: params.force_refresh ?? false,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(box, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error fetching box: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'refresh_box_contents',
    'Force re-fetch box contents from Aarstiderne, bypassing cache',
    {},
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({ forceRefresh: true });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(box, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error refreshing box: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'mark_item_used',
    'Mark a box item as consumed/used',
    { item_id: z.number().describe('ID of the box item to mark as used') },
    async (params) => {
      try {
        await services.delivery.markItemUsed(params.item_id);
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ success: true, itemId: params.item_id, markedAt: new Date().toISOString() }),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error marking item: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_eating_order',
    'Get current box items sorted by optimal eating order (most perishable first)',
    {},
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const unused = box.items.filter((item) => !item.usedAt);

        // Sort by perishability, then use days_to_use_first_in_box as tiebreaker
        const sorted = [...unused].sort((a, b) => {
          const diff = a.freshness.refrigerateMin - b.freshness.refrigerateMin;
          if (diff !== 0) return diff;
          const aPriority = services.knowledge?.getDaysToUseFirst(a.nameEnglish) ?? 2;
          const bPriority = services.knowledge?.getDaysToUseFirst(b.nameEnglish) ?? 2;
          return aPriority - bPriority;
        });

        const eatingOrder = sorted.map((item, index) => ({
            priority: index + 1,
            nameEnglish: item.nameEnglish,
            nameDanish: item.nameDanish,
            daysMin: item.freshness.refrigerateMin,
            daysMax: item.freshness.refrigerateMax,
            tip: item.freshness.storageTip,
          }));

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ eatingOrder, totalItems: eatingOrder.length }, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error getting eating order: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_freshness_status',
    'Get freshness status of all current box items with days remaining and storage tips',
    {},
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const status = box.items
          .filter((item) => !item.usedAt)
          .map((item) => ({
            nameEnglish: item.nameEnglish,
            nameDanish: item.nameDanish,
            quantity: item.quantity,
            freshness: {
              minDays: item.freshness.refrigerateMin,
              maxDays: item.freshness.refrigerateMax,
              storageLocation: item.freshness.storageLocation,
              storageTip: item.freshness.storageTip,
              source: item.freshness.source,
            },
            wastePreventionTip:
              item.freshness.refrigerateMin <= 2
                ? (services.knowledge?.getWasteRescue(item.nameEnglish) ?? 'Use soon! Consider cooking today or freezing.')
                : item.freshness.refrigerateMin <= 4
                  ? 'Plan to use within a few days.'
                  : 'Good for the week. Store properly.',
          }));

        const storageWarnings = services.knowledge?.buildStorageWarnings(
          status.map(s => s.nameEnglish)
        ) ?? [];

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  items: status,
                  summary: {
                    total: status.length,
                    urgent: status.filter((s) => s.freshness.minDays <= 2).length,
                    thisWeek: status.filter((s) => s.freshness.minDays <= 5).length,
                  },
                  storageWarnings,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error getting freshness status: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'override_freshness',
    'Override freshness estimate for a produce item (user correction)',
    {
      name_english: z.string().describe('English name of the produce item'),
      refrigerate_min: z.number().describe('Minimum days the item lasts refrigerated'),
      refrigerate_max: z.number().describe('Maximum days the item lasts refrigerated'),
      storage_tip: z.string().optional().describe('Optional storage tip'),
    },
    async (params) => {
      try {
        await services.freshness.override(params.name_english, {
          refrigerateMin: params.refrigerate_min,
          refrigerateMax: params.refrigerate_max,
          storageTip: params.storage_tip,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({
                success: true,
                nameEnglish: params.name_english,
                refrigerateMin: params.refrigerate_min,
                refrigerateMax: params.refrigerate_max,
                storageTip: params.storage_tip ?? null,
                note: 'Override saved. Will take effect on next box fetch or refresh.',
              }),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error overriding freshness: ${message}` }],
          isError: true,
        };
      }
    }
  );
}
