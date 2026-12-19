import {
  CloudWatchLogsClient,
  CreateLogGroupCommand,
  CreateLogStreamCommand,
  PutLogEventsCommand,
  GetLogEventsCommand,
  DescribeLogStreamsCommand,
} from '@aws-sdk/client-cloudwatch-logs';
import { AWS_SERVICE_CONFIG, getAwsClientConfig } from '../config/aws.js';

const MAX_BUFFER_LOGS = 200;
const logBuffer = [];
const pendingAwsEvents = [];

let cwClient = null;
let streamInitialized = false;
let currentLogStreamName = null;
let sequenceToken = undefined;
let flushTimer = null;
let lastAwsSyncAt = null;
let lastAwsError = null;
let awsEventsShipped = 0;

// Runtime telemetry counters
const metrics = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  errorRequests: 0,
  totalLatencyMs: 0,
  s3Uploads: 0,
  cognitoAuthEvents: 0,
  bedrockInvocations: 0,
  statusCounts: {},
  topRoutes: {},
};

const getClient = () => {
  if (!cwClient && AWS_SERVICE_CONFIG.cloudwatch.enabled) {
    cwClient = new CloudWatchLogsClient(getAwsClientConfig(AWS_SERVICE_CONFIG.cloudwatch.region));
  }
  return cwClient;
};

const getLogStreamName = () => {
  if (!currentLogStreamName) {
    const dateStr = new Date().toISOString().split('T')[0];
    currentLogStreamName = `${AWS_SERVICE_CONFIG.cloudwatch.logStreamPrefix}-${dateStr}`;
  }
  return currentLogStreamName;
};

const ensureLogStream = async () => {
  const client = getClient();
  if (!client || streamInitialized) return Boolean(client);

  const logGroupName = AWS_SERVICE_CONFIG.cloudwatch.logGroupName;
  const logStreamName = getLogStreamName();

  try {
    await client.send(new CreateLogGroupCommand({ logGroupName }));
  } catch (err) {
    if (err.name !== 'ResourceAlreadyExistsException') {
      throw err;
    }
  }

  try {
    await client.send(new CreateLogStreamCommand({ logGroupName, logStreamName }));
  } catch (err) {
    if (err.name !== 'ResourceAlreadyExistsException') {
      throw err;
    }
  }

  // Fetch existing sequence token if stream already existed
  const described = await client.send(
    new DescribeLogStreamsCommand({
      logGroupName,
      logStreamNamePrefix: logStreamName,
    })
  );
  const matching = described.logStreams?.find((s) => s.logStreamName === logStreamName);
  sequenceToken = matching?.uploadSequenceToken;
  streamInitialized = true;
  return true;
};

const flushToCloudWatch = async () => {
  if (pendingAwsEvents.length === 0 || !AWS_SERVICE_CONFIG.cloudwatch.enabled) return;

  const client = getClient();
  if (!client) return;

  const batch = pendingAwsEvents.splice(0, 50);
  // CloudWatch requires events sorted chronologically by timestamp
  batch.sort((a, b) => a.timestamp - b.timestamp);

  try {
    await ensureLogStream();
    const res = await client.send(
      new PutLogEventsCommand({
        logGroupName: AWS_SERVICE_CONFIG.cloudwatch.logGroupName,
        logStreamName: getLogStreamName(),
        logEvents: batch,
        ...(sequenceToken ? { sequenceToken } : {}),
      })
    );
    sequenceToken = res.nextSequenceToken;
    awsEventsShipped += batch.length;
    lastAwsSyncAt = new Date().toISOString();
    lastAwsError = null;
  } catch (err) {
    if (err.name === 'InvalidSequenceTokenException' && err.expectedSequenceToken) {
      sequenceToken = err.expectedSequenceToken;
      pendingAwsEvents.unshift(...batch);
      return;
    }
    lastAwsError = err.message;
    // Keep buffer bounded on persistent failure
    if (pendingAwsEvents.length > 200) {
      pendingAwsEvents.length = 200;
    }
  }
};

const scheduleFlush = () => {
  if (flushTimer || !AWS_SERVICE_CONFIG.cloudwatch.enabled) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    await flushToCloudWatch();
  }, 2000);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
};

/**
 * Emit a structured log event into the in-memory telemetry buffer
 * and asynchronously ship it to Amazon CloudWatch Logs when configured.
 */
export const logEvent = (level = 'INFO', service = 'backend', message = '', metadata = {}) => {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    level: level.toUpperCase(),
    service,
    message,
    metadata,
    destination: AWS_SERVICE_CONFIG.cloudwatch.enabled ? 'cloudwatch' : 'local-buffer',
  };

  logBuffer.unshift(entry);
  if (logBuffer.length > MAX_BUFFER_LOGS) {
    logBuffer.length = MAX_BUFFER_LOGS;
  }

  // Track AWS feature metrics
  if (service === 's3' && level === 'INFO' && message.toLowerCase().includes('uploaded')) {
    metrics.s3Uploads += 1;
  } else if (service === 'cognito') {
    metrics.cognitoAuthEvents += 1;
  } else if (service === 'bedrock' && level === 'INFO') {
    metrics.bedrockInvocations += 1;
  }

  if (AWS_SERVICE_CONFIG.cloudwatch.enabled) {
    pendingAwsEvents.push({
      timestamp: Date.now(),
      message: JSON.stringify(entry),
    });
    scheduleFlush();
  }

  return entry;
};

