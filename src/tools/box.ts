import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

export function registerBoxTools(server: McpServer): void {
  server.tool(
    'get_current_box',
    'Get the current veggie box contents with freshness status and translations',
    { force_refresh: z.boolean().optional().describe('Force re-fetch from provider, ignoring cache') },
    async (_params) => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'refresh_box_contents',
    'Force refresh the veggie box contents from the provider',
    {},
    async () => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'mark_item_used',
    'Mark a box item as used/consumed',
    { item_id: z.number().describe('The ID of the box item to mark as used') },
    async (_params) => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'get_eating_order',
    'Get items sorted by optimal eating order (most perishable first)',
    {},
    async () => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );

  server.tool(
    'get_freshness_status',
    'Get freshness status of all current box items with days remaining',
    {},
    async () => {
      return {
        content: [{ type: 'text', text: 'Not yet implemented - Plan 01-03' }],
      };
    }
  );
}
