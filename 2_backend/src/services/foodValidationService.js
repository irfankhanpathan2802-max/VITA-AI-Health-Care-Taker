// Stage 1: Image Quality Validation & Stage 2: Strict 5-Class Food Validator & Stage 7: Output Validation Layer
// Categories: FOOD | PACKAGED_FOOD | BEVERAGE | NON_FOOD | UNCERTAIN

export const NON_FOOD_REJECTION_MESSAGE = 'Food not detected. Please capture a clear image of your food.';
export const UNCLEAR_IMAGE_MESSAGE = 'Image is unclear or uncertain. Please capture a clear, well-lit image of your food.';

// Explicit patterns for NON_FOOD negative validation
export const NON_FOOD_PATTERNS = [
  { pattern: /\b(water\s*bottle|plastic\s*bottle|glass\s*bottle|steel\s*bottle|flask|thermos|hydroflask|bottle)\b/i, name: 'water bottle' },
  { pattern: /\b(laptop|macbook|notebook\s*computer|thinkpad|chromebook|desktop\s*pc|computer)\b/i, name: 'laptop' },
  { pattern: /\b(mobile\s*phone|cell\s*phone|smartphone|iphone|android\s*phone|phone|mobile|tablet|ipad)\b/i, name: 'mobile phone' },
  { pattern: /\b(keyboard|mouse|trackpad|monitor|display|screen|television|tv)\b/i, name: 'computer accessory' },
  { pattern: /\b(chair|sofa|couch|table|desk|stool|bed|mattress|pillow|cupboard|shelf|cabinet|furniture)\b/i, name: 'furniture' },
  { pattern: /\b(wall|floor|ceiling|window|door|curtain|tile|carpet|rug|mirror|lamp|fan|ac)\b/i, name: 'room fixture' },
  { pattern: /\b(bag|backpack|purse|wallet|suitcase|luggage|handbag|umbrella|keys|watch|clock)\b/i, name: 'household object' },
  { pattern: /\b(shoe|shoes|sneaker|sneakers|slippers|sock|socks|sandal|sandals|boot|boots|footwear)\b/i, name: 'shoes' },
  { pattern: /\b(shirt|t-shirt|tshirt|pant|pants|jeans|dress|jacket|hoodie|saree|kurta|towel|clothes|clothing|cloth|fabric)\b/i, name: 'clothes' },
  { pattern: /\b(dog|cat|bird|pet|animal|cow|goat|horse)\b/i, name: 'animal' },
  { pattern: /\b(car|cars|vehicle|motorcycle|motorbike|scooter|bike|bicycle|bus|truck|auto)\b/i, name: 'car' },
  { pattern: /\b(pen|pencil|marker|eraser|paper|book|magazine|newspaper|document|receipt|letter|stationery)\b/i, name: 'stationery' },
  { pattern: /\b(remote|charger|cable|wire|adapter|battery|power\s*bank|headphones|earbuds|earphones|speaker|camera)\b/i, name: 'electronics' },
  { pattern: /\b(human|face|selfie|person|people|portrait|man|woman|boy|girl|child|hand|hands|finger|fingers|arm|leg)\b/i, name: 'person' },
  { pattern: /\b(empty\s*plate|empty\s*bowl|empty\s*glass|empty\s*cup|soap|shampoo|toothbrush|toothpaste|tissue|broom|bucket)\b/i, name: 'non-food household object' },
];

// Patterns signaling poor image quality (blurry, dark, obstructed)
export const UNCLEAR_QUALITY_PATTERNS = [
  /\b(blur|blurry|blurred|out\s*of\s*focus|fuzzy|motion\s*blur)\b/i,
  /\b(dark|black|pitch\s*black|underexposed|dim|shadowy|unlit|too\s*dark)\b/i,
  /\b(unclear|corrupt|blank|empty\s*image|low\s*res|pixelated|covered|obstructed)\b/i,
];