export const logError = (service, message, error, metadata = {}) => {
  return logEvent('ERROR', service, message, {
    ...metadata,
    errorName: error?.name || 'Error',
    errorMessage: error?.message || String(error),
    stack: process.env.NODE_ENV === 'production' ? undefined : error?.stack?.split('\n').slice(0, 4).join('\n'),
  });
};

/**
 * Express middleware to monitor every HTTP request and record latency/status metrics.
 */
export const cloudwatchRequestMiddleware = (req, res, next) => {
  const start = Date.now();
  const routeKey = `${req.method} ${req.path}`;

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    metrics.totalRequests += 1;
    metrics.totalLatencyMs += durationMs;

    const statusGroup = `${Math.floor(res.statusCode / 100)}xx`;
    metrics.statusCounts[statusGroup] = (metrics.statusCounts[statusGroup] || 0) + 1;
    metrics.topRoutes[routeKey] = (metrics.topRoutes[routeKey] || 0) + 1;

    if (res.statusCode >= 400) {
      metrics.errorRequests += 1;
    }

    // Avoid spamming log buffer with polling monitoring endpoint itself
    if (req.path === '/api/aws/monitoring') return;

    const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
    logEvent(level, 'http', `${req.method} ${req.originalUrl} ${res.statusCode} (${durationMs}ms)`, {
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      userId: req.user?._id?.toString() || null,
    });
  });

  next();
};

/**
 * Express error tracking middleware — logs unhandled route errors to CloudWatch.
 */
export const cloudwatchErrorMiddleware = (err, req, res, next) => {
  logError('express', `Unhandled error on ${req.method} ${req.originalUrl}`, err, {
    method: req.method,
    path: req.originalUrl,
    userId: req.user?._id?.toString() || null,
  });

  if (res.headersSent) {
    return next(err);
  }

  return res.status(err.status || 500).json({
    success: false,
    message: err.message || 'An unexpected server error occurred. The incident has been logged to monitoring.',
  });
};

/**
 * Retrieve monitoring metrics and recent events (live CloudWatch Logs or local buffer).
 */
export const getMonitoringSnapshot = async ({ limit = 40, level = null, source = 'auto' } = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  let events = [...logBuffer];
  let actualSource = 'local-buffer';

  if ((source === 'cloudwatch' || source === 'auto') && AWS_SERVICE_CONFIG.cloudwatch.enabled) {
    try {
      await flushToCloudWatch();
      const client = getClient();
      if (client && streamInitialized) {
        const cwRes = await client.send(
          new GetLogEventsCommand({
            logGroupName: AWS_SERVICE_CONFIG.cloudwatch.logGroupName,
            logStreamName: getLogStreamName(),
            limit: safeLimit,
            startFromHead: false,
          })
        );
        const parsed = (cwRes.events || [])
          .map((e) => {
            try {
              return JSON.parse(e.message);
            } catch {
              return {
                id: `${e.timestamp}`,
                timestamp: new Date(e.timestamp).toISOString(),
                level: 'INFO',
                service: 'cloudwatch',
                message: e.message,
                destination: 'cloudwatch',
              };
            }
          })
          .reverse();
        if (parsed.length > 0) {
          events = parsed;
          actualSource = 'aws-cloudwatch';
        }
      }
    } catch (err) {
      lastAwsError = err.message;
    }
  }

  if (level) {
    const targetLevel = level.toUpperCase();
    events = events.filter((e) => e.level === targetLevel);
  }

  const avgLatencyMs = metrics.totalRequests > 0
    ? Math.round((metrics.totalLatencyMs / metrics.totalRequests) * 10) / 10
    : 0;
  const errorRate = metrics.totalRequests > 0
    ? Math.round((metrics.errorRequests / metrics.totalRequests) * 1000) / 10
    : 0;

  return {
    configured: AWS_SERVICE_CONFIG.cloudwatch.enabled,
    mode: AWS_SERVICE_CONFIG.cloudwatch.enabled ? 'aws-live' : 'local-fallback',
    source: actualSource,
    region: AWS_SERVICE_CONFIG.cloudwatch.region,
    logGroupName: AWS_SERVICE_CONFIG.cloudwatch.logGroupName,
    logStreamName: getLogStreamName(),
    awsEventsShipped,
    pendingAwsEvents: pendingAwsEvents.length,
    lastAwsSyncAt,
    lastAwsError,
    metrics: {
      startedAt: metrics.startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      totalRequests: metrics.totalRequests,
      errorRequests: metrics.errorRequests,
      errorRatePercent: errorRate,
      avgLatencyMs,
      s3Uploads: metrics.s3Uploads,
      cognitoAuthEvents: metrics.cognitoAuthEvents,
      bedrockInvocations: metrics.bedrockInvocations,
      statusCounts: metrics.statusCounts,
      topRoutes: Object.entries(metrics.topRoutes)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([route, count]) => ({ route, count })),
      memoryUsageMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    },
    events: events.slice(0, safeLimit),
  };
};
