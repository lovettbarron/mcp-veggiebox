const LLM_BASE_URL = process.env.LLM_BASE_URL ?? 'http://localhost:11434';
const LLM_MODEL = process.env.LLM_MODEL ?? 'qwen3.6:27b';
const LLM_TIMEOUT = parseInt(process.env.LLM_TIMEOUT ?? '120000', 10);

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OllamaChatResponse {
  message: { role: string; content: string };
  done: boolean;
}

async function ollamaChat(
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number } = {}
): Promise<string> {
  const response = await fetch(`${LLM_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages,
      think: false,
      stream: false,
      options: {
        num_predict: opts.maxTokens ?? 500,
        temperature: opts.temperature ?? 0.3,
      },
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT),
  });

  if (!response.ok) {
    throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as OllamaChatResponse;
  return data.message?.content?.trim() ?? '';
}

export interface FreshnessEstimate {
  refrigerateMin: number;
  refrigerateMax: number;
  storageTip: string;
}

/**
 * Translate a Danish produce name to English using the local LLM.
 * Retries once on empty response, then falls back to returning the Danish name.
 */
export async function translateProduceName(danish: string): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await ollamaChat(
        [
          {
            role: 'system',
            content:
              'You are a produce translator. Translate the Danish produce name to English. ' +
              'Return ONLY the English name, nothing else. No explanation, no punctuation.',
          },
          { role: 'user', content: danish },
        ],
        { maxTokens: 30, temperature: 0.1 }
      );

      if (result && result.length > 0) {
        return result.toLowerCase();
      }
    } catch (err) {
      console.error(`LLM translation attempt ${attempt + 1} failed for "${danish}":`, err);
    }
  }

  console.warn(`LLM translation failed for "${danish}" — using Danish name as fallback`);
  return danish;
}

/**
 * Estimate freshness window for a produce item using the local LLM.
 * Uses conservative bias -- err on shorter shelf life.
 */
export async function estimateFreshness(nameEnglish: string): Promise<FreshnessEstimate> {
  try {
    const content = await ollamaChat(
      [
        {
          role: 'system',
          content:
            'You are a food safety expert. Estimate the refrigerated shelf life for fresh produce. ' +
            'Be CONSERVATIVE — err on the shorter side for safety. ' +
            'Return ONLY valid JSON with this exact structure: ' +
            '{"refrigerateMin": <days>, "refrigerateMax": <days>, "storageTip": "<brief tip>"}',
        },
        {
          role: 'user',
          content: `How long does fresh ${nameEnglish} last in the refrigerator?`,
        },
      ],
      { maxTokens: 150, temperature: 0.2 }
    );

    if (content) {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as FreshnessEstimate;
        if (
          typeof parsed.refrigerateMin === 'number' &&
          typeof parsed.refrigerateMax === 'number' &&
          typeof parsed.storageTip === 'string'
        ) {
          return parsed;
        }
      }
    }
  } catch (err) {
    console.error(`LLM freshness estimation failed for "${nameEnglish}":`, err);
  }

  // Conservative fallback: 3-5 days
  return {
    refrigerateMin: 3,
    refrigerateMax: 5,
    storageTip: 'Store in refrigerator. Use within a few days for best quality.',
  };
}

// ─── Recipe & Meal Plan Generation ──────────────────────────────────────────

export interface FamilyProfile {
  adults: number;
  children: Array<{ age: number; pickyTextures?: string[]; avoids?: string[] }>;
}

export class RecipeLLMError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeLLMError';
  }
}

/**
 * Retry wrapper with exponential backoff (1s, 2s, 4s).
 * Throws RecipeLLMError if all attempts fail.
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3
): Promise<T> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const result = await fn();
      return result;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      }
    }
  }
  throw new RecipeLLMError(
    `All ${maxAttempts} retry attempts exhausted: ${lastError?.message ?? 'unknown error'}`
  );
}

/**
 * Generate recipes using the local LLM (Ollama).
 * Sends a structured prompt with family constraints and returns raw JSON string.
 * Retries up to 3 times with exponential backoff on network error or empty content.
 */
export async function generateRecipesLLM(
  items: Array<{ nameEnglish: string; quantity: string }>,
  familyProfile: FamilyProfile,
  opts?: { maxRecipes?: number; produceContext?: string }
): Promise<string> {
  const maxRecipes = opts?.maxRecipes ?? 3;
  const itemList = items.map((i) => `${i.nameEnglish} (${i.quantity})`).join(', ');

  const childrenDesc = familyProfile.children
    .map((c) => {
      let desc = `${c.age}-year-old`;
      if (c.pickyTextures?.length) desc += ` (avoids textures: ${c.pickyTextures.join(', ')})`;
      if (c.avoids?.length) desc += ` (avoids flavors: ${c.avoids.join(', ')})`;
      return desc;
    })
    .join('; ');

  let systemPrompt =
    `You are a zero-waste recipe assistant for a Danish family.\n` +
    `Family: ${familyProfile.adults} adults, children: ${childrenDesc}.\n` +
    `CONSTRAINT: Use ONLY the produce listed. Do not add ingredients not in the list.\n` +
    `CONSTRAINT: One child is 7 years old and texture-sensitive. Include kid-friendly strategies: hiding vegetables in sauces, familiar shapes (nuggets, fritters), mild flavors.\n` +
    `Return ONLY a valid JSON array. No prose, no markdown.\n` +
    `JSON schema: [{"name": string, "description": string, "ingredients": [{"item": string, "amount": string}], "instructions": string, "kidFriendlyNotes": string}]`;

  if (opts?.produceContext) {
    systemPrompt += `\n\nProduce knowledge (use for pairings, kid strategies, and yield estimates):\n${opts.produceContext}`;
  }

  return withRetry(async () => {
    const content = await ollamaChat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Generate ${maxRecipes} recipes using these vegetables: ${itemList}` },
      ],
      { maxTokens: 2000, temperature: 0.4 }
    );

    if (!content) {
      throw new RecipeLLMError('Empty response from LLM');
    }
    return content;
  });
}

