import { runFoodAnalysisPipeline } from '../services/foodVisionService.js';
import { lookupProductByBarcode } from '../services/barcodeService.js';
import { calculateFoodNutrition, calculateMealTotals } from '../services/nutritionService.js';
import { uploadFoodImage } from '../services/s3Service.js';
import { dispatchImageProcessingJob } from '../services/lambdaService.js';
import { logEvent, logError } from '../services/cloudwatchService.js';

/**
 * Controller for Multi-Stage Food Vision & Nutrition Agent
 */
export const analyzeFoodImageController = async (req, res) => {
  try {
    const file = req.file;
    const { manualHint = '', filename = '', barcode = null, apiKey = '', mealType = 'general' } = req.body;
    const passedKey = apiKey || req.headers['x-gemini-key'];

    // Store uploaded food image in Amazon S3 (or resilient local fallback) in parallel with analysis
    const uploadPromise = file?.buffer
      ? uploadFoodImage({
          buffer: file.buffer,
          originalname: file.originalname || filename || 'meal.jpg',
          mimetype: file.mimetype || 'image/jpeg',
          userId: req.user?._id?.toString() || 'anonymous',
          mealType,
        }).catch((err) => {
          logError('s3', 'Non-blocking meal image upload failed during analysis', err);
          return null;
        })
      : Promise.resolve(null);

    const [result, imageUpload] = await Promise.all([
      runFoodAnalysisPipeline({
        buffer: file ? file.buffer : null,
        filename: file ? (file.originalname || file.filename) : filename,
        mimetype: file ? file.mimetype : 'image/jpeg',
        manualHint,
        barcode,
        apiKey: passedKey,
      }),
      uploadPromise,
    ]);

    // Trigger background AWS Lambda image-processing job (async, non-blocking)
    let lambdaJob = null;
    if (imageUpload) {
      lambdaJob = await dispatchImageProcessingJob({
        s3Key: imageUpload.key,
        s3Bucket: imageUpload.bucket,
        userId: req.user?._id?.toString() || 'anonymous',
        mealType,
        sizeBytes: imageUpload.sizeBytes,
        mimetype: imageUpload.contentType,
      }).catch(() => null);
    }

    logEvent('INFO', 'food-vision', 'Food image analyzed', {
      isFood: Boolean(result.foodDetection?.isFood),
      category: result.foodDetection?.category || 'UNCERTAIN',
      engine: result.engine || 'unknown',
      storage: imageUpload?.storage || 'none',
      userId: req.user?._id?.toString() || null,
    });

    if (!result.foodDetection || !result.foodDetection.isFood) {
      return res.status(200).json({
        success: false,
        ...result,
        ...(imageUpload ? { imageUpload } : {}),
        ...(lambdaJob ? { lambdaJob } : {}),
      });
    }

    return res.status(200).json({
      success: true,
      ...result,
      ...(imageUpload ? { imageUpload } : {}),
      ...(lambdaJob ? { lambdaJob } : {}),
    });
  } catch (error) {
    logError('food-vision', 'analyzeFoodImageController error', error);
    console.error('analyzeFoodImageController error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to analyze meal image at this time. Please try manual entry or retake with clear lighting.',
      error: error.message,
    });
  }
};

/**
 * Controller to lookup packaged products by barcode
 */
export const barcodeLookupController = async (req, res) => {
  try {
    const { barcode } = req.params;
    if (!barcode) {
      return res.status(400).json({ success: false, message: 'Barcode is required.' });
    }

    const result = await lookupProductByBarcode(barcode);
    return res.status(200).json({
      success: result.found,
      ...result,
    });
  } catch (error) {
    console.error('barcodeLookupController error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to lookup barcode.',
      error: error.message,
    });
  }
};

/**
 * Controller to recalculate meal nutrition upon portion modification
 */
export const calculateNutritionController = async (req, res) => {
  try {
    const { items = [] } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Items array is required.' });
    }

    const processedItems = items.map((item) => {
      const nutritionResult = calculateFoodNutrition({
        foodName: item.name,
        quantity: item.portion?.value ?? item.quantity ?? 1,
        unit: item.portion?.unit || item.unit || '',
      });

      return {
        name: nutritionResult.name,
        alternateNames: item.alternateNames || [],
        portion: {
          value: nutritionResult.quantity,
          unit: nutritionResult.unit,
          estimated: item.portion?.estimated ?? true,
          estimatedGrams: nutritionResult.estimatedGrams || null,
        },
        standardUnit: nutritionResult.standardUnit || null,
        standardGrams: nutritionResult.standardGrams || null,
        portionUncertain: false,
        nutrition: nutritionResult.nutrition,
        micros: nutritionResult.micros || {},
        nutritionSource: nutritionResult.nutritionSource,
        nutritionSourceLabel: nutritionResult.nutritionSourceLabel,
        isReliable: nutritionResult.isReliable,
        isEstimated: nutritionResult.isEstimated,
        confidence: nutritionResult.isReliable ? (item.confidence || 0.92) : 0.5,
      };
    });

    const mealTotals = calculateMealTotals(processedItems);
    const { micros: totalMicros, ...mealNutrition } = mealTotals;

    return res.status(200).json({
      success: true,
      items: processedItems,
      nutrition: mealNutrition,
      micros: totalMicros,
    });
  } catch (error) {
    console.error('calculateNutritionController error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to calculate nutrition.',
      error: error.message,
    });
  }
};
