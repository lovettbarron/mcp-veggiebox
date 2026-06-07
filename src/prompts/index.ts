import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerPrompts(server: McpServer): void {
  server.prompt(
    'freshness_brief',
    'Generate a brief summary of current box freshness status, highlighting items to eat soon',
    {},
    async () => {
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                'Please provide a brief freshness summary for my current veggie box.',
                '',
                'Use the get_freshness_status tool to check the current state of all items.',
                'Then summarize:',
                '1. Items that need to be eaten TODAY or TOMORROW (urgent)',
                '2. Items that should be eaten within the next 3 days',
                '3. Items that are still fresh and can wait',
                '',
                'For urgent items, suggest quick ways to use them.',
                'Keep the response concise and actionable.',
              ].join('\n'),
            },
          },
        ],
      };
    }
  );
}
