/**
 * AWS Lambda Handler: VitaCare Background Food Image Processor
 * Deploy on Node.js 20.x runtime. Can be triggered directly by S3 ObjectCreated
 * events or asynchronously invoked by the backend via lambdaService.js.
 *
 * Suggested IAM permissions:
 * - s3:GetObject, s3:HeadObject on your food images bucket
 * - logs:CreateLogGroup, logs:CreateLogStream, logs:PutLogEvents
 */
export const handler = async (event) => {
  const startedAt = Date.now();

  // Support both S3 event notifications and direct backend invocations
  const records = Array.isArray(event?.Records)
    ? event.Records.map((r) => ({
        s3Bucket: r.s3?.bucket?.name,
        s3Key: decodeURIComponent((r.s3?.object?.key || '').replace(/\+/g, ' ')),
        sizeBytes: r.s3?.object?.size || 0,
      }))
    : [
        {
          s3Bucket: event?.s3Bucket,
          s3Key: event?.s3Key,
          sizeBytes: event?.sizeBytes || 0,
          userId: event?.userId,
          mealType: event?.mealType,
        },
      ];

  const processed = records.map((item) => {
    const ext = (item.s3Key || '').split('.').pop()?.toLowerCase() || 'unknown';
    const isSupportedFormat = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
    return {
      ...item,
      format: ext,
      isSupportedFormat,
      status: isSupportedFormat ? 'validated' : 'unsupported_format',
      processedAt: new Date().toISOString(),
    };
  });

  console.log(JSON.stringify({ service: 'vitacare-lambda-image-processor', count: processed.length, durationMs: Date.now() - startedAt }));

  return {
    statusCode: 200,
    body: JSON.stringify({
      success: true,
      processed,
      durationMs: Date.now() - startedAt,
    }),
  };
};
