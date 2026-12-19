import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AWS_SERVICE_CONFIG, getAwsClientConfig } from '../config/aws.js';
import { logEvent, logError } from './cloudwatchService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const LOCAL_UPLOAD_ROOT = path.resolve(__dirname, '../../uploads');

const recentUploads = [];
const MAX_RECENT_UPLOADS = 50;

let s3Client = null;
const getClient = () => {
  if (!s3Client && AWS_SERVICE_CONFIG.s3.enabled) {
    s3Client = new S3Client(getAwsClientConfig(AWS_SERVICE_CONFIG.s3.region));
  }
  return s3Client;
};

const sanitizeFilename = (name = 'meal.jpg') => {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 80) || 'meal.jpg';
};

const buildObjectKey = ({ userId = 'anonymous', mealType = 'general', originalname = 'meal.jpg' }) => {
  const dateStr = new Date().toISOString().split('T')[0];
  const uniqueId = crypto.randomBytes(6).toString('hex');
  const safeName = sanitizeFilename(originalname);
  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'anonymous';
  const safeMealType = String(mealType).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'general';
  return `food-images/${safeUser}/${dateStr}/${safeMealType}/${Date.now()}-${uniqueId}-${safeName}`;
};

const recordUpload = (record) => {
  recentUploads.unshift(record);
  if (recentUploads.length > MAX_RECENT_UPLOADS) {
    recentUploads.length = MAX_RECENT_UPLOADS;
  }
  return record;
};

/**
 * Generate a presigned GET URL for a stored S3 object.
 */
export const getSignedFoodImageUrl = async (key, expiresIn = AWS_SERVICE_CONFIG.s3.presignExpirySeconds) => {
  if (!key) return null;

  if (AWS_SERVICE_CONFIG.s3.publicUrlBase) {
    return `${AWS_SERVICE_CONFIG.s3.publicUrlBase}/${key}`;
  }

  if (!AWS_SERVICE_CONFIG.s3.enabled) {
    return `/uploads/${key}`;
  }

  const client = getClient();
  const command = new GetObjectCommand({
    Bucket: AWS_SERVICE_CONFIG.s3.bucket,
    Key: key,
  });

  return getSignedUrl(client, command, { expiresIn });
};

/**
 * Upload a food image buffer to Amazon S3 (or local fallback disk directory).
 */
export const uploadFoodImage = async ({
  buffer,
  originalname = 'meal.jpg',
  mimetype = 'image/jpeg',
  userId = 'anonymous',
  mealType = 'general',
}) => {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('A valid image buffer is required for upload.');
  }

  const key = buildObjectKey({ userId, mealType, originalname });
  const sizeBytes = buffer.length;
  const uploadedAt = new Date().toISOString();

  // Primary path: Amazon S3
  if (AWS_SERVICE_CONFIG.s3.enabled) {
    try {
      const client = getClient();
      const bucket = AWS_SERVICE_CONFIG.s3.bucket;

      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: buffer,
          ContentType: mimetype || 'image/jpeg',
          Metadata: {
            userid: String(userId),
            mealtype: String(mealType),
            source: 'vitacare-food-scanner',
          },
        })
      );

      const imageUrl = await getSignedFoodImageUrl(key);
      const record = recordUpload({
        storage: 's3',
        bucket,
        key,
        imageUrl,
        contentType: mimetype || 'image/jpeg',
        sizeBytes,
        userId: String(userId),
        mealType,
        uploadedAt,
      });

      logEvent('INFO', 's3', `Food image uploaded to Amazon S3 (${key})`, {
        bucket,
        key,
        sizeBytes,
        mealType,
        userId: String(userId),
      });

      return record;
    } catch (err) {
      logError('s3', `Amazon S3 upload failed, falling back to local storage`, err, {
        key,
        userId: String(userId),
      });
    }
  }

  // Fallback path: local disk storage under /uploads
  const diskPath = path.join(LOCAL_UPLOAD_ROOT, key);
  fs.mkdirSync(path.dirname(diskPath), { recursive: true });
  fs.writeFileSync(diskPath, buffer);

  const imageUrl = `/uploads/${key}`;
  const record = recordUpload({
    storage: 'local-fallback',
    bucket: null,
    key,
    imageUrl,
    contentType: mimetype || 'image/jpeg',
    sizeBytes,
    userId: String(userId),
    mealType,
    uploadedAt,
  });

  logEvent('INFO', 's3', `Food image saved to local fallback storage (${key})`, {
    storage: 'local-fallback',
    key,
    sizeBytes,
    mealType,
    userId: String(userId),
  });

  return record;
};

/**
 * Create a presigned PUT URL so the frontend can upload directly to Amazon S3.
 */
export const createPresignedUploadUrl = async ({
  filename = 'meal.jpg',
  mimetype = 'image/jpeg',
  userId = 'anonymous',
  mealType = 'general',
}) => {
  const key = buildObjectKey({ userId, mealType, originalname: filename });

  if (!AWS_SERVICE_CONFIG.s3.enabled) {
    return {
      configured: false,
      mode: 'local-fallback',
      key,
      uploadUrl: null,
      message: 'Amazon S3 is not configured yet. Use POST /api/aws/s3/upload for fallback local storage.',
    };
  }

  const client = getClient();
  const bucket = AWS_SERVICE_CONFIG.s3.bucket;
  const expiresIn = Math.min(AWS_SERVICE_CONFIG.s3.presignExpirySeconds, 900);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: mimetype || 'image/jpeg',
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn });
  const viewUrl = await getSignedFoodImageUrl(key);

  logEvent('INFO', 's3', `Generated presigned S3 upload URL (${key})`, { bucket, key, expiresIn });

  return {
    configured: true,
    mode: 'aws-live',
    bucket,
    region: AWS_SERVICE_CONFIG.s3.region,
    key,
    uploadUrl,
    viewUrl,
    expiresIn,
  };
};

/**
 * Delete a food image from Amazon S3 or local fallback storage.
 */
export const deleteFoodImage = async (key) => {
  if (!key) return { deleted: false };

  if (AWS_SERVICE_CONFIG.s3.enabled) {
    try {
      const client = getClient();
      await client.send(
        new DeleteObjectCommand({
          Bucket: AWS_SERVICE_CONFIG.s3.bucket,
          Key: key,
        })
      );
      logEvent('INFO', 's3', `Deleted food image from Amazon S3 (${key})`, { key });
      return { deleted: true, storage: 's3', key };
    } catch (err) {
      logError('s3', `Failed to delete S3 object (${key})`, err, { key });
    }
  }

  const diskPath = path.resolve(LOCAL_UPLOAD_ROOT, key);
  if (diskPath.startsWith(LOCAL_UPLOAD_ROOT) && fs.existsSync(diskPath)) {
    fs.unlinkSync(diskPath);
    logEvent('INFO', 's3', `Deleted local fallback food image (${key})`, { key });
    return { deleted: true, storage: 'local-fallback', key };
  }

  return { deleted: false, key };
};

export const getRecentFoodUploads = (userId = null, limit = 12) => {
  const filtered = userId
    ? recentUploads.filter((u) => u.userId === String(userId))
    : recentUploads;
  return filtered.slice(0, limit);
};
