// VitaCare Multi-Stage Food Vision & Nutrition Pipeline Orchestrator
// Workflow: Image Quality -> Strict 5-Class Food Validation -> Barcode / Amazon Bedrock Multimodal / Gemini Vision
//           -> Strict Indian Food Multi-Item Matcher (NO forced Rice+Dal guessing!)
//           -> Portion Estimation -> NIN/USDA Nutrition DB Lookup -> User Confirmation
import { GoogleGenAI } from '@google/genai';
import {
  validateImageQuality,
  classifyFoodOrNonFood,
  validateFinalResponse,
  NON_FOOD_REJECTION_MESSAGE,
  UNCLEAR_IMAGE_MESSAGE,
} from './foodValidationService.js';
import { calculateFoodNutrition, calculateMealTotals } from './nutritionService.js';
import { lookupProductByBarcode } from './barcodeService.js';
import { analyzeFoodImageWithBedrock, validateVisionModelOutput } from './bedrockService.js';

// Multi-item Indian & homemade food matcher (ONLY matches explicit food evidence; NEVER guesses Rice+Dal!)
const LOCAL_DISH_MATCHERS = [
  { pattern: /\bboondi\s*raita\b|\bdahi\s*boondi\b/i, name: 'Boondi Raita', alt: ['Dahi Boondi'], qty: 1, unit: 'bowl (150g)', conf: 0.95 },
  { pattern: /\bsweet\s*boondi\b|\bmeethi\s*boondi\b/i, name: 'Sweet Boondi', alt: ['Meethi Boondi'], qty: 1, unit: 'serving (50g)', conf: 0.95, pkg: true },
  { pattern: /\bboondi\s*laddu\b|\bboondi\s*ladoo\b|\bmotichoor\s*laddu\b/i, name: 'Boondi Laddu', alt: ['Motichoor Laddu'], qty: 2, unit: 'piece (40g)', conf: 0.95, pkg: true },
  { pattern: /\bkara\s*boondi\b|\bkhara\s*boondi\b|\bboondi\b|\bbonde\b/i, name: 'Boondi', alt: ['Kara Boondi', 'Crispy Boondi', 'Bonde'], qty: 1, unit: 'bowl (50g)', conf: 0.94, pkg: true },
  { pattern: /\bmixture\b|\bnamkeen\b|\bkhatta\s*meetha\b|\bchanachur\b/i, name: 'Mixture', alt: ['South Indian Mixture', 'Namkeen Mixture'], qty: 1, unit: 'serving (50g)', conf: 0.93, pkg: true },
  { pattern: /\bmurukku\b|\bchakli\b|\bchakkuli\b/i, name: 'Murukku', alt: ['Chakli'], qty: 2, unit: 'piece (30g)', conf: 0.93 },
  { pattern: /\bsev\b|\bbhujia\b/i, name: 'Sev', alt: ['Bhujia'], qty: 1, unit: 'serving (40g)', conf: 0.92, pkg: true },
  { pattern: /\bchivda\b|\bchiwda\b|\bchudwa\b/i, name: 'Chivda', alt: ['Poha Mixture'], qty: 1, unit: 'serving (40g)', conf: 0.92 },
  { pattern: /\bkhakhra\b/i, name: 'Khakhra', alt: ['Methi Khakhra'], qty: 2, unit: 'piece (25g)', conf: 0.92 },
  { pattern: /\bmakhana\b|\bfox\s*nuts?\b/i, name: 'Roasted Makhana', alt: ['Phool Makhana'], qty: 1, unit: 'bowl (30g)', conf: 0.94 },
  { pattern: /\bsamosa\b/i, name: 'Samosa', alt: ['Aloo Samosa'], qty: 1, unit: 'piece (80g)', conf: 0.94 },
  { pattern: /\bpakoda\b|\bpakora\b|\bbhajiya\b|\bbajji\b|\bpunugulu\b/i, name: 'Pakoda', alt: ['Bhajiya', 'Bajji'], qty: 1, unit: 'serving (100g)', conf: 0.91 },
  { pattern: /\bcurd\s*rice\b|\bdahi\s*chawal\b|\bthayir\s*sadam\b/i, name: 'Curd Rice', alt: ['Dahi Chawal'], qty: 1, unit: 'bowl (200g)', conf: 0.95 },
  { pattern: /\blemon\s*rice\b|\bchitranna\b/i, name: 'Lemon Rice', alt: ['Chitranna'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\bpulihora\b|\btamarind\s*rice\b/i, name: 'Pulihora', alt: ['Tamarind Rice'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\bbiryani\b/i, name: 'Biryani', alt: ['Hyderabadi Biryani'], qty: 1, unit: 'plate (250g)', conf: 0.92 },
  { pattern: /\bkhichdi\b/i, name: 'Khichdi', alt: ['Moong Dal Khichdi'], qty: 1, unit: 'bowl (200g)', conf: 0.93 },
  { pattern: /\bpongal\b/i, name: 'Pongal', alt: ['Ven Pongal'], qty: 1, unit: 'bowl (200g)', conf: 0.94 },
  { pattern: /\bragi\s*java\b|\bragi\s*malt\b|\bragi\s*ambali\b/i, name: 'Ragi Java', alt: ['Ragi Malt'], qty: 1, unit: 'cup (250ml)', conf: 0.95 },
  { pattern: /\bragi\s*dosa\b/i, name: 'Ragi Dosa', alt: ['Finger Millet Dosa'], qty: 1, unit: 'piece (90g)', conf: 0.94 },
  { pattern: /\bmasala\s*dosa\b/i, name: 'Masala Dosa', alt: ['Masala Dosa'], qty: 1, unit: 'piece (180g)', conf: 0.95 },
  { pattern: /\bdosa\b|\bdosha\b/i, name: 'Dosa', alt: ['Plain Dosa'], qty: 1, unit: 'piece (100g)', conf: 0.95 },
  { pattern: /\bidli\b|\bidly\b/i, name: 'Idli', alt: ['Steamed Idli'], qty: 2, unit: 'piece (50g)', conf: 0.96 },
  { pattern: /\bvada\b|\bmedu\s*vada\b|\bgarelu\b/i, name: 'Medu Vada', alt: ['Urad Dal Vada'], qty: 2, unit: 'piece (60g)', conf: 0.93 },
  { pattern: /\bupma\b|\buppittu\b/i, name: 'Upma', alt: ['Rava Upma'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\bpoha\b|\bpohe\b|\batukulu\b|\baval\b/i, name: 'Poha', alt: ['Flattened Rice'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\bmillets?\b|\bfoxtail\b|\blittle\s*millet\b|\bbarnyard\b|\bkodo\b|\bjowar\b|\bbajra\b/i, name: 'Millets', alt: ['Cooked Millets'], qty: 1, unit: 'bowl (150g)', conf: 0.92 },
  { pattern: /\boats\b|\boatmeal\b/i, name: 'Oats', alt: ['Rolled Oats'], qty: 1, unit: 'bowl (180g)', conf: 0.95 },
  { pattern: /\bsambar\b|\bsambhar\b/i, name: 'Sambar', alt: ['South Indian Sambar'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\brasam\b|\bsaaru\b/i, name: 'Rasam', alt: ['Tomato Rasam'], qty: 1, unit: 'cup (150ml)', conf: 0.94 },
  { pattern: /\brajma\b/i, name: 'Rajma', alt: ['Kidney Beans Curry'], qty: 1, unit: 'bowl (150g)', conf: 0.93 },
  { pattern: /\bchole\b|\bchana\s*masala\b/i, name: 'Chole', alt: ['Chickpea Curry'], qty: 1, unit: 'bowl (150g)', conf: 0.93 },
  { pattern: /\bdal\b|\bdaal\b|\bpappu\b|\blentils?\b/i, name: 'Dal', alt: ['Yellow Dal', 'Toor Dal'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
  { pattern: /\bvegetable\s*curry\b|\bmix\s*veg\b|\bsabji\b|\bsabzi\b|\bsubzi\b|\baloo\s*gobi\b|\bbhindi\b/i, name: 'Vegetable Curry', alt: ['Mix Veg', 'Sabzi'], qty: 1, unit: 'bowl (150g)', conf: 0.91 },
  { pattern: /\bchicken\s*curry\b/i, name: 'Chicken Curry', alt: ['Indian Chicken Curry'], qty: 1, unit: 'bowl (150g)', conf: 0.93 },
  { pattern: /\bpaneer\b|\bcottage\s*cheese\b/i, name: 'Paneer', alt: ['Cottage Cheese'], qty: 1, unit: 'serving (100g)', conf: 0.94 },
  { pattern: /\bchapati\b|\bchapatti\b|\broti\b|\bphulka\b/i, name: 'Roti', alt: ['Chapati', 'Phulka'], qty: 2, unit: 'piece (35g)', conf: 0.95 },
  { pattern: /\bparatha\b|\bparotta\b/i, name: 'Paratha', alt: ['Plain Paratha'], qty: 1, unit: 'piece (100g)', conf: 0.93 },
  { pattern: /\bpuri\b|\bpoori\b/i, name: 'Puri', alt: ['Poori'], qty: 2, unit: 'piece (30g)', conf: 0.93 },
  { pattern: /\bboiled\s*eggs?\b|\beggs?\b|\banda\b/i, name: 'Egg', alt: ['Boiled Egg'], qty: 2, unit: 'piece (50g)', conf: 0.96 },
  { pattern: /\bsprouts?\b/i, name: 'Sprouts', alt: ['Moong Sprouts'], qty: 1, unit: 'bowl (100g)', conf: 0.95 },
  { pattern: /\bapple\b/i, name: 'Apple', alt: ['Fresh Apple'], qty: 1, unit: 'piece (150g)', conf: 0.97 },
  { pattern: /\bbanana\b|\bkela\b/i, name: 'Banana', alt: ['Ripe Banana'], qty: 1, unit: 'piece (118g)', conf: 0.97 },
  { pattern: /\bfruits?\b/i, name: 'Fruits', alt: ['Mixed Fruits'], qty: 1, unit: 'bowl (150g)', conf: 0.9 },
  { pattern: /\bnuts?\b|\balmonds?\b|\bbadam\b|\bwalnuts?\b|\bpeanuts?\b|\bgroundnuts?\b|\bcashews?\b/i, name: 'Nuts', alt: ['Mixed Nuts'], qty: 1, unit: 'serving (30g)', conf: 0.93 },
  { pattern: /\bcurd\b|\bdahi\b|\bthayir\b|\byogurt\b/i, name: 'Curd', alt: ['Plain Dahi'], qty: 1, unit: 'cup (150g)', conf: 0.93 },
  { pattern: /\bchutney\b/i, name: 'Coconut Chutney', alt: ['Chutney'], qty: 1, unit: 'serving (30g)', conf: 0.9 },
  { pattern: /\bbuttermilk\b|\bchaas\b|\bmajjiga\b/i, name: 'Buttermilk', alt: ['Chaas'], qty: 1, unit: 'cup (250ml)', conf: 0.94 },
  { pattern: /\bchai\b|\btea\b/i, name: 'Tea', alt: ['Masala Chai'], qty: 1, unit: 'cup (150ml)', conf: 0.92 },
  { pattern: /\bcoffee\b/i, name: 'Coffee', alt: ['Filter Coffee'], qty: 1, unit: 'cup (150ml)', conf: 0.92 },
  { pattern: /\brice\b|\bchawal\b|\bannam\b/i, name: 'Rice', alt: ['Steamed Rice', 'Chawal'], qty: 1, unit: 'bowl (150g)', conf: 0.94 },
];

const matchMultipleDishesFromText = (text = '') => {
  const lower = text.toLowerCase();
  const isPortionUncertain = /\b(uncertain|unsure|half|some|unknown\s*portion|roughly|approx)\b/i.test(lower);
  const found = [];
  const consumed = new Set();

  // Remove already-matched compound phrases so "Curd Rice" doesn't also emit "Rice" + "Curd"
  let remaining = lower;
  for (const m of LOCAL_DISH_MATCHERS) {
    if (m.pattern.test(remaining) && !consumed.has(m.name)) {
      // Avoid double-matching generic "rice" if curd/lemon/pulihora rice already matched
      if (m.name === 'Rice' && (consumed.has('Curd Rice') || consumed.has('Lemon Rice') || consumed.has('Pulihora') || consumed.has('Biryani') || consumed.has('Khichdi'))) {
        continue;
      }
      if (m.name === 'Curd' && (consumed.has('Curd Rice') || consumed.has('Boondi Raita'))) {
        continue;
      }
      if (m.name === 'Boondi' && (consumed.has('Boondi Raita') || consumed.has('Sweet Boondi') || consumed.has('Boondi Laddu'))) {
        continue;
      }
      if (m.name === 'Dosa' && (consumed.has('Ragi Dosa') || consumed.has('Masala Dosa'))) {
        continue;
      }

      consumed.add(m.name);
      remaining = remaining.replace(new RegExp(m.pattern.source, 'gi'), ' ');
      found.push({
        name: m.name,
        alternateNames: m.alt,
        quantity: m.qty,
        unit: m.unit,
        portionUncertain: isPortionUncertain,
        confidence: m.conf,
        isPackaged: Boolean(m.pkg),
      });
    }
  }
  return found;
};

/**
 * Execute the 7-Stage Food Vision & Nutrition Analysis Pipeline
 */
export const runFoodAnalysisPipeline = async ({
  buffer,
  filename = '',
  mimetype = 'image/jpeg',
  manualHint = '',
  barcode = null,
  apiKey = null,
}) => {
  // =========================================================================
  // STAGE 1: IMAGE QUALITY VALIDATION
  // =========================================================================
  const quality = validateImageQuality(buffer, mimetype, { filename, manualHint, barcode });
  if (!quality.isAcceptable) {
    return {
      imageQuality: { status: quality.imageQuality, confidence: quality.qualityConfidence },
      foodDetection: { isFood: false, category: 'UNCERTAIN', confidence: 0 },
      message: quality.message || UNCLEAR_IMAGE_MESSAGE,
      needsConfirmation: false,
      warnings: [quality.code],
      engine: 'stage1-quality-gate',
    };
  }

  // =========================================================================
  // STAGE 2: STRICT 5-CLASS FOOD VS NON-FOOD VALIDATION (Negative Gate)
  // =========================================================================
  const preClassification = classifyFoodOrNonFood({ filename, manualHint, barcode });
  if (preClassification.category === 'NON_FOOD') {
    return {
      imageQuality: { status: quality.imageQuality, confidence: quality.qualityConfidence },
      foodDetection: {
        isFood: false,
        category: 'NON_FOOD',
        confidence: preClassification.confidence || 0.98,
        detectedObject: preClassification.detectedObject || 'non-food object',
      },
      message: NON_FOOD_REJECTION_MESSAGE,
      needsConfirmation: false,
      warnings: [],
      engine: 'stage2-negative-validation',
    };
  }

  // =========================================================================
  // STAGE 3 & 4: BARCODE / AMAZON BEDROCK MULTIMODAL / GEMINI / LOCAL MATCHER
  // =========================================================================
  let recognizedDishes = [];
  let detectedCategory = preClassification.category;
  let visionConfidence = 0.92;
  let packagedInfo = null;
  let nutritionLabelFromVision = null;
  let engineUsed = 'local-indian-food-matcher';

  // 3A. Packaged food barcode lookup (exact label data)
  if (barcode) {
    const barcodeResult = await lookupProductByBarcode(barcode);
    if (barcodeResult && barcodeResult.found) {
      packagedInfo = barcodeResult.product;
      detectedCategory = 'PACKAGED_FOOD';
      engineUsed = 'barcode-database';
      recognizedDishes.push({
        name: barcodeResult.product.productName,
        alternateNames: [barcodeResult.product.brand],
        quantity: 1,
        unit: barcodeResult.product.servingSize || 'serving',
        portionUncertain: false,
        confidence: 0.99,
        isPackaged: true,
      });
    }
  }

  // 3B. Primary Multimodal Vision: Amazon Bedrock (Converse API w/ image block)
  if (recognizedDishes.length === 0 && buffer) {
    const bedrockRes = await analyzeFoodImageWithBedrock({
      buffer,
      mimetype,
      manualHint,
      filename,
    });

    if (bedrockRes.usedBedrock && bedrockRes.result) {
      const br = bedrockRes.result;
      engineUsed = `aws-bedrock:${bedrockRes.modelId}`;

      if (!br.isFood) {
        return {
          imageQuality: { status: quality.imageQuality, confidence: quality.qualityConfidence },
          foodDetection: {
            isFood: false,
            category: br.category,
            confidence: br.confidence,
            detectedObject: br.detectedObject,
          },
          message: br.message || (br.category === 'UNCERTAIN' ? UNCLEAR_IMAGE_MESSAGE : NON_FOOD_REJECTION_MESSAGE),
          needsConfirmation: false,
          warnings: br.category === 'UNCERTAIN' ? ['LOW_CONFIDENCE'] : [],
          engine: engineUsed,
        };
      }

      recognizedDishes = br.detectedItems;
      detectedCategory = br.category;
      visionConfidence = br.confidence;
      nutritionLabelFromVision = br.nutritionLabel || null;
    }
  }

  // 3C. Secondary Multimodal Vision: Google Gemini (when GEMINI_API_KEY is available)
  const activeKey = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (recognizedDishes.length === 0 && activeKey && buffer) {
    try {
      const ai = new GoogleGenAI({ apiKey: activeKey });
      const prompt = `You are VitaCare's strict food validation and Indian/global food recognition model.
User hint: "${manualHint || 'None'}".
Classify into EXACTLY ONE category: FOOD | PACKAGED_FOOD | BEVERAGE | NON_FOOD | UNCERTAIN.
If NON_FOOD (water bottle, phone, laptop, shoes, clothes, furniture, wall, person, car, random object), return isFood:false, category:"NON_FOOD".
If blurry, dark, or unsure, return isFood:false, category:"UNCERTAIN" — NEVER guess Rice or Dal.
If food, list EVERY visible item separately (Rice, Dal, Curd, Chapati, Boondi, Kara Boondi, Mixture, Dosa, Idli, etc.).
If packaged food has a readable nutrition label, extract nutritionLabel.
Respond ONLY in JSON:
{"isFood":true,"category":"FOOD|PACKAGED_FOOD|BEVERAGE|NON_FOOD|UNCERTAIN","confidence":0.9,"detectedObject":"","detectedItems":[{"name":"","alternateNames":[],"quantity":1,"unit":"bowl|cup|piece|grams|serving","portionUncertain":false,"confidence":0.9,"isPackaged":false}],"nutritionLabel":null}`;

      const aiResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          { inlineData: { data: buffer.toString('base64'), mimeType: mimetype || 'image/jpeg' } },
          prompt,
        ],
        config: { responseMimeType: 'application/json' },
      });

      if (aiResponse?.text) {
        const parsed = JSON.parse(aiResponse.text);
        const validated = validateVisionModelOutput(parsed);
        if (validated) {
          engineUsed = 'gemini-2.5-flash';
          if (!validated.isFood) {
            return {
              imageQuality: { status: quality.imageQuality, confidence: quality.qualityConfidence },
              foodDetection: {
                isFood: false,
                category: validated.category,
                confidence: validated.confidence,
                detectedObject: validated.detectedObject,
              },
              message: validated.message || (validated.category === 'UNCERTAIN' ? UNCLEAR_IMAGE_MESSAGE : NON_FOOD_REJECTION_MESSAGE),
              needsConfirmation: false,
              warnings: validated.category === 'UNCERTAIN' ? ['LOW_CONFIDENCE'] : [],
              engine: engineUsed,
            };
          }
          recognizedDishes = validated.detectedItems;
          detectedCategory = validated.category;
          visionConfidence = validated.confidence;
          nutritionLabelFromVision = validated.nutritionLabel || null;
        }
      }
    } catch (geminiErr) {
      console.warn('Gemini vision API error:', geminiErr.message);
    }
  }

  // 3D. Local Indian Food Matcher (strict: ONLY matches explicit food names/hints, NEVER forces Rice+Dal!)
  if (recognizedDishes.length === 0) {
    const textToCheck = `${filename} ${manualHint}`.trim();
    const matched = matchMultipleDishesFromText(textToCheck);
    if (matched.length > 0) {
      recognizedDishes = matched;
      engineUsed = 'local-indian-food-matcher';
      if (matched.some((d) => d.isPackaged) && detectedCategory === 'FOOD') {
        detectedCategory = 'PACKAGED_FOOD';
      }
      if (detectedCategory === 'UNCERTAIN') {
        detectedCategory = matched.some((d) => d.isPackaged) ? 'PACKAGED_FOOD' : 'FOOD';
      }
    }
  }

  // 3E. CRITICAL SAFETY GATE: If NO vision model or explicit food match identified the image,
  //     return UNCERTAIN instead of guessing Rice + Dal!
  if (recognizedDishes.length === 0) {
    return {
      imageQuality: { status: quality.imageQuality, confidence: quality.qualityConfidence },
      foodDetection: {
        isFood: false,
        category: 'UNCERTAIN',
        confidence: 0.25,
        detectedObject: 'unverified image',
      },
      message:
        'Could not confidently detect food in this image. Please capture a clearer photo, add a short food hint (e.g. "Boondi" or "Rice and Dal"), or enter the food manually.',
      needsConfirmation: false,
      warnings: ['UNCERTAIN_PREDICTION_BLOCKED'],
      engine: engineUsed,
    };
  }

  // =========================================================================
  // STAGE 5: NUTRITION DATABASE LOOKUP & PORTION SCALING
  // =========================================================================
  const processedItems = recognizedDishes.map((dish, idx) => {
    // Exact barcode product info
    if (packagedInfo && packagedInfo.productName === dish.name) {
      return {
        name: packagedInfo.productName,
        alternateNames: [packagedInfo.brand],
        portion: { value: 1, unit: packagedInfo.servingSize, estimated: false },
        portionUncertain: false,
        nutrition: {
          calories: packagedInfo.calories,
          protein_g: packagedInfo.protein_g,
          carbohydrates_g: packagedInfo.carbohydrates_g,
          fat_g: packagedInfo.fat_g,
          fiber_g: packagedInfo.fiber_g,
          sugar_g: packagedInfo.sugar_g,
          sodium_mg: packagedInfo.sodium_mg,
        },
        micros: {},
        nutritionSource: 'nutrition_label',
        nutritionSourceLabel: `Packaged Label (${packagedInfo.brand})`,
        isReliable: true,
        isEstimated: false,
        confidence: dish.confidence || 0.99,
      };
    }

    // Exact nutrition label extracted from PACKAGED_FOOD image by Bedrock/Gemini
    if (idx === 0 && nutritionLabelFromVision && detectedCategory === 'PACKAGED_FOOD') {
      return {
        name: dish.name,
        alternateNames: dish.alternateNames || [],
        portion: { value: 1, unit: nutritionLabelFromVision.servingSize, estimated: false },
        portionUncertain: false,
        nutrition: {
          calories: nutritionLabelFromVision.calories,
          protein_g: nutritionLabelFromVision.protein_g,
          carbohydrates_g: nutritionLabelFromVision.carbohydrates_g,
          fat_g: nutritionLabelFromVision.fat_g,
          fiber_g: nutritionLabelFromVision.fiber_g,
          sugar_g: nutritionLabelFromVision.sugar_g,
          sodium_mg: nutritionLabelFromVision.sodium_mg,
        },
        micros: {},
        nutritionSource: 'nutrition_label',
        nutritionSourceLabel: 'Extracted Nutrition Label (verify before saving)',
        isReliable: true,
        isEstimated: false,
        confidence: dish.confidence || 0.9,
      };
    }

    // Standard database lookup (NIN IFCT 2017 / USDA)
    const nutritionResult = calculateFoodNutrition({
      foodName: dish.name,
      quantity: dish.quantity || 1,
      unit: dish.unit || '',
    });

    return {
      name: nutritionResult.name,
      alternateNames: dish.alternateNames || [],
      portion: {
        value: nutritionResult.quantity,
        unit: nutritionResult.unit,
        estimated: true,
        estimatedGrams: nutritionResult.estimatedGrams || null,
      },
      standardUnit: nutritionResult.standardUnit || null,
      standardGrams: nutritionResult.standardGrams || null,
      portionUncertain: Boolean(dish.portionUncertain),
      nutrition: nutritionResult.nutrition,
      micros: nutritionResult.micros || {},
      nutritionSource: nutritionResult.nutritionSource,
      nutritionSourceLabel: nutritionResult.nutritionSourceLabel,
      isReliable: nutritionResult.isReliable,
      isEstimated: true,
      confidence: dish.confidence || 0.9,
    };
  });

  // Calculate combined meal totals (macros + vitamins/minerals)
  const mealTotals = calculateMealTotals(processedItems);
  const { micros: totalMicros, ...mealNutrition } = mealTotals;

  const primaryItem = processedItems[0];

  const possibleMatches = [];
  if (primaryItem.name === 'Boondi') {
    possibleMatches.push({ name: 'Boondi', confidence: 0.94 });
    possibleMatches.push({ name: 'Boondi Raita', confidence: 0.72 });
    possibleMatches.push({ name: 'Sweet Boondi', confidence: 0.65 });
    possibleMatches.push({ name: 'Mixture', confidence: 0.61 });
  } else if (primaryItem.name === 'Ragi Dosa' || primaryItem.name === 'Dosa') {
    possibleMatches.push({ name: 'Dosa', confidence: 0.88 });
    possibleMatches.push({ name: 'Ragi Dosa', confidence: 0.85 });
    possibleMatches.push({ name: 'Masala Dosa', confidence: 0.78 });
  }

  // =========================================================================
  // STAGE 6 & 7: STRUCTURED RESPONSE (ALWAYS REQUIRES USER CONFIRMATION!)
  // =========================================================================
  const structuredResponse = {
    engine: engineUsed,
    imageQuality: {
      status: quality.imageQuality,
      confidence: quality.qualityConfidence,
    },
    foodDetection: {
      isFood: true,
      category: detectedCategory,
      confidence: visionConfidence,
    },
    foodIdentification: {
      name: primaryItem.name,
      alternateNames: primaryItem.alternateNames,
      confidence: primaryItem.confidence,
      possibleMatches: possibleMatches.length > 0 ? possibleMatches : undefined,
    },
    items: processedItems,
    portion: primaryItem.portion,
    nutrition: mealNutrition,
    micros: totalMicros,
    nutritionSource: processedItems.every((i) => i.nutritionSource === 'nutrition_label')
      ? 'nutrition_label'
      : processedItems.every((i) => i.nutritionSource === 'database')
      ? 'database'
      : 'mixed',
    needsConfirmation: true,
    warnings: [],
    healthDisclaimer:
      'Nutrition values are estimates sourced from NIN IFCT 2017 (India), USDA FoodData Central, or packaged labels, and are not medical advice.',
  };

  const validated = validateFinalResponse(structuredResponse);
  return validated.response;
};
