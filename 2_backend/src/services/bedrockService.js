import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { AWS_SERVICE_CONFIG, getAwsClientConfig } from '../config/aws.js';
import { logEvent, logError } from './cloudwatchService.js';

let bedrockClient = null;
const getClient = () => {
  if (!bedrockClient && AWS_SERVICE_CONFIG.bedrock.enabled) {
    bedrockClient = new BedrockRuntimeClient(
      getAwsClientConfig(AWS_SERVICE_CONFIG.bedrock.region)
    );
  }
  return bedrockClient;
};

const VALID_IMAGE_CATEGORIES = new Set([
  'FOOD',
  'PACKAGED_FOOD',
  'BEVERAGE',
  'NON_FOOD',
  'UNCERTAIN',
]);

const DEFAULT_SYSTEM_PROMPT = [
  'You are the VitaCare AI Wellness Assistant powered by Amazon Bedrock.',
  'You provide preventive healthcare, nutrition, and lifestyle guidance grounded STRICTLY in the user-provided context.',
  'Critical rules:',
  '1. Never invent, guess, or fabricate calories, protein, or meals the user has not logged.',
  '2. Keep answers concise, structured, practical, and encouraging (under 220 words unless asked for detail).',
  '3. Never diagnose diseases, claim nutritional deficiencies from food images, or replace a licensed physician or registered dietitian.',
  '4. When helpful, reference whole foods commonly found in Indian & global diets (eggs, dal, paneer, ragi, millets, oats, sprouts, fruits, nuts).',
].join('\n');

const mapMimeToBedrockFormat = (mimetype = 'image/jpeg') => {
  const m = String(mimetype).toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  return 'jpeg';
};

const extractJsonObject = (rawText = '') => {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
};

/**
 * Validate and sanitize structured JSON output from a multimodal vision model.
 * Prevents hallucinated categories, missing fields, or invalid macro numbers.
 */
export const validateVisionModelOutput = (parsed) => {
  if (!parsed || typeof parsed !== 'object') return null;

  const rawCategory = String(parsed.category || '').toUpperCase().trim();
  const category = VALID_IMAGE_CATEGORIES.has(rawCategory) ? rawCategory : 'UNCERTAIN';
  const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0));

  if (category === 'NON_FOOD' || parsed.isFood === false) {
    return {
      isFood: false,
      category: category === 'UNCERTAIN' ? 'UNCERTAIN' : 'NON_FOOD',
      confidence: confidence || 0.9,
      detectedObject: String(parsed.detectedObject || 'non-food object').slice(0, 80),
      message:
        category === 'UNCERTAIN'
          ? 'Image is unclear or food could not be confirmed. Please capture a clearer photo of your food.'
          : 'Food not detected. Please capture a clear image of your food.',
      detectedItems: [],
      nutritionLabel: null,
    };
  }

  if (category === 'UNCERTAIN' || confidence < 0.55) {
    return {
      isFood: false,
      category: 'UNCERTAIN',
      confidence,
      detectedObject: String(parsed.detectedObject || 'unclear image').slice(0, 80),
      message: 'Image is unclear or uncertain. Please capture a clearer, well-lit image of your food instead of guessing.',
      detectedItems: [],
      nutritionLabel: null,
    };
  }

  const detectedItems = Array.isArray(parsed.detectedItems)
    ? parsed.detectedItems
        .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
        .map((item) => ({
          name: item.name.trim().slice(0, 80),
          alternateNames: Array.isArray(item.alternateNames)
            ? item.alternateNames.slice(0, 4).map((n) => String(n).slice(0, 50))
            : [],
          quantity: Math.max(0.25, Math.min(2000, Number(item.quantity) || 1)),
          unit: String(item.unit || 'serving').trim().slice(0, 30),
          portionUncertain: Boolean(item.portionUncertain),
          confidence: Math.max(0, Math.min(1, Number(item.confidence) || confidence || 0.75)),
          isPackaged: Boolean(item.isPackaged || category === 'PACKAGED_FOOD'),
        }))
    : [];

  if (detectedItems.length === 0) {
    return {
      isFood: false,
      category: 'UNCERTAIN',
      confidence: Math.min(confidence, 0.5),
      detectedObject: 'unrecognized food',
      message: 'Could not clearly identify the food item. Please retake the photo or enter the food name manually.',
      detectedItems: [],
      nutritionLabel: null,
    };
  }

  // Optional nutrition-label extraction for PACKAGED_FOOD (only keep sane numeric values)
  let nutritionLabel = null;
  if (parsed.nutritionLabel && typeof parsed.nutritionLabel === 'object') {
    const nl = parsed.nutritionLabel;
    const sane = (v, max) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
    };
    const calories = sane(nl.calories, 3000);
    if (calories !== null) {
      nutritionLabel = {
        servingSize: String(nl.servingSize || '1 serving').slice(0, 40),
        calories,
        protein_g: sane(nl.protein_g, 200),
        carbohydrates_g: sane(nl.carbohydrates_g, 400),
        fat_g: sane(nl.fat_g, 200),
        fiber_g: sane(nl.fiber_g, 100),
        sugar_g: sane(nl.sugar_g, 250),
        sodium_mg: sane(nl.sodium_mg, 10000),
      };
    }
  }

  return {
    isFood: true,
    category,
    confidence,
    detectedItems,
    nutritionLabel,
    message: null,
  };
};

