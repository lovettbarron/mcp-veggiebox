import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerPrompts(server: McpServer): void {
  server.prompt(
    'freshness_brief',
    'Generate a brief summary of current box freshness state for quick reference',
    {},
    async () => {
      return {
        messages: [
          {
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: [
                'Please provide a brief freshness summary for my current veggie box.',
                '',
                'Use the get_freshness_status tool to check the current state of all items.',
                'Then summarize:',
                '1. Items that need to be eaten TODAY or TOMORROW (urgent - 0-2 days remaining)',
                '2. Items that should be eaten within the next 3 days (3-4 days remaining)',
                '3. Items that are still fresh and can wait (5+ days remaining)',
                '',
                'For urgent items, suggest quick ways to use them (simple recipes or prep ideas).',
                'Mention optimal storage for items that can last longer.',
                'Keep the response concise and actionable — think meal planning for a family of 3.',
              ].join('\n'),
            },
          },
        ],
      };
    }
  );

  server.prompt(
    'eating_order_brief',
    'Generate a narrative eating plan summarizing what to cook this week and in what order, based on box freshness and a generated meal plan',
    {},
    async () => {
      return {
        messages: [
          {
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: [
                'Please create a brief weekly eating brief for my veggie box.',
                '',
                'Step 1: Call the get_eating_order tool to see items sorted by urgency.',
                'Step 2: Call the get_meal_plan tool to get the structured 7-day plan.',
                'Step 3: Write a friendly 3-4 paragraph narrative that:',
                '  - Opens with what to eat TODAY and TOMORROW (the most perishable items)',
                '  - Describes what to cook mid-week (days 3-4) and why',
                '  - Closes with what\'s stable and can wait until the weekend',
                '  - Mentions kid-friendly options where relevant (picky 7-year-old in the household)',
                '',
                'Keep the tone warm and practical. This is a family of 3 managing a weekly organic veggie box.',
              ].join('\n'),
            },
          },
        ],
      };
    }
  );
}
