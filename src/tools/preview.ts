import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { PreviewService } from '../services/preview.js';

export interface PreviewToolServices {
  preview: PreviewService;
}

export function registerPreviewTools(server: McpServer, services: PreviewToolServices): void {
  server.tool(
    'preview_next_delivery',
    'Preview likely contents of next week\'s Aarstiderne box by scraping the "Ugens menuer" page, enriched with seasonal context for Denmark. Best-effort — may not always be available. Result is cached for 6 hours.',
    {
      force_refresh: z
        .boolean()
        .optional()
        .describe('Bypass cache and re-scrape (default false)'),
    },
    async (params) => {
      try {
        const result = await services.preview.previewNextDelivery({
          forceRefresh: params.force_refresh ?? false,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error previewing delivery: ${message}` }],
          isError: true,
        };
      }
    }
  );
}