/**
 * Generate a 7-day meal plan using the local LLM (Ollama).
 * Items must be pre-sorted by perishability (refrigerateMin ASC).
 * Returns raw JSON string. Retries up to 3 times with exponential backoff.
 */
export async function generateMealPlanLLM(
  items: Array<{ nameEnglish: string; refrigerateMin: number; refrigerateMax: number }>,
  familyProfile: FamilyProfile,
  opts?: { produceContext?: string }
): Promise<string> {
  const itemList = items
    .map((i) => `${i.nameEnglish} (keeps ${i.refrigerateMin}-${i.refrigerateMax} days)`)
    .join(', ');

  const childrenDesc = familyProfile.children
    .map((c) => {
      let desc = `${c.age}-year-old`;
      if (c.pickyTextures?.length) desc += ` (avoids textures: ${c.pickyTextures.join(', ')})`;
      if (c.avoids?.length) desc += ` (avoids flavors: ${c.avoids.join(', ')})`;
      return desc;
    })
    .join('; ');

  let systemPrompt =
    `You are a zero-waste meal planning assistant for a Danish family of ${familyProfile.adults} adults and children: ${childrenDesc}.\n` +
    `Items are sorted most-perishable first. Schedule the most urgent items on Day 1.\n` +
    `Day 1 = delivery day. Day 7 = day before next delivery.\n` +
    `CONSTRAINT: Use ONLY the produce listed. Do not add ingredients not in the list.\n` +
    `CONSTRAINT: One child is 7 years old and texture-sensitive. Use kid-friendly strategies.\n` +
    `Return ONLY valid JSON.\n` +
    `Schema: {"days": [{"day": number, "theme": string, "items": [string], "meals": [{"type": "breakfast"|"lunch"|"dinner", "suggestion": string}]}]}`;

  if (opts?.produceContext) {
    systemPrompt += `\n\nProduce knowledge (use for pairings, kid strategies, and yield estimates):\n${opts.produceContext}`;
  }

  return withRetry(async () => {
    const content = await ollamaChat(
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Create a 7-day meal plan using these vegetables (sorted by urgency): ${itemList}`,
        },
      ],
      { maxTokens: 2000, temperature: 0.3 }
    );

    if (!content) {
      throw new RecipeLLMError('Empty response from LLM');
    }
    return content;
  });
}

// ─── Seasonal Context ──────────────────────────────────────────────────────────

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Generate seasonal context for Danish organic produce in a given month.
 * Never throws — returns a safe fallback string on failure.
 */
export async function generateSeasonalContextLLM(month: number): Promise<string> {
  const monthName = MONTH_NAMES[(month - 1) % 12] ?? 'January';
  try {
    return await withRetry(async () => {
      const content = await ollamaChat(
        [
          {
            role: 'system',
            content:
              'You are a Danish produce expert. Describe in 2-3 sentences what seasonal ' +
              `vegetables are typically available from Danish organic farms in ${monthName}. ` +
              'Focus on what is likely to appear in a weekly organic veggie box subscription ' +
              'this time of year. Be specific and practical.',
          },
          {
            role: 'user',
            content: `What's in season for organic veggie boxes in Denmark in ${monthName}?`,
          },
        ],
        { maxTokens: 200, temperature: 0.4 }
      );

      if (!content) {
        throw new RecipeLLMError('Empty seasonal context response from LLM');
      }
      return content;
    });
  } catch {
    return 'Seasonal information unavailable. Check your box contents for what\'s in season.';
  }
}
