import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

export function registerConfigTools(server: McpServer): void {
  server.tool(
    'configure_delivery',
    'Set the delivery day-of-week and optionally override next delivery date',
    {
      delivery_day: z.string().describe('Day of week for regular delivery (e.g., "thursday")'),
      override_date: z
        .string()
        .optional()
        .describe('Override next delivery date (ISO format, e.g., "2026-06-12")'),
    },
    async (_params) => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'set_box_url',
    'Set the Aarstiderne box URL to track',
    { url: z.string().describe('Full URL of the Aarstiderne box product page') },
    async (_params) => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'update_family_profile',
    'Update the family profile (members, ages, dietary preferences)',
    {
      profile: z
        .string()
        .describe('JSON string with family profile data (adults, children with ages/preferences)'),
    },
    async (_params) => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );
}
