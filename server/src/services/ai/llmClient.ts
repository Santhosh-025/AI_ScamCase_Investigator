import OpenAI from 'openai';
import { GoogleGenAI } from '@google/genai';
import { z, type ZodType, type ZodTypeDef } from 'zod';
import {
  extractedEntitiesSchema,
  type EvidenceType,
  type ExtractedEntities,
} from '@scamcase/shared';
import { env } from '../../config/env';
import { ServiceUnavailableError } from '../../middleware/errorHandler';
import { EVIDENCE_EXTRACTION_SYSTEM_PROMPT } from './prompts';

const multimodalExtractionResponseSchema = z.object({
  extractedText: z.string().nullable().optional(),
  entities: extractedEntitiesSchema,
});

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

class LlmClient {
  private openaiClient: OpenAI | null = null;
  private geminiClient: GoogleGenAI | null = null;

  isConfigured(): boolean {
    if (env.AI_PROVIDER === 'gemini') {
      return Boolean(env.GEMINI_API_KEY);
    }
    return Boolean(env.OPENAI_API_KEY);
  }

  private getOpenAI(): OpenAI {
    if (!env.OPENAI_API_KEY) {
      throw new ServiceUnavailableError(
        'OPENAI_API_KEY is not configured. Set OPENAI_API_KEY or switch AI_PROVIDER=gemini with GEMINI_API_KEY.'
      );
    }
    if (!this.openaiClient) {
      this.openaiClient = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    }
    return this.openaiClient;
  }

  private getGemini(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw new ServiceUnavailableError(
        'GEMINI_API_KEY is not configured. Set GEMINI_API_KEY or switch AI_PROVIDER=openai with OPENAI_API_KEY.'
      );
    }
    if (!this.geminiClient) {
      this.geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.geminiClient;
  }

  async generateStructuredJson<T>(
    systemPrompt: string,
    userPrompt: string,
    schema: ZodType<T, ZodTypeDef, unknown>
  ): Promise<T> {
    const rawText = await this.completeJsonText(systemPrompt, userPrompt);
    const cleaned = stripMarkdownFences(rawText);

    try {
      const parsedJson = JSON.parse(cleaned) as unknown;
      return schema.parse(parsedJson);
    } catch (firstErr) {
      // Single structured repair retry
      const repairPrompt = `Your previous JSON response failed schema validation: ${
        firstErr instanceof Error ? firstErr.message : 'Invalid JSON'
      }.\nReturn ONLY corrected valid JSON matching the requested schema.\nPrevious output:\n${cleaned}`;
      const repairedRaw = await this.completeJsonText(systemPrompt, repairPrompt);
      const repairedJson = JSON.parse(stripMarkdownFences(repairedRaw)) as unknown;
      return schema.parse(repairedJson);
    }
  }

  private async completeJsonText(systemPrompt: string, userPrompt: string): Promise<string> {
    try {
      if (env.AI_PROVIDER === 'gemini') {
        const ai = this.getGemini();
        const response = await ai.models.generateContent({
          model: env.GEMINI_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        });
        return response.text ?? '{}';
      }

      const client = this.getOpenAI();
      const completion = await client.chat.completions.create({
        model: env.OPENAI_MODEL,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });
      return completion.choices[0]?.message?.content ?? '{}';
    } catch (err) {
      if (err instanceof ServiceUnavailableError) throw err;
      const msg = err instanceof Error ? err.message : 'AI provider request failed';
      throw new ServiceUnavailableError(
        `AI provider (${env.AI_PROVIDER}) call failed: ${msg.slice(0, 260)}`
      );
    }
  }

  async extractMultimodalEvidence(params: {
    evidenceType: EvidenceType;
    textContent: string | null;
    imageBuffer?: Buffer;
    imageMimeType?: string;
  }): Promise<{ extractedText: string | null; entities: ExtractedEntities }> {
    const userPromptText = `Evidence type: ${params.evidenceType}\nText content (if any):\n${
      params.textContent ?? '(none — inspect attached image)'
    }`;

    let rawJsonText = '{}';

    if (env.AI_PROVIDER === 'gemini') {
      const ai = this.getGemini();
      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: userPromptText }];

      if (params.imageBuffer && params.imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: params.imageMimeType,
            data: params.imageBuffer.toString('base64'),
          },
        });
      }

      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: EVIDENCE_EXTRACTION_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });
      rawJsonText = response.text ?? '{}';
    } else {
      const client = this.getOpenAI();
      const contentParts: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
        { type: 'text', text: userPromptText },
      ];

      if (params.imageBuffer && params.imageMimeType) {
        const dataUri = `data:${params.imageMimeType};base64,${params.imageBuffer.toString(
          'base64'
        )}`;
        contentParts.push({
          type: 'image_url',
          image_url: { url: dataUri, detail: 'high' },
        });
      }

      const completion = await client.chat.completions.create({
        model: env.OPENAI_MODEL,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: EVIDENCE_EXTRACTION_SYSTEM_PROMPT },
          { role: 'user', content: contentParts },
        ],
      });
      rawJsonText = completion.choices[0]?.message?.content ?? '{}';
    }

    const parsed = multimodalExtractionResponseSchema.parse(
      JSON.parse(stripMarkdownFences(rawJsonText))
    );

    return {
      extractedText: parsed.extractedText ?? params.textContent ?? null,
      entities: parsed.entities,
    };
  }

  /**
   * Generates a 1536-dimensional embedding vector for pgvector storage.
   */
  async embedText(text: string): Promise<number[]> {
    const trimmed = text.trim().slice(0, 12000);
    if (!trimmed) {
      throw new Error('Cannot generate embedding for empty text.');
    }

    if (env.AI_PROVIDER === 'gemini') {
      const ai = this.getGemini();
      const res = await ai.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: trimmed,
        config: {
          outputDimensionality: 1536,
        },
      });
      const values = res.embeddings?.[0]?.values;
      if (!values || values.length !== 1536) {
        throw new Error(`Unexpected Gemini embedding dimension: ${values?.length ?? 0}`);
      }
      return values;
    }

    const client = this.getOpenAI();
    const res = await client.embeddings.create({
      model: env.OPENAI_EMBEDDING_MODEL,
      input: trimmed,
      dimensions: 1536,
    });
    const vector = res.data[0]?.embedding;
    if (!vector || vector.length !== 1536) {
      throw new Error(`Unexpected OpenAI embedding dimension: ${vector?.length ?? 0}`);
    }
    return vector;
  }
}

export const llmClient = new LlmClient();
