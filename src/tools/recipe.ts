import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { RecipeService } from '../services/recipe.js';
import type { DeliveryService } from '../services/delivery.js';

export interface RecipeToolServices {
  recipe: RecipeService;
  delivery: DeliveryService;
}

export function registerRecipeTools(server: McpServer, services: RecipeToolServices): void {
  server.tool(
    'generate_recipes',
    'Generate 2-3 zero-waste recipes using current box contents, tailored to the household profile including kid-friendly strategies for the picky 7-year-old',
    {
      force_refresh: z.boolean().optional().describe('Bypass cache and regenerate'),
      max_recipes: z.number().min(1).max(5).optional().describe('Number of recipes (default 3)'),
    },
    async (params) => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const recipes = await services.recipe.generateRecipes(box, {
          forceRefresh: params.force_refresh ?? false,
          maxRecipes: params.max_recipes ?? 3,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  recipes,
                  count: recipes.length,
                  boxWeek: box.weekNumber,
                  generatedAt: new Date().toISOString(),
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
          content: [{ type: 'text' as const, text: `Error generating recipes: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_meal_plan',
    'Generate a 7-day structured eating plan for the current box, scheduling most perishable items earliest (Day 1 = delivery day)',
    {},
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const mealPlan = await services.recipe.generateMealPlan(box);
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(mealPlan, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text' as const, text: `Error generating meal plan: ${message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'analyze_waste_risk',
    'Identify box items at risk of going to waste -- items near end of freshness window not covered by the current meal plan',
    {},
    async () => {
      try {
        const box = await services.delivery.getCurrentBox({});
        const mealPlan = await services.recipe.generateMealPlan(box);
        const riskItems = services.recipe.analyzeWasteRisk(box, mealPlan);
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  items: riskItems,
                  summary: {
                    high: riskItems.filter((i) => i.riskLevel === 'high').length,
                    medium: riskItems.filter((i) => i.riskLevel === 'medium').length,
                    low: riskItems.filter((i) => i.riskLevel === 'low').length,
                  },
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
          content: [{ type: 'text' as const, text: `Error analyzing waste risk: ${message}` }],
          isError: true,
        };
      }
    }
  );
}
