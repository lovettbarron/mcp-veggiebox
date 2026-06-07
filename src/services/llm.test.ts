import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FamilyProfile } from './llm.js';

// Shared mock create function
const mockCreate = vi.fn();

// Mock openai at the top level - must be hoisted
vi.mock('openai', () => {
  return {
    default: class MockOpenAI {
      chat = {
        completions: {
          create: mockCreate,
        },
      };
    },
  };
});

describe('generateRecipesLLM', () => {
  const items = [
    { nameEnglish: 'carrots', quantity: '1 kg' },
    { nameEnglish: 'potatoes', quantity: '2 kg' },
  ];

  const familyProfile: FamilyProfile = {
    adults: 2,
    children: [{ age: 7, pickyTextures: ['mushy'], avoids: ['spicy'] }],
  };

  beforeEach(() => {
    mockCreate.mockReset();
  });

  it('retries on empty response and succeeds on second attempt', async () => {
    const { generateRecipesLLM } = await import('./llm.js');

    const validResponse = JSON.stringify([
      {
        name: 'Carrot Fritters',
        description: 'Crispy fritters',
        ingredients: [{ item: 'carrots', amount: '500g' }],
        instructions: 'Grate and fry',
        kidFriendlyNotes: 'Fun finger food',
      },
    ]);

    // First call returns empty (triggers retry), second succeeds
    mockCreate
      .mockResolvedValueOnce({
        choices: [{ message: { content: '' } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: validResponse } }],
      });

    const result = await generateRecipesLLM(items, familyProfile);
    expect(result).toBe(validResponse);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('throws RecipeLLMError when all 3 retries return empty content', async () => {
    const { generateRecipesLLM, RecipeLLMError } = await import('./llm.js');

    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '' } }],
    });

    await expect(generateRecipesLLM(items, familyProfile)).rejects.toThrow(RecipeLLMError);
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });
});

describe('generateMealPlanLLM', () => {
  const items = [
    { nameEnglish: 'spinach', refrigerateMin: 2, refrigerateMax: 4 },
    { nameEnglish: 'potatoes', refrigerateMin: 14, refrigerateMax: 21 },
  ];

  const familyProfile: FamilyProfile = {
    adults: 2,
    children: [{ age: 7 }],
  };

  beforeEach(() => {
    mockCreate.mockReset();
  });

  it('prompt contains Day 1 and Day 7 keywords', async () => {
    const { generateMealPlanLLM } = await import('./llm.js');

    const validResponse = JSON.stringify({
      days: [
        { day: 1, theme: 'Greens', items: ['spinach'], meals: [{ type: 'dinner', suggestion: 'Spinach pasta' }] },
        { day: 7, theme: 'Root', items: ['potatoes'], meals: [{ type: 'dinner', suggestion: 'Baked potatoes' }] },
      ],
    });

    mockCreate.mockResolvedValueOnce({
      choices: [{ message: { content: validResponse } }],
    });

    await generateMealPlanLLM(items, familyProfile);

    // Verify the system prompt mentions Day 1 and Day 7
    const callArgs = mockCreate.mock.calls[0][0];
    const systemMessage = callArgs.messages.find((m: { role: string }) => m.role === 'system');
    expect(systemMessage.content).toContain('Day 1');
    expect(systemMessage.content).toContain('Day 7');
  });

  it('throws RecipeLLMError when all 3 retries return empty content', async () => {
    const { generateMealPlanLLM, RecipeLLMError } = await import('./llm.js');

    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '' } }],
    });

    await expect(generateMealPlanLLM(items, familyProfile)).rejects.toThrow(RecipeLLMError);
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });
});
