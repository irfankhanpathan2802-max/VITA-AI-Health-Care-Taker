import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env variables from backend/.env if available
// Load env variables from 2_backend/.env or backend/.env if available
dotenv.config({ path: path.resolve(__dirname, '../../2_backend/.env') });
dotenv.config({ path: path.resolve(__dirname, '../../backend/.env') });

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/vitacare';

// Product Schema definition
const ProductSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { type: String, required: true },
  description: { type: String, required: true },
  price: { type: Number, required: true },
  stock: { type: Number, default: 50 },
  nutrition: {
    calories: Number,
    proteinGrams: Number,
    carbsGrams: Number,
    fatsGrams: Number,
    fiberGrams: Number,
  },
  ingredients: [String],
  image: String,
  tags: [String],
  rating: { type: Number, default: 4.8 },
  isFeatured: { type: Boolean, default: false },
}, { timestamps: true });

const Product = mongoose.models.Product || mongoose.model('Product', ProductSchema);

async function runSeed() {
  try {
    console.log(`[Database Seed] Connecting to MongoDB: ${MONGODB_URI}`);
    await mongoose.connect(MONGODB_URI);
    console.log('[Database Seed] Connected successfully.');

    const productsData = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'products.json'), 'utf-8')
    );

    console.log(`[Database Seed] Clearing existing products...`);
    await Product.deleteMany({});

    console.log(`[Database Seed] Inserting ${productsData.length} initial products...`);
    await Product.insertMany(productsData);

    console.log('[Database Seed] Database seeded successfully!');
    process.exit(0);
  } catch (err) {
    console.error('[Database Seed] Seeding error:', err.message);
    process.exit(1);
  }
}

runSeed();

