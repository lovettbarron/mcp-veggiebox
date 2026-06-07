import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AlertService } from '../services/alerts.js';

export interface AlertToolServices {
  alert: AlertService;
}

export function registerAlertTools(server: McpServer, services: AlertToolServices): void {
  server.tool(
    'check_alerts',
    'Check for box items approaching end-of-life (within 1-2 days). Call this daily on a schedule via Hermes to stay ahead of produce waste.',
    {
      threshold_days: z
        .number()
        .min(1)
        .max(7)
        .optional()
        .describe('Days-to-expiry threshold for alerts (default 2)'),
    },
    async (params) => {
      try {
        const alerts = await services.alert.checkAlerts({
          thresholdDays: params.threshold_days,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  alerts,
                  count: alerts.length,
                  checkedAt: new Date().toISOString(),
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
          content: [{ type: 'text' as const, text: `Error: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_clearout_summary',
    'Get a summary of remaining box items with suggested uses. Most useful the day before a scheduled delivery. Hermes can call this to help plan use of remaining produce.',
    {},
    async () => {
      try {
        const summary = await services.alert.getClearoutSummary();
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(summary, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error: ${message}` }],
          isError: true,
        };
      }
    }
  );
}
