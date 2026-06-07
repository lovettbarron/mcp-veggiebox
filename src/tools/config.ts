import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { setConfig, getConfig } from '../repositories/config.js';
import type { invalidateCache } from '../repositories/cache.js';

export interface ConfigToolServices {
  config: {
    get: typeof getConfig;
    set: typeof setConfig;
  };
  cache: {
    invalidate: typeof invalidateCache;
  };
}

export function registerConfigTools(server: McpServer, services: ConfigToolServices): void {
  server.tool(
    'configure_delivery',
    'Set delivery day of week and optional override date',
    {
      delivery_day: z
        .enum(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
        .describe('Day of the week for regular deliveries'),
      override_date: z
        .string()
        .optional()
        .describe('ISO date for next delivery override (e.g. "2026-06-12")'),
    },
    async (params) => {
      try {
        services.config.set('delivery_day', params.delivery_day);
        if (params.override_date) {
          services.config.set('override_delivery_date', params.override_date);
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({
                success: true,
                deliveryDay: params.delivery_day,
                overrideDate: params.override_date ?? null,
              }),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error configuring delivery: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'set_box_url',
    'Set the Aarstiderne box URL to track',
    {
      url: z.string().url().describe('Full Aarstiderne product page URL'),
    },
    async (params) => {
      try {
        // Per T-01-04: validate URL is from aarstiderne.com
        const parsedUrl = new URL(params.url);
        if (!parsedUrl.hostname.endsWith('aarstiderne.com')) {
          return {
            content: [
              {
                type: 'text' as const,
                text: 'Error: URL must be from aarstiderne.com domain',
              },
            ],
            isError: true,
          };
        }

        services.config.set('box_url', params.url);
        // Invalidate cache so next fetch uses new URL
        services.cache.invalidate('current_box');

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({
                success: true,
                boxUrl: params.url,
                note: 'Cache invalidated. Next get_current_box will fetch from new URL.',
              }),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error setting box URL: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'update_family_profile',
    'Update household family profile (members, ages, preferences)',
    {
      profile: z.string().describe('JSON string of family profile'),
    },
    async (params) => {
      try {
        // Validate it's valid JSON
        JSON.parse(params.profile);
        services.config.set('family_profile', params.profile);

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({
                success: true,
                note: 'Family profile updated. Will be used for recipe and portion recommendations.',
              }),
            },
          ],
        };
      } catch (err) {
        if (err instanceof SyntaxError) {
          return {
            content: [
              {
                type: 'text' as const,
                text: 'Error: profile must be a valid JSON string',
              },
            ],
            isError: true,
          };
        }
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error updating profile: ${message}` }],
          isError: true,
        };
      }
    }
  );
}
