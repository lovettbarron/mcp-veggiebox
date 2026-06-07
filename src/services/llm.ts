import OpenAI from 'openai';

const LLM_BASE_URL = process.env.LLM_BASE_URL ?? 'http://100.121.41.62:11434/v1';
const LLM_MODEL = process.env.LLM_MODEL ?? 'qwen3.6:27b';
const LLM_API_KEY = process.env.LLM_API_KEY ?? 'ollama';

const client = new OpenAI({
  baseURL: LLM_BASE_URL,
  apiKey: LLM_API_KEY,
});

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
      const response = await client.chat.completions.create({
        model: LLM_MODEL,
        temperature: 0.1,
        max_tokens: 30,
        messages: [
          {
            role: 'system',
            content:
              'You are a produce translator. Translate the Danish produce name to English. ' +
              'Return ONLY the English name, nothing else. No explanation, no punctuation.',
          },
          {
            role: 'user',
            content: danish,
          },
        ],
      });

      const result = response.choices[0]?.message?.content?.trim();
      if (result && result.length > 0) {
        return result.toLowerCase();
      }
    } catch (err) {
      console.error(`LLM translation attempt ${attempt + 1} failed for "${danish}":`, err);
    }
  }

  // Fallback: return the Danish name as-is
  console.warn(`LLM translation failed for "${danish}" — using Danish name as fallback`);
  return danish;
}

/**
 * Estimate freshness window for a produce item using the local LLM.
 * Uses conservative bias -- err on shorter shelf life.
 */
export async function estimateFreshness(nameEnglish: string): Promise<FreshnessEstimate> {
  try {
    const response = await client.chat.completions.create({
      model: LLM_MODEL,
      temperature: 0.2,
      max_tokens: 150,
      messages: [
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
    });

    const content = response.choices[0]?.message?.content?.trim();
    if (content) {
      // Extract JSON from response (handle potential markdown code blocks)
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
