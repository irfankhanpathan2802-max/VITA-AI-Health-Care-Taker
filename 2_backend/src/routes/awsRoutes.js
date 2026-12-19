import { Router } from 'express';
import multer from 'multer';
import {
  getAwsStatus,
  uploadFoodImageToS3,
  createS3PresignedUrl,
  getS3SignedViewUrl,
  listRecentS3Uploads,
  getCognitoStatus,
  testBedrockAssistant,
  getCloudWatchMonitoring,
  emitCloudWatchTestEvent,
  getLambdaServiceStatus,
  triggerLambdaTestJob,
} from '../controllers/awsController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Public secret-free AWS integration status overview
router.get('/status', getAwsStatus);

// Protected AWS service endpoints
router.use(authMiddleware);

// 1. Amazon S3 – Food image storage
router.post('/s3/upload', upload.single('image'), uploadFoodImageToS3);
router.post('/s3/presign', createS3PresignedUrl);
router.get('/s3/signed-url', getS3SignedViewUrl);
router.get('/s3/recent', listRecentS3Uploads);

// 2. Amazon Cognito – User authentication status
router.get('/cognito/status', getCognitoStatus);

// 3. Amazon Bedrock – AI wellness assistant check
router.post('/bedrock/test', testBedrockAssistant);

// 4. Amazon CloudWatch – Monitoring and error tracking
router.get('/monitoring', getCloudWatchMonitoring);
router.post('/cloudwatch/test-event', emitCloudWatchTestEvent);

// 5. AWS Lambda – Background image processing & report generation
router.get('/lambda/status', getLambdaServiceStatus);
router.post('/lambda/test-job', triggerLambdaTestJob);

export default router;
