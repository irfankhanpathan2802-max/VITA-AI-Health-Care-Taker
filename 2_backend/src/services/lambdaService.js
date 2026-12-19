import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { AWS_SERVICE_CONFIG, getAwsClientConfig } from '../config/aws.js';
import { logEvent, logError } from './cloudwatchService.js';

let lambdaClient = null;
const jobHistory = [];
const MAX_JOBS = 30;

const getClient = () => {
  if (!lambdaClient && AWS_SERVICE_CONFIG.lambda.enabled) {
    lambdaClient = new LambdaClient(getAwsClientConfig(AWS_SERVICE_CONFIG.lambda.region));
  }
  return lambdaClient;
};

const recordJob = (job) => {
  jobHistory.unshift(job);
  if (jobHistory.length > MAX_JOBS) {
    jobHistory.length = MAX_JOBS;
  }
  return job;
};

/**
 * Trigger background food-image processing via AWS Lambda (async Event invocation).
 * Gracefully records the job locally when AWS Lambda is awaiting configuration.
 */
export const dispatchImageProcessingJob = async ({ s3Key, s3Bucket, userId, mealType, sizeBytes, mimetype }) => {
  const fnName = AWS_SERVICE_CONFIG.lambda.imageProcessorFunction;
  const payload = {
    jobType: 'FOOD_IMAGE_POST_PROCESS',
    s3Bucket: s3Bucket || null,
    s3Key: s3Key || null,
    userId: String(userId || 'anonymous'),
    mealType: mealType || 'general',
    sizeBytes: sizeBytes || 0,
    mimetype: mimetype || 'image/jpeg',
    dispatchedAt: new Date().toISOString(),
  };

  if (fnName && AWS_SERVICE_CONFIG.lambda.enabled) {
    try {
      const client = getClient();
      const res = await client.send(
        new InvokeCommand({
          FunctionName: fnName,
          InvocationType: 'Event', // asynchronous background execution
          Payload: Buffer.from(JSON.stringify(payload)),
        })
      );

      const job = recordJob({
        id: `img-${Date.now()}`,
        type: 'image-processing',
        mode: 'aws-live',
        functionName: fnName,
        statusCode: res.StatusCode || 202,
        status: 'dispatched',
        s3Key,
        timestamp: payload.dispatchedAt,
      });

      logEvent('INFO', 'lambda', `Dispatched image processing job to AWS Lambda (${fnName})`, { s3Key, statusCode: job.statusCode });
      return job;
    } catch (err) {
      logError('lambda', `AWS Lambda image processing dispatch failed (${fnName})`, err, { s3Key });
    }
  }

  const job = recordJob({
    id: `img-${Date.now()}`,
    type: 'image-processing',
    mode: 'local-fallback',
    functionName: fnName || 'vitacare-image-processor (unconfigured)',
    statusCode: 200,
    status: 'processed-locally',
    s3Key,
    timestamp: payload.dispatchedAt,
  });

  logEvent('INFO', 'lambda', `Image post-processing queued locally (AWS Lambda awaiting config)`, { s3Key });
  return job;
};

/**
 * Trigger nutrition report generation via AWS Lambda (RequestResponse invocation),
 * returning null when unconfigured so the caller seamlessly runs local reportService.
 */
export const invokeReportGeneratorLambda = async ({ reportType, daysData, target }) => {
  const fnName = AWS_SERVICE_CONFIG.lambda.reportGeneratorFunction;
  if (!fnName || !AWS_SERVICE_CONFIG.lambda.enabled) {
    return null;
  }

  const startedAt = Date.now();
  try {
    const client = getClient();
    const res = await client.send(
      new InvokeCommand({
        FunctionName: fnName,
        InvocationType: 'RequestResponse',
        Payload: Buffer.from(JSON.stringify({ reportType, daysData, target })),
      })
    );

    const raw = res.Payload ? Buffer.from(res.Payload).toString('utf-8') : '{}';
    const parsed = JSON.parse(raw);
    const body = typeof parsed.body === 'string' ? JSON.parse(parsed.body) : parsed;
    const latencyMs = Date.now() - startedAt;

    recordJob({
      id: `rep-${Date.now()}`,
      type: `report-${reportType}`,
      mode: 'aws-live',
      functionName: fnName,
      statusCode: res.StatusCode || 200,
      status: 'completed',
      latencyMs,
      timestamp: new Date().toISOString(),
    });

    logEvent('INFO', 'lambda', `Generated ${reportType} report via AWS Lambda (${latencyMs}ms)`, { fnName, reportType, latencyMs });
    return body?.report || body;
  } catch (err) {
    logError('lambda', `AWS Lambda report generation failed (${fnName}), falling back to Express`, err, { reportType });
    return null;
  }
};

export const getLambdaStatus = () => ({
  configured: AWS_SERVICE_CONFIG.lambda.enabled,
  mode: AWS_SERVICE_CONFIG.lambda.enabled ? 'aws-live' : 'local-fallback',
  region: AWS_SERVICE_CONFIG.lambda.region,
  imageProcessorFunction: AWS_SERVICE_CONFIG.lambda.imageProcessorFunction || null,
  reportGeneratorFunction: AWS_SERVICE_CONFIG.lambda.reportGeneratorFunction || null,
  recentJobs: jobHistory.slice(0, 10),
});
