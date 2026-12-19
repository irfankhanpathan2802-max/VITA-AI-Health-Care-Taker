import { getAwsConfigSummary } from '../config/aws.js';
import {
  uploadFoodImage,
  createPresignedUploadUrl,
  getSignedFoodImageUrl,
  getRecentFoodUploads,
} from '../services/s3Service.js';
import { getCognitoPublicStatus } from '../services/cognitoService.js';
import { invokeBedrockAssistant, getBedrockPublicStatus } from '../services/bedrockService.js';
import { getMonitoringSnapshot, logEvent } from '../services/cloudwatchService.js';
import { getLambdaStatus, dispatchImageProcessingJob } from '../services/lambdaService.js';

/**
 * GET /api/aws/status
 * Public, secret-free summary of all 4 AWS services.
 */
export const getAwsStatus = (req, res) => {
  const summary = getAwsConfigSummary();
  return res.json({
    success: true,
    timestamp: new Date().toISOString(),
    ...summary,
  });
};

/**
 * POST /api/aws/s3/upload
 * Upload a meal photo to Amazon S3 (or local fallback disk directory).
 */
export const uploadFoodImageToS3 = async (req, res) => {
  try {
    const file = req.file;
    if (!file || !file.buffer) {
      return res.status(400).json({
        success: false,
        message: 'Please attach an image file under field name "image".',
      });
    }

    const mealType = req.body?.mealType || 'general';
    const userId = req.user?._id?.toString() || 'anonymous';

    const uploaded = await uploadFoodImage({
      buffer: file.buffer,
      originalname: file.originalname || 'meal.jpg',
      mimetype: file.mimetype || 'image/jpeg',
      userId,
      mealType,
    });

    return res.status(201).json({
      success: true,
      message:
        uploaded.storage === 's3'
          ? 'Food image uploaded to Amazon S3 successfully.'
          : 'Food image saved to local fallback storage (configure AWS_S3_BUCKET & credentials for live S3).',
      upload: uploaded,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload food image.',
    });
  }
};

/**
 * POST /api/aws/s3/presign
 * Generate a presigned S3 PUT URL for direct client upload.
 */
export const createS3PresignedUrl = async (req, res) => {
  try {
    const { filename = 'meal.jpg', mimetype = 'image/jpeg', mealType = 'general' } = req.body || {};
    const userId = req.user?._id?.toString() || 'anonymous';

    const result = await createPresignedUploadUrl({
      filename,
      mimetype,
      userId,
      mealType,
    });

    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to create presigned upload URL.',
    });
  }
};

/**
 * GET /api/aws/s3/signed-url?key=...
 */
export const getS3SignedViewUrl = async (req, res) => {
  try {
    const { key } = req.query;
    if (!key) {
      return res.status(400).json({ success: false, message: 'Object key is required.' });
    }
    const url = await getSignedFoodImageUrl(String(key));
    return res.json({ success: true, key, url });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to generate signed URL.',
    });
  }
};

/**
 * GET /api/aws/s3/recent
 */
export const listRecentS3Uploads = (req, res) => {
  const userId = req.user?.role === 'admin' ? null : req.user?._id?.toString();
  const uploads = getRecentFoodUploads(userId, 20);
  return res.json({
    success: true,
    uploads,
  });
};

/**
 * GET /api/aws/cognito/status
 */
export const getCognitoStatus = (req, res) => {
  return res.json({
    success: true,
    cognito: getCognitoPublicStatus(),
    currentUserAuth: {
      email: req.user?.email || null,
      authProvider: req.user?.authProvider || 'local-jwt',
      cognitoLinked: Boolean(req.user?.cognitoSub),
    },
  });
};

/**
 * POST /api/aws/bedrock/test
 */
export const testBedrockAssistant = async (req, res) => {
  try {
    const prompt = (req.body?.prompt || 'Give one concise high-protein breakfast tip for a desk worker.').trim();
    const bedrockRes = await invokeBedrockAssistant({
      question: prompt,
      maxTokens: 220,
      temperature: 0.4,
    });

    if (bedrockRes.usedBedrock) {
      return res.json({
        success: true,
        provider: bedrockRes.provider,
        modelId: bedrockRes.modelId,
        region: bedrockRes.region,
        latencyMs: bedrockRes.latencyMs,
        usage: bedrockRes.usage,
        answer: bedrockRes.text,
      });
    }

    return res.json({
      success: true,
      provider: 'local-fallback',
      modelId: bedrockRes.modelId,
      region: bedrockRes.region,
      latencyMs: bedrockRes.latencyMs,
      usage: null,
      note: 'Amazon Bedrock is ready in fallback mode. Add AWS credentials and enable model access in Bedrock console for live inference.',
      answer:
        'High-protein desk-worker breakfast idea: Pair 2 boiled eggs (or 100g sprouted moong/paneer) with a bowl of Ragi Java or rolled oats for ~18–22g protein and steady morning energy without a sugar crash.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Bedrock test invocation failed.',
    });
  }
};

/**
 * GET /api/aws/monitoring
 */
export const getCloudWatchMonitoring = async (req, res) => {
  try {
    const { limit = 40, level = null, source = 'auto' } = req.query;
    const snapshot = await getMonitoringSnapshot({ limit, level, source });
    return res.json({
      success: true,
      monitoring: snapshot,
      bedrock: getBedrockPublicStatus(),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load monitoring snapshot.',
    });
  }
};

/**
 * POST /api/aws/cloudwatch/test-event
 */
export const emitCloudWatchTestEvent = (req, res) => {
  const level = ['INFO', 'WARN', 'ERROR'].includes(String(req.body?.level || '').toUpperCase())
    ? String(req.body.level).toUpperCase()
    : 'INFO';
  const message = String(req.body?.message || 'Manual health telemetry event triggered from VitaCare Cloud Console.').slice(0, 200);

  const event = logEvent(level, 'cloudwatch-check', message, {
    triggeredBy: req.user?.email || 'authenticated-user',
  });

  return res.status(201).json({
    success: true,
    message: 'Monitoring event recorded.',
    event,
  });
};

/**
 * GET /api/aws/lambda/status
 */
export const getLambdaServiceStatus = (req, res) => {
  return res.json({
    success: true,
    lambda: getLambdaStatus(),
  });
};

/**
 * POST /api/aws/lambda/test-job
 */
export const triggerLambdaTestJob = async (req, res) => {
  try {
    const job = await dispatchImageProcessingJob({
      s3Key: req.body?.s3Key || 'food-images/test/sample-meal.jpg',
      s3Bucket: req.body?.s3Bucket || null,
      userId: req.user?._id?.toString() || 'test-user',
      mealType: req.body?.mealType || 'lunch',
      sizeBytes: 24500,
      mimetype: 'image/jpeg',
    });
    return res.status(201).json({
      success: true,
      message:
        job.mode === 'aws-live'
          ? 'Background job dispatched to AWS Lambda.'
          : 'Background job validated locally (configure AWS_LAMBDA_IMAGE_PROCESSOR_FN for live Lambda).',
      job,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to dispatch Lambda job.',
    });
  }
};