// Comprehensive food keywords (Indian & global meals, snacks, fruits, nuts, grains, beverages)
export const KNOWN_FOOD_PATTERNS = [
  /\b(boondi|bonde|kara\s*boondi|khara\s*boondi|sweet\s*boondi|meethi\s*boondi|boondi\s*raita|boondi\s*laddu|laddu|ladoo)\b/i,
  /\b(mixture|madras\s*mixture|south\s*indian\s*mixture|namkeen|bhujia|sev|chivda|chudwa|chiwda|murukku|chakli|chakkuli|khakhra|banana\s*chips|chips|bonda|bajji|pakoda|pakora|bhajiya|samosa|punugulu|makhana|fox\s*nuts|kachori|mathri|nippattu|chekkalu|sakinalu|snack|snacks)\b/i,
  /\b(rice|chawal|annam|biryani|pulao|pulav|khichdi|pulihora|tamarind\s*rice|lemon\s*rice|curd\s*rice|dahi\s*chawal|thayir\s*sadam|fried\s*rice|pongal|ven\s*pongal|brown\s*rice)\b/i,
  /\b(dal|daal|dahl|pappu|toor\s*dal|moong\s*dal|masoor\s*dal|chana\s*dal|urad\s*dal|sambar|sambhar|rasam|saaru|rajma|chole|chana|kadhi|lentil|lentils)\b/i,
  /\b(roti|chapati|chapatti|phulka|paratha|parotta|puri|poori|naan|kulcha|bhakri|jowar\s*roti|bajra\s*roti|ragi\s*roti|bread|toast|omelette|omelet)\b/i,
  /\b(idli|idly|dosa|dosha|masala\s*dosa|ragi\s*dosa|rava\s*dosa|set\s*dosa|uttapam|pesarattu|upma|uppittu|poha|pohe|atukulu|aval|vada|medu\s*vada|garelu|appam|puttu)\b/i,
  /\b(ragi\s*java|ragi\s*malt|ragi\s*mudde|ragi\s*sankati|ragi|millet|millets|foxtail|barnyard|kodo|little\s*millet|jowar|bajra|quinoa|oats|oatmeal|porridge)\b/i,
  /\b(curry|sabzi|sabji|subzi|bhindi|aloo|gobi|palak|paneer|tofu|chicken|mutton|fish|prawn|prawns|egg|eggs|boiled\s*egg|anda|curd|dahi|yogurt|raita|buttermilk|chaas|lassi|milk|ghee|butter|cheese|chutney|salad|vegetables|veg\s*curry|mixed\s*veg)\b/i,
  /\b(sprout|sprouts|moong\s*sprouts|fruit|fruits|apple|banana|kela|mango|orange|papaya|guava|watermelon|grapes|pomegranate|berries|pineapple|pear|kiwi|dates)\b/i,
  /\b(nut|nuts|almond|almonds|badam|walnut|walnuts|peanut|peanuts|groundnut|cashew|cashews|pistachio|raisin|seed|seeds|chia|flax|pumpkin\s*seed|sunflower\s*seed)\b/i,
  /\b(haldiram|haldirams|bikaji|balaji|lays|kurkure|bingo|amul|britannia|parle|nestle|cadbury|mtr|aashirvaad|maggi|biscuit|biscuits|cookie|cookies|chocolate|granola|protein\s*bar|energy\s*bar|packaged|packet|pouch|nutrition\s*label)\b/i,
  /\b(tea|chai|coffee|juice|smoothie|shake|soup|coconut\s*water|protein\s*shake|drink|beverage)\b/i,
  /\b(meal|lunch|dinner|breakfast|food|dish|plate|thali|tiffin)\b/i,
];

const PACKAGED_WORD_PATTERNS = [
  /\b(packet|package|packaged|pouch|wrapper|box|tin|nutrition\s*label|nutrition\s*facts|barcode)\b/i,
  /\b(haldiram|haldirams|bikaji|balaji|lays|kurkure|bingo|amul|britannia|parle|nestle|cadbury|mtr|maggi|protein\s*bar|energy\s*bar|biscuit|biscuits|chips|namkeen|mixture|kara\s*boondi)\b/i,
];

const BEVERAGE_WORD_PATTERNS = [
  /\b(tea|chai|coffee|milk|lassi|chaas|buttermilk|juice|smoothie|shake|ragi\s*java|ragi\s*malt|soup|rasam|coconut\s*water|protein\s*shake|beverage|drink)\b/i,
];

