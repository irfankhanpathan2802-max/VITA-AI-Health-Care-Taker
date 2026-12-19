import dotenv from 'dotenv';
dotenv.config();

/**
 * Centralized AWS configuration & dual-mode readiness helper.
 * Supports explicit access keys (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY)
 * as well as IAM roles (ECS, EC2, EKS, Lambda, or AWS_PROFILE).
 * Never exposes secret values in status responses.
 */
export const AWS_REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1';

export const hasExplicitAwsCredentials = () =>
  Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);

export const hasAmbientAwsCredentials = () =>
  Boolean(
    process.env.AWS_PROFILE ||
    process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
    process.env.AWS_WEB_IDENTITY_TOKEN_FILE ||
    process.env.AWS_EXECUTION_ENV
  );

export const isAwsCredentialsConfigured = () =>
  hasExplicitAwsCredentials() || hasAmbientAwsCredentials();

export const getAwsClientConfig = (regionOverride) => {
  const config = {
    region: regionOverride || AWS_REGION,
  };

  if (hasExplicitAwsCredentials()) {
    config.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      ...(process.env.AWS_SESSION_TOKEN ? { sessionToken: process.env.AWS_SESSION_TOKEN } : {}),
    };
  }

  return config;
};

export const AWS_SERVICE_CONFIG = {
  get region() {
    return AWS_REGION;
  },
  s3: {
    get bucket() {
      return process.env.AWS_S3_BUCKET || '';
    },
    get region() {
      return process.env.AWS_S3_REGION || AWS_REGION;
    },
    get publicUrlBase() {
      return (process.env.AWS_S3_PUBLIC_URL_BASE || '').replace(/\/+$/, '');
    },
    get presignExpirySeconds() {
      const val = Number(process.env.AWS_S3_PRESIGN_EXPIRY);
      return Number.isFinite(val) && val > 0 ? val : 3600;
    },
    get enabled() {
      return Boolean(process.env.AWS_S3_BUCKET && isAwsCredentialsConfigured());
    },
  },
  cognito: {
    get region() {
      return process.env.AWS_COGNITO_REGION || AWS_REGION;
    },
    get userPoolId() {
      return process.env.AWS_COGNITO_USER_POOL_ID || '';
    },
    get clientId() {
      return process.env.AWS_COGNITO_CLIENT_ID || '';
    },
    get clientSecret() {
      return process.env.AWS_COGNITO_CLIENT_SECRET || '';
    },
    get enabled() {
      return Boolean(process.env.AWS_COGNITO_USER_POOL_ID && process.env.AWS_COGNITO_CLIENT_ID);
    },
  },
  bedrock: {
    get region() {
      return process.env.AWS_BEDROCK_REGION || process.env.AWS_REGION || 'us-east-1';
    },
    get modelId() {
      return process.env.AWS_BEDROCK_MODEL_ID || 'anthropic.claude-3-5-sonnet-20241022-v2:0';
    },
    get enabled() {
      return Boolean(
        process.env.AWS_BEDROCK_ENABLED !== 'false' &&
        isAwsCredentialsConfigured()
      );
    },
  },
  cloudwatch: {
    get region() {
      return process.env.AWS_CLOUDWATCH_REGION || AWS_REGION;
    },
    get logGroupName() {
      return process.env.AWS_CLOUDWATCH_LOG_GROUP || '/vitacare/backend';
    },
    get logStreamPrefix() {
      return process.env.AWS_CLOUDWATCH_LOG_STREAM_PREFIX || 'api';
    },
    get enabled() {
      return Boolean(
        process.env.AWS_CLOUDWATCH_ENABLED !== 'false' &&
        isAwsCredentialsConfigured()
      );
    },
  },
  lambda: {
    get region() {
      return process.env.AWS_LAMBDA_REGION || AWS_REGION;
    },
    get imageProcessorFunction() {
      return process.env.AWS_LAMBDA_IMAGE_PROCESSOR_FN || '';
    },
    get reportGeneratorFunction() {
      return process.env.AWS_LAMBDA_REPORT_GENERATOR_FN || '';
    },
    get enabled() {
      return Boolean(
        isAwsCredentialsConfigured() &&
        (process.env.AWS_LAMBDA_IMAGE_PROCESSOR_FN || process.env.AWS_LAMBDA_REPORT_GENERATOR_FN)
      );
    },
  },
};

export const getAwsConfigSummary = () => ({
  region: AWS_REGION,
  credentialsConfigured: isAwsCredentialsConfigured(),
  services: {
    s3: {
      name: 'Amazon S3',
      purpose: 'Food image storage',
      configured: AWS_SERVICE_CONFIG.s3.enabled,
      mode: AWS_SERVICE_CONFIG.s3.enabled ? 'aws-live' : 'local-fallback',
      region: AWS_SERVICE_CONFIG.s3.region,
      bucket: AWS_SERVICE_CONFIG.s3.bucket || null,
      presignExpirySeconds: AWS_SERVICE_CONFIG.s3.presignExpirySeconds,
    },
    cognito: {
      name: 'Amazon Cognito',
      purpose: 'User authentication',
      configured: AWS_SERVICE_CONFIG.cognito.enabled,
      mode: AWS_SERVICE_CONFIG.cognito.enabled ? 'aws-live' : 'local-fallback',
      region: AWS_SERVICE_CONFIG.cognito.region,
      userPoolConfigured: Boolean(AWS_SERVICE_CONFIG.cognito.userPoolId),
      appClientConfigured: Boolean(AWS_SERVICE_CONFIG.cognito.clientId),
    },
    bedrock: {
      name: 'Amazon Bedrock',
      purpose: 'AI wellness assistant',
      configured: AWS_SERVICE_CONFIG.bedrock.enabled,
      mode: AWS_SERVICE_CONFIG.bedrock.enabled ? 'aws-live' : 'local-fallback',
      region: AWS_SERVICE_CONFIG.bedrock.region,
      modelId: AWS_SERVICE_CONFIG.bedrock.modelId,
    },
    cloudwatch: {
      name: 'Amazon CloudWatch',
      purpose: 'Monitoring and error tracking',
      configured: AWS_SERVICE_CONFIG.cloudwatch.enabled,
      mode: AWS_SERVICE_CONFIG.cloudwatch.enabled ? 'aws-live' : 'local-fallback',
      region: AWS_SERVICE_CONFIG.cloudwatch.region,
      logGroupName: AWS_SERVICE_CONFIG.cloudwatch.logGroupName,
    },
    lambda: {
      name: 'AWS Lambda',
      purpose: 'Background image processing and report generation',
      configured: AWS_SERVICE_CONFIG.lambda.enabled,
      mode: AWS_SERVICE_CONFIG.lambda.enabled ? 'aws-live' : 'local-fallback',
      region: AWS_SERVICE_CONFIG.lambda.region,
      imageProcessorFunction: AWS_SERVICE_CONFIG.lambda.imageProcessorFunction || null,
      reportGeneratorFunction: AWS_SERVICE_CONFIG.lambda.reportGeneratorFunction || null,
    },
  },
});
