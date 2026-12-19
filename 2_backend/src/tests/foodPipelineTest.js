// VitaCare Food Vision & Nutrition Pipeline — Full 16-Scenario Verification Suite
// Covers all 14 required user scenarios + unannotated photo safety + gram-unit scaling accuracy
import { runFoodAnalysisPipeline } from '../services/foodVisionService.js';
import { calculateFoodNutrition } from '../services/nutritionService.js';
import { validateVisionModelOutput } from '../services/bedrockService.js';
import { NON_FOOD_REJECTION_MESSAGE } from '../services/foodValidationService.js';
import { handler as imageProcessorHandler } from '../../lambda/imageProcessor.mjs';
import { handler as reportGeneratorHandler } from '../../lambda/reportGenerator.mjs';

const assert = (name, condition, detail) => {
  if (condition) {
    console.log(`✅ PASSED | ${name} — ${detail}`);
    return true;
  }
  console.error(`❌ FAILED | ${name} — ${detail}`);
  return false;
};

async function runTests() {
  console.log('==================================================================');
  console.log('🧪 VITACARE 16-SCENARIO FOOD VISION, NUTRITION & AWS TEST SUITE');
  console.log('==================================================================\n');

  const results = [];

  // 1. Clear image of rice
  const t1 = await runFoodAnalysisPipeline({ filename: 'steamed_rice.jpg', manualHint: 'rice' });
  results.push(assert(
    '1. Rice',
    t1.foodDetection?.isFood === true && t1.foodDetection?.category === 'FOOD' && t1.foodIdentification?.name === 'Rice' && t1.nutrition?.calories > 0 && t1.needsConfirmation === true,
    `cat=${t1.foodDetection?.category}, dish=${t1.foodIdentification?.name}, cal=${t1.nutrition?.calories}, src=${t1.items?.[0]?.nutritionSourceLabel}`
  ));

  // 2. Image of dal
  const t2 = await runFoodAnalysisPipeline({ filename: 'yellow_dal.jpg', manualHint: 'dal' });
  results.push(assert(
    '2. Dal',
    t2.foodDetection?.isFood === true && t2.foodIdentification?.name === 'Dal' && t2.nutrition?.protein_g >= 8,
    `dish=${t2.foodIdentification?.name}, protein=${t2.nutrition?.protein_g}g, fiber=${t2.nutrition?.fiber_g}g`
  ));

  // 3. Image of chapati
  const t3 = await runFoodAnalysisPipeline({ filename: 'chapati_plate.jpg', manualHint: 'chapati' });
  results.push(assert(
    '3. Chapati / Roti',
    t3.foodDetection?.isFood === true && t3.foodIdentification?.name === 'Roti' && t3.nutrition?.calories === 170,
    `dish=${t3.foodIdentification?.name}, qty=${t3.portion?.value}, cal=${t3.nutrition?.calories}`
  ));

  // 4. Image of dosa
  const t4 = await runFoodAnalysisPipeline({ filename: 'plain_dosa.jpg', manualHint: 'dosa' });
  results.push(assert(
    '4. Dosa',
    t4.foodDetection?.isFood === true && t4.foodIdentification?.name === 'Dosa' && t4.nutrition?.calories === 170,
    `dish=${t4.foodIdentification?.name}, cal=${t4.nutrition?.calories}`
  ));

  // 5. Image of Boondi (and Kara Boondi)
  const t5 = await runFoodAnalysisPipeline({ filename: 'kara_boondi_snack.jpg', manualHint: 'kara boondi' });
  results.push(assert(
    '5. Boondi / Kara Boondi',
    t5.foodDetection?.isFood === true && t5.foodIdentification?.name === 'Boondi' && t5.nutrition?.calories === 240,
    `cat=${t5.foodDetection?.category}, dish=${t5.foodIdentification?.name}, cal=${t5.nutrition?.calories}, prot=${t5.nutrition?.protein_g}g`
  ));

  // 6. Multiple Indian foods (Rice, Dal, Curd, Vegetable Curry)
  const t6 = await runFoodAnalysisPipeline({ filename: 'thali.jpg', manualHint: 'rice, dal, curd and vegetable curry' });
  const names6 = (t6.items || []).map((i) => i.name);
  results.push(assert(
    '6. Multiple Indian foods',
    t6.foodDetection?.isFood === true && ['Rice', 'Dal', 'Curd', 'Vegetable Curry'].every((n) => names6.includes(n)) && t6.micros?.calcium_mg > 0,
    `items=[${names6.join(', ')}], totalCal=${t6.nutrition?.calories}, calcium=${t6.micros?.calcium_mg}mg`
  ));

  // 7. Water bottle (strict NON_FOOD rejection)
  const t7 = await runFoodAnalysisPipeline({ filename: 'water_bottle.jpg', manualHint: 'water bottle' });
  results.push(assert(
    '7. Water bottle -> NON_FOOD',
    t7.foodDetection?.isFood === false && t7.foodDetection?.category === 'NON_FOOD' && t7.message === NON_FOOD_REJECTION_MESSAGE,
    `cat=${t7.foodDetection?.category}, msg="${t7.message}"`
  ));

  // 8. Laptop (strict NON_FOOD rejection)
  const t8 = await runFoodAnalysisPipeline({ filename: 'laptop_desk.jpg', manualHint: 'laptop' });
  results.push(assert(
    '8. Laptop -> NON_FOOD',
    t8.foodDetection?.isFood === false && t8.foodDetection?.category === 'NON_FOOD',
    `cat=${t8.foodDetection?.category}, msg="${t8.message}"`
  ));

  // 9. Mobile phone (strict NON_FOOD rejection)
  const t9 = await runFoodAnalysisPipeline({ filename: 'iphone.jpg', manualHint: 'mobile phone' });
  results.push(assert(
    '9. Mobile phone -> NON_FOOD',
    t9.foodDetection?.isFood === false && t9.foodDetection?.category === 'NON_FOOD',
    `cat=${t9.foodDetection?.category}, msg="${t9.message}"`
  ));

  // 10. Person (strict NON_FOOD rejection)
  const t10 = await runFoodAnalysisPipeline({ filename: 'selfie.jpg', manualHint: 'person' });
  results.push(assert(
    '10. Person -> NON_FOOD',
    t10.foodDetection?.isFood === false && t10.foodDetection?.category === 'NON_FOOD',
    `cat=${t10.foodDetection?.category}, msg="${t10.message}"`
  ));

  // 11. Blurry food image
  const t11 = await runFoodAnalysisPipeline({ filename: 'blurry_food.jpg', manualHint: 'blurry image' });
  results.push(assert(
    '11. Blurry food image -> UNCERTAIN',
    t11.foodDetection?.isFood === false && t11.foodDetection?.category === 'UNCERTAIN',
    `cat=${t11.foodDetection?.category}, code=${t11.warnings?.[0]}`
  ));

  // 12. Dark or unclear image
  const t12 = await runFoodAnalysisPipeline({ filename: 'dark_photo.jpg', manualHint: 'dark unclear' });
  results.push(assert(
    '12. Dark / unclear image -> UNCERTAIN',
    t12.foodDetection?.isFood === false && t12.foodDetection?.category === 'UNCERTAIN',
    `cat=${t12.foodDetection?.category}, code=${t12.warnings?.[0]}`
  ));

  // 13. Packaged food with barcode / readable nutrition label
  const t13a = await runFoodAnalysisPipeline({ filename: 'haldirams_boondi.jpg', barcode: '8901491101837' });
  const t13b = validateVisionModelOutput({
    isFood: true,
    category: 'PACKAGED_FOOD',
    confidence: 0.96,
    detectedItems: [{ name: 'Haldiram Mixture', quantity: 1, unit: '30g', confidence: 0.96, isPackaged: true }],
    nutritionLabel: { servingSize: '30g', calories: 172, protein_g: 4.1, carbohydrates_g: 14.0, fat_g: 11.2, fiber_g: 1.8, sugar_g: 0.5, sodium_mg: 210 },
  });
  results.push(assert(
    '13. Packaged food label / barcode',
    t13a.foodDetection?.isFood === true && t13a.foodDetection?.category === 'PACKAGED_FOOD' && t13a.nutritionSource === 'nutrition_label' && t13b?.nutritionLabel?.calories === 172,
    `barcodeCal=${t13a.nutrition?.calories}, labelCal=${t13b?.nutritionLabel?.calories}`
  ));

  // 14. Food image with uncertain portion
  const t14 = await runFoodAnalysisPipeline({ filename: 'plate.jpg', manualHint: 'mixture uncertain portion' });
  results.push(assert(
    '14. Uncertain portion warning',
    t14.foodDetection?.isFood === true && t14.items?.[0]?.portionUncertain === true && t14.warnings?.some((w) => w.toLowerCase().includes('portion')),
    `dish=${t14.foodIdentification?.name}, portionUncertain=${t14.items?.[0]?.portionUncertain}, warnings=${t14.warnings?.length}`
  ));

  // 15. Unannotated camera photo (must NOT guess Rice + Dal!)
  const t15 = await runFoodAnalysisPipeline({ filename: 'live_camera_capture_17345.jpg', manualHint: '' });
  results.push(assert(
    '15. Unannotated photo -> UNCERTAIN (no fake Rice+Dal)',
    t15.foodDetection?.isFood === false && t15.foodDetection?.category === 'UNCERTAIN',
    `isFood=${t15.foodDetection?.isFood}, cat=${t15.foodDetection?.category}`
  ));

  // 16. Gram-unit scaling accuracy + unknown food honesty + AWS Lambda handlers
  const rice150g = calculateFoodNutrition({ foodName: 'Rice', quantity: 150, unit: 'grams' });
  const unknownFood = calculateFoodNutrition({ foodName: 'Mystery Alien Dish', quantity: 1, unit: 'serving' });
  const imgLambda = await imageProcessorHandler({ s3Bucket: 'test-bucket', s3Key: 'food-images/u1/meal.jpg', sizeBytes: 12000 });
  const repLambda = await reportGeneratorHandler({
    reportType: 'weekly',
    daysData: [{ date: '2026-12-19', dayName: 'Sat', meals: [{ totalNutrition: { calories: 1200, proteinGrams: 55, carbsGrams: 150, fatsGrams: 38, fiberGrams: 22 } }] }],
    target: { calories: 2000, proteinGrams: 70, fiberGrams: 30 },
  });
  const repBody = JSON.parse(repLambda.body);
  results.push(assert(
    '16. Gram scaling + unknown honesty + AWS Lambda handlers',
    rice150g.nutrition.calories === 195 && unknownFood.nutrition.calories === null && unknownFood.nutritionSource === 'unavailable' && imgLambda.statusCode === 200 && repBody.report.generatedBy === 'aws-lambda',
    `rice150g=${rice150g.nutrition.calories}kcal, unknown=${unknownFood.nutrition.calories}, lambdaImg=${imgLambda.statusCode}, lambdaRep=${repBody.report.generatedBy}`
  ));

  const passed = results.filter(Boolean).length;
  console.log('\n==================================================================');
  console.log(`📊 TEST SUMMARY: ${passed} / ${results.length} PASSED`);
  console.log('==================================================================');

  if (passed !== results.length) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
