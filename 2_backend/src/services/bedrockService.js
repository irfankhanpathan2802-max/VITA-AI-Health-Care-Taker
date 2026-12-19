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

const DEFAULT_SYSTEM_PROMPT = [
  'You are the VitaCare AI Wellness Assistant powered by Amazon Bedrock.',
  'You provide preventive healthcare, nutrition, and lifestyle guidance grounded STRICTLY in the user-provided context.',
  'Critical rules:',
  '1. Never invent, guess, or fabricate calories, protein, or meals the user has not logged.',
  '2. Keep answers concise, structured, practical, and encouraging (under 220 words unless asked for detail).',
  '3. Never diagnose, prescribe, or replace a licensed physician or registered dietitian.',
  '4. When helpful, reference whole foods commonly found in Indian & global diets (eggs, dal, paneer, ragi, oats, sprouts, fruits).',
].join('\n');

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
});