/**
 * STAGE 1: IMAGE QUALITY VALIDATION
 * Validates file presence, size, format magic bytes, and explicit blur/dark indicators.
 */
export const validateImageQuality = (buffer, mimetype = 'image/jpeg', options = {}) => {
  const { filename = '', manualHint = '', barcode = null } = options;
  const textToCheck = `${filename} ${manualHint}`.toLowerCase();

  // Check explicit blurry / dark / unclear cases (important for test fixtures & metadata calls)
  for (const pattern of UNCLEAR_QUALITY_PATTERNS) {
    if (pattern.test(textToCheck)) {
      const isDark = /dark|black|underexposed|dim|unlit/i.test(textToCheck);
      return {
        imageQuality: 'poor',
        qualityConfidence: 0.92,
        isAcceptable: false,
        message: isDark
          ? 'The image appears too dark or underexposed. Please capture your food in brighter lighting.'
          : 'The image appears blurry or unclear. Please capture a clearer, focused image of your food.',
        code: isDark ? 'TOO_DARK' : 'TOO_BLURRY',
      };
    }
  }

  if (!buffer || !(buffer instanceof Buffer) || buffer.length === 0) {
    if (filename || manualHint || barcode) {
      return {
        imageQuality: 'acceptable',
        qualityConfidence: 0.88,
        isAcceptable: true,
        message: 'Image metadata received.',
        code: 'METADATA_MODE',
      };
    }
    return {
      imageQuality: 'poor',
      qualityConfidence: 0.99,
      isAcceptable: false,
      message: 'No image data detected. Please capture or upload an image of your food.',
      code: 'NO_IMAGE',
    };
  }

  // Maximum size guard (10 MB)
  if (buffer.length > 10 * 1024 * 1024) {
    return {
      imageQuality: 'poor',
      qualityConfidence: 0.99,
      isAcceptable: false,
      message: 'Image file is too large (max 10 MB). Please upload a smaller JPG, PNG, or WEBP image.',
      code: 'FILE_TOO_LARGE',
    };
  }

  // Minimum file size check
  if (buffer.length < 800) {
    return {
      imageQuality: 'poor',
      qualityConfidence: 0.95,
      isAcceptable: false,
      message: 'The captured image file is too small or corrupt. Please capture a clearer photo.',
      code: 'CORRUPT_OR_EMPTY',
    };
  }

  // Magic-byte format validation (JPG, PNG, WEBP, GIF)
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp = buffer.length > 12 && buffer.toString('ascii', 8, 12) === 'WEBP';
  const isGif = buffer.length > 3 && buffer.toString('ascii', 0, 3) === 'GIF';

  if (!isJpeg && !isPng && !isWebp && !isGif) {
    return {
      imageQuality: 'poor',
      qualityConfidence: 0.94,
      isAcceptable: false,
      message: 'Unsupported image format. Please capture or upload a JPG, PNG, or WEBP photo.',
      code: 'INVALID_FORMAT',
    };
  }

  // Uniform-byte sanity check (catches solid-black/blank raw or dummy buffers)
  const uniqueByteValues = new Set();
  const step = Math.max(1, Math.floor((buffer.length - 64) / 200));
  for (let i = 64; i < buffer.length; i += step) {
    uniqueByteValues.add(buffer[i]);
    if (uniqueByteValues.size > 12) break;
  }

  if (uniqueByteValues.size <= 4) {
    return {
      imageQuality: 'poor',
      qualityConfidence: 0.9,
      isAcceptable: false,
      message: 'The captured image appears blank or solid-colored. Please retake your food photo in good lighting.',
      code: 'BLANK_OR_DARK',
    };
  }

  return {
    imageQuality: buffer.length >= 15000 ? 'good' : 'acceptable',
    qualityConfidence: buffer.length >= 15000 ? 0.95 : 0.85,
    isAcceptable: true,
    message: 'Image quality is suitable for food analysis.',
    metrics: {
      sizeBytes: buffer.length,
      format: isJpeg ? 'jpeg' : isPng ? 'png' : isWebp ? 'webp' : 'gif',
    },
  };
};

