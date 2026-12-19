# 🗄️ VitaCare Database (MongoDB)

This directory contains the database architecture specifications, collection schemas, and seed files for the VitaCare AI Preventive Healthcare Platform.

---

## ⚡ Overview & Connection Modes

VitaCare implements a **Dual-Mode Resilient Database Layer**:
1. **Primary Mode (MongoDB)**: Connects to a standard local MongoDB daemon or MongoDB Atlas cluster via `MONGODB_URI`.
2. **Resilient Embedded Storage Fallback**: If no MongoDB server is running, the backend automatically transitions to an embedded in-memory/file storage engine (`backend/src/config/storage.js`) without crashing, allowing full zero-config evaluation.

---

## ⚙️ Configuration

Set the MongoDB connection URI in `backend/.env`:
```env
MONGODB_URI=mongodb://localhost:27017/vitacare
```
Or for MongoDB Atlas:
```env
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/vitacare?retryWrites=true&w=majority
```

---

## 📦 Collections & Schemas

Detailed JSON schema definitions can be found in [`schemas/schemaDefinitions.json`](./schemas/schemaDefinitions.json).

| Collection | Description | Key Fields |
| :--- | :--- | :--- |
| **`users`** | Authentication & roles | `fullName`, `email`, `password`, `role`, `isOnboarded`, `cognitoSub`, `authProvider` |
| **`profiles`** | Biometric data & health goals | `userId`, `age`, `gender`, `heightCm`, `weightKg`, `goals` |
| **`lifestyles`** | Work & circadian parameters | `userId`, `workType`, `sittingDurationHours`, `screenTimeHours`, `sleepConsistency` |
| **`meals`** | Food logs & AI macro analysis | `userId`, `mealType`, `items`, `nutritionTotals`, `source`, `imageStorage`, `s3Key`, `s3Bucket` |
| **`products`** | Whole foods curated store catalog | `name`, `category`, `price`, `stock`, `nutrition`, `ingredients`, `tags` |
| **`subscriptions`** | Daily/Weekly/Monthly deliveries | `userId`, `productId`, `plan`, `deliveryTime`, `status` |
| **`orders`** | Store checkout & order history | `userId`, `items`, `totalAmount`, `shippingAddress`, `status` |
| **`reminders`** | Circadian alerts & hydration reminders | `userId`, `type`, `title`, `time`, `isEnabled`, `days` |
| **`reports`** | 4-week macro averages & scores | `userId`, `periodType`, `averages`, `complianceScore`, `recommendations` |

---

## ☁️ AWS Storage & Identity Fields

- **Amazon S3**: Food image binaries are stored in S3 (never bloated inside MongoDB documents). The `meals` collection stores `imageUrl`, `imageStorage`, `s3Key`, and `s3Bucket`.
- **Amazon Cognito**: Users authenticated via Cognito link their User Pool subject ID in `users.cognitoSub` and set `users.authProvider = "cognito"`.

---

## 🌱 Seeding Initial Data

Initial seed data is located in [`seeds/products.json`](./seeds/products.json).

### Run Seeder via Backend:
```bash
cd backend
npm run seed
```

### Or Run Standalone Seeder:
```bash
cd database
node seeds/seed.js
```

