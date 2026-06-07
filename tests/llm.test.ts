import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FamilyProfile } from '../src/services/llm.js';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

function mockOllamaResponse(content: string) {
  return {
    ok: true,
    json: async () => ({ message: { role: 'assistant', content }, done: true }),
  };
}

function mockOllamaEmpty() {
  return {
    ok: true,
    json: async () => ({ message: { role: 'assistant', content: '' }, done: true }),
  };
}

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
    mockFetch.mockReset();
  });

  it('retries on empty response and succeeds on second attempt', async () => {
    const { generateRecipesLLM } = await import('../src/services/llm.js');

    const validResponse = JSON.stringify([
      {
        name: 'Carrot Fritters',
        description: 'Crispy fritters',
        ingredients: [{ item: 'carrots', amount: '500g' }],
        instructions: 'Grate and fry',
        kidFriendlyNotes: 'Fun finger food',
      },
    ]);

    mockFetch
      .mockResolvedValueOnce(mockOllamaEmpty())
      .mockResolvedValueOnce(mockOllamaResponse(validResponse));

    const result = await generateRecipesLLM(items, familyProfile);
    expect(result).toBe(validResponse);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('throws RecipeLLMError when all 3 retries return empty content', async () => {
    const { generateRecipesLLM, RecipeLLMError } = await import('../src/services/llm.js');

    mockFetch.mockResolvedValue(mockOllamaEmpty());

    await expect(generateRecipesLLM(items, familyProfile)).rejects.toThrow(RecipeLLMError);
    expect(mockFetch).toHaveBeenCalledTimes(3);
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
    mockFetch.mockReset();
  });

  it('prompt contains Day 1 and Day 7 keywords', async () => {
    const { generateMealPlanLLM } = await import('../src/services/llm.js');

    const validResponse = JSON.stringify({
      days: [
        { day: 1, theme: 'Greens', items: ['spinach'], meals: [{ type: 'dinner', suggestion: 'Spinach pasta' }] },
        { day: 7, theme: 'Root', items: ['potatoes'], meals: [{ type: 'dinner', suggestion: 'Baked potatoes' }] },
      ],
    });

    mockFetch.mockResolvedValueOnce(mockOllamaResponse(validResponse));

    await generateMealPlanLLM(items, familyProfile);

    const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
    const systemMessage = callBody.messages.find((m: { role: string }) => m.role === 'system');
    expect(systemMessage.content).toContain('Day 1');
    expect(systemMessage.content).toContain('Day 7');
  });

  it('throws RecipeLLMError when all 3 retries return empty content', async () => {
    const { generateMealPlanLLM, RecipeLLMError } = await import('../src/services/llm.js');

    mockFetch.mockResolvedValue(mockOllamaEmpty());

    await expect(generateMealPlanLLM(items, familyProfile)).rejects.toThrow(RecipeLLMError);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
});