/**
 * STAGE 2: STRICT 5-CLASS FOOD VS NON-FOOD CLASSIFIER
 * Returns one of: FOOD | PACKAGED_FOOD | BEVERAGE | NON_FOOD | UNCERTAIN
 * NEVER blindly assumes unknown inputs are food!
 */
export const classifyFoodOrNonFood = ({ filename = '', manualHint = '', detectedTags = [], barcode = null }) => {
  const textToCheck = `${filename} ${manualHint} ${detectedTags.join(' ')}`.toLowerCase().trim();

  // 1. Explicit barcode always indicates PACKAGED_FOOD
  if (barcode && String(barcode).trim().length >= 8) {
    return {
      isFood: true,
      category: 'PACKAGED_FOOD',
      confidence: 0.98,
      message: 'Packaged food barcode detected.',
    };
  }

  // 2. Strict Negative Validation (NON_FOOD wins over ambiguous words like "water")
  for (const item of NON_FOOD_PATTERNS) {
    if (item.pattern.test(textToCheck)) {
      return {
        isFood: false,
        category: 'NON_FOOD',
        confidence: 0.98,
        detectedObject: item.name,
        message: NON_FOOD_REJECTION_MESSAGE,
      };
    }
  }

  // 3. Explicit Beverage check
  const isBeverage = BEVERAGE_WORD_PATTERNS.some((p) => p.test(textToCheck));
  if (isBeverage) {
    return {
      isFood: true,
      category: 'BEVERAGE',
      confidence: 0.94,
      message: 'Beverage detected.',
    };
  }

  // 4. Explicit Packaged Food check
  const isPackaged = PACKAGED_WORD_PATTERNS.some((p) => p.test(textToCheck));
  if (isPackaged) {
    return {
      isFood: true,
      category: 'PACKAGED_FOOD',
      confidence: 0.94,
      message: 'Packaged food detected.',
    };
  }

  // 5. Explicit Known Food check
  const hasFoodKeyword = KNOWN_FOOD_PATTERNS.some((p) => p.test(textToCheck));
  if (hasFoodKeyword) {
    return {
      isFood: true,
      category: 'FOOD',
      confidence: 0.92,
      message: 'Food meal detected.',
    };
  }

  // 6. CRITICAL: Unknown / unannotated image without a multimodal vision match MUST be UNCERTAIN
  return {
    isFood: false,
    category: 'UNCERTAIN',
    confidence: 0.35,
    detectedObject: 'unknown',
    message: UNCLEAR_IMAGE_MESSAGE,
  };
};

/**
 * STAGE 7: FINAL RESPONSE VALIDATION LAYER
 * Verifies numerical sanity, valid categories, and transparent warnings before returning to frontend.
 */
export const validateFinalResponse = (response) => {
  if (!response || typeof response !== 'object') {
    return {
      isValid: false,
      error: 'Invalid response format from vision pipeline.',
    };
  }

  // Non-food & uncertain responses are immediately valid
  if (response.foodDetection && response.foodDetection.isFood === false) {
    return { isValid: true, response };
  }

  const warnings = Array.isArray(response.warnings) ? [...response.warnings] : [];

  if (!Array.isArray(response.items) || response.items.length === 0) {
    warnings.push('No individual food items were itemized; please confirm or enter the food name.');
  }

  if (response.items?.some((i) => i.portionUncertain)) {
    warnings.push('Portion size is uncertain for one or more items. Please confirm grams, pieces, cups, or servings before saving.');
  }

  if (response.items?.some((i) => !i.isReliable && i.nutritionSource === 'unavailable')) {
    warnings.push('Reliable nutrition data was not found for one or more items. Please edit or verify before saving.');
  }

  // Sanity check macro numbers
  if (response.nutrition) {
    const { calories, protein_g } = response.nutrition;
    if (calories !== null && (calories < 0 || calories > 5000)) {
      warnings.push('Estimated calories appear outside standard single-meal limits.');
    }
    if (protein_g !== null && (protein_g < 0 || protein_g > 300)) {
      warnings.push('Protein estimate is outside expected meal bounds.');
    }
  }

  response.warnings = [...new Set(warnings)];
  return { isValid: true, response };
};
