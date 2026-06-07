import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerResources(server: McpServer): void {
  server.resource(
    'current-box',
    'veggie://box/current',
    { description: 'Current veggie box contents with freshness and translation data' },
    async () => {
      return {
        contents: [
          {
            uri: 'veggie://box/current',
            mimeType: 'application/json',
            text: JSON.stringify({
              status: 'stub',
              message: 'Not yet implemented - Plan 01-03',
              items: [],
            }),
          },
        ],
      };
    }
  );

  server.resource(
    'freshness-status',
    'veggie://freshness/status',
    { description: 'Freshness status overview for all current box items' },
    async () => {
      return {
        contents: [
          {
            uri: 'veggie://freshness/status',
            mimeType: 'application/json',
            text: JSON.stringify({
              status: 'stub',
              message: 'Not yet implemented - Plan 01-03',
              items: [],
            }),
          },
        ],
      };
    }
  );

  server.resource(
    'upcoming-schedule',
    'veggie://schedule/upcoming',
    { description: 'Upcoming delivery schedule based on configured delivery day' },
    async () => {
      return {
        contents: [
          {
            uri: 'veggie://schedule/upcoming',
            mimeType: 'application/json',
            text: JSON.stringify({
              status: 'stub',
              message: 'Not yet implemented - Plan 01-03',
              nextDelivery: null,
            }),
          },
        ],
      };
    }
  );

  server.resource(
    'config',
    'veggie://config',
    { description: 'Current server configuration (delivery day, box URL, languages, family profile)' },
    async () => {
      return {
        contents: [
          {
            uri: 'veggie://config',
            mimeType: 'application/json',
            text: JSON.stringify({
              status: 'stub',
              message: 'Not yet implemented - Plan 01-03',
              config: {},
            }),
          },
        ],
      };
    }
  );
}