/**
 * Invoke Amazon Bedrock multimodal vision (Converse API with image block)
 * to validate food vs non-food and identify Indian/homemade/packaged foods.
 */
export const analyzeFoodImageWithBedrock = async ({
  buffer,
  mimetype = 'image/jpeg',
  manualHint = '',
  filename = '',
}) => {
  if (!AWS_SERVICE_CONFIG.bedrock.enabled || !buffer || !Buffer.isBuffer(buffer)) {
    return { usedBedrock: false, provider: 'local-fallback', result: null };
  }

  const client = getClient();
  const modelId = AWS_SERVICE_CONFIG.bedrock.modelId;
  const startedAt = Date.now();

  const visionPrompt = [
    'You are VitaCare\'s strict food validation and Indian/global food recognition model.',
    `Optional user hint: "${manualHint || 'None'}".`,
    'STEP 1: First decide whether this image ACTUALLY contains edible food or beverage.',
    'Classify into EXACTLY ONE category: FOOD | PACKAGED_FOOD | BEVERAGE | NON_FOOD | UNCERTAIN.',
    'STRICT NON_FOOD examples: water bottle (empty or plain bottled water without food), mobile phone, laptop, shoes, clothes, furniture, walls, people, faces, cars, utensils alone, random objects.',
    'If blurry, too dark, obstructed, or unsure, return UNCERTAIN — NEVER guess Rice or Dal!',
    'STEP 2: If FOOD / PACKAGED_FOOD / BEVERAGE, list EVERY distinct visible food item separately (e.g., Rice, Dal, Curd separately).',
    'Support Indian homemade dishes and snacks: Boondi, Kara Boondi, Mixture, Murukku, Rice, Dal, Chapati, Roti, Idli, Dosa, Upma, Poha, Pongal, Sambar, Rasam, Curd Rice, Vegetable Curry, Paneer, Boiled Eggs, Sprouts, Fruits, Nuts, Ragi Java, Millets.',
    'If it is PACKAGED_FOOD with a readable Nutrition Facts label, include nutritionLabel values exactly as printed.',
    'Respond ONLY with raw JSON matching this schema (no markdown fences):',
    '{"isFood":true,"category":"FOOD|PACKAGED_FOOD|BEVERAGE|NON_FOOD|UNCERTAIN","confidence":0.0,"detectedObject":"","detectedItems":[{"name":"","alternateNames":[],"quantity":1,"unit":"bowl|cup|piece|grams|serving","portionUncertain":false,"confidence":0.0,"isPackaged":false}],"nutritionLabel":null}',
  ].join('\n');

  try {
    const response = await client.send(
      new ConverseCommand({
        modelId,
        messages: [
          {
            role: 'user',
            content: [
              {
                image: {
                  format: mapMimeToBedrockFormat(mimetype),
                  source: { bytes: new Uint8Array(buffer) },
                },
              },
              { text: visionPrompt },
            ],
          },
        ],
        inferenceConfig: { maxTokens: 700, temperature: 0.1 },
      })
    );

    const latencyMs = Date.now() - startedAt;
    const rawText = (response.output?.message?.content || [])
      .map((b) => b.text || '')
      .join('\n')
      .trim();

    const parsed = extractJsonObject(rawText);
    const validated = validateVisionModelOutput(parsed);

    logEvent('INFO', 'bedrock', `Amazon Bedrock multimodal vision completed (${latencyMs}ms)`, {
      modelId,
      latencyMs,
      category: validated?.category || 'INVALID_JSON',
      itemCount: validated?.detectedItems?.length || 0,
    });

    if (!validated) {
      return { usedBedrock: false, provider: 'local-fallback', result: null, error: 'Invalid Bedrock JSON output' };
    }

    return {
      usedBedrock: true,
      provider: 'aws-bedrock',
      modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      latencyMs,
      result: validated,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    logError('bedrock', 'Amazon Bedrock multimodal vision failed', err, { modelId, latencyMs, filename });
    return { usedBedrock: false, provider: 'local-fallback', result: null, error: err.message };
  }
};

/**
 * Invoke Amazon Bedrock using the unified Converse API (works with Claude, Amazon Nova, Llama, Mistral, etc.).
 * Returns null/fallback indicator gracefully when AWS credentials are not yet configured.
 */
export const invokeBedrockAssistant = async ({
  question = '',
  systemPrompt = DEFAULT_SYSTEM_PROMPT,
  context = null,
  maxTokens = 450,
  temperature = 0.4,
}) => {
  if (!AWS_SERVICE_CONFIG.bedrock.enabled) {
    return {
      usedBedrock: false,
      provider: 'local-fallback',
      modelId: AWS_SERVICE_CONFIG.bedrock.modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      text: null,
      latencyMs: 0,
      usage: null,
    };
  }

  const client = getClient();
  const modelId = AWS_SERVICE_CONFIG.bedrock.modelId;
  const startedAt = Date.now();

  const userContent = context
    ? `USER CONTEXT (strictly factual, from VitaCare database):\n${JSON.stringify(context, null, 2)}\n\nUSER QUESTION:\n${question}`
    : question;

  try {
    const response = await client.send(
      new ConverseCommand({
        modelId,
        system: [{ text: systemPrompt }],
        messages: [
          {
            role: 'user',
            content: [{ text: userContent }],
          },
        ],
        inferenceConfig: {
          maxTokens,
          temperature,
        },
      })
    );

    const latencyMs = Date.now() - startedAt;
    const text = (response.output?.message?.content || [])
      .map((block) => block.text || '')
      .join('\n')
      .trim();

    const usage = response.usage
      ? {
          inputTokens: response.usage.inputTokens || 0,
          outputTokens: response.usage.outputTokens || 0,
          totalTokens: response.usage.totalTokens || 0,
        }
      : null;

    logEvent('INFO', 'bedrock', `Amazon Bedrock response generated (${latencyMs}ms)`, {
      modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      latencyMs,
      usage,
    });

    return {
      usedBedrock: Boolean(text),
      provider: 'aws-bedrock',
      modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      text: text || null,
      latencyMs,
      usage,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    logError('bedrock', `Amazon Bedrock invocation failed, using local fallback`, err, {
      modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      latencyMs,
    });

    return {
      usedBedrock: false,
      provider: 'local-fallback',
      modelId,
      region: AWS_SERVICE_CONFIG.bedrock.region,
      text: null,
      latencyMs,
      usage: null,
      error: err.message,
    };
  }
};

export const getBedrockPublicStatus = () => ({
  configured: AWS_SERVICE_CONFIG.bedrock.enabled,
  mode: AWS_SERVICE_CONFIG.bedrock.enabled ? 'aws-live' : 'local-fallback',
  region: AWS_SERVICE_CONFIG.bedrock.region,
  modelId: AWS_SERVICE_CONFIG.bedrock.modelId,
  multimodalVision: true,
});
