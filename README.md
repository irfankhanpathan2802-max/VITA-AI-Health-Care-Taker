# 🌿 VitaCare — AI-Powered Preventive Healthcare & Nutrition Platform

> **Understand your lifestyle. Eat smarter. Build healthier habits.**

### 🌐 Live Prototype Links:
- 📱 **Live Web Application (Frontend — Vercel)**: [https://vita-ai-health-care-taker.vercel.app/](https://vita-ai-health-care-taker.vercel.app/)
- 🔥 **Firebase Hosting Mirror**: [https://vita-ai-health-care-taker.web.app/](https://vita-ai-health-care-taker.web.app/)
- ⚙️ **Live Backend API (Render)**: [https://vita-ai-health-care-taker.onrender.com/api/health](https://vita-ai-health-care-taker.onrender.com/api/health)
- ☁️ **AWS Service Status Endpoint**: [https://vita-ai-health-care-taker.onrender.com/api/aws/status](https://vita-ai-health-care-taker.onrender.com/api/aws/status)
- 🧭 **In-App AWS Cloud Console**: `/aws-cloud`

---

## ☁️ Amazon Web Services (AWS) Integration

VitaCare integrates four core AWS services using the official **AWS SDK v3** in resilient dual-mode (runs **AWS Live** when credentials and resource IDs are configured, and cleanly falls back locally during zero-config development):

| # | AWS Service | Purpose | Backend Module | API Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Amazon S3** | Food image storage & presigned URLs | `2_backend/src/services/s3Service.js` | `POST /api/aws/s3/upload`, `POST /api/aws/s3/presign`, `GET /api/aws/s3/signed-url`, `GET /api/aws/s3/recent` |
| **2** | **Amazon Cognito** | User Pool authentication & JWT verification (`aws-jwt-verify`) | `2_backend/src/services/cognitoService.js` | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/cognito/confirm`, `GET /api/aws/cognito/status` |
| **3** | **Amazon Bedrock** | AI wellness assistant via unified Converse API (Claude / Nova / Llama) | `2_backend/src/services/bedrockService.js` | `POST /api/ai/coach`, `POST /api/ai/enquiry`, `POST /api/aws/bedrock/test` |
| **4** | **Amazon CloudWatch** | Request telemetry, structured logs & error tracking | `2_backend/src/services/cloudwatchService.js` | `GET /api/aws/monitoring`, `POST /api/aws/cloudwatch/test-event`, `GET /api/aws/status` |
| **5** | **AWS Lambda** | Background image processing & report generation | `2_backend/src/services/lambdaService.js`, `2_backend/lambda/*.mjs` | `GET /api/aws/lambda/status`, `POST /api/aws/lambda/test-job` |

---

## 📁 Project Structure

```
VITA-AI-Health-Care-Taker/
├── 1_frontend/      # React + Vite Web Application, UI Components & AWS Cloud Console
├── 2_backend/       # Node.js + Express REST API, AWS SDK v3 Services & AI Pipeline
├── 3_database/      # MongoDB Schemas (incl. S3 & Cognito fields) & Seed Data
└── README.md        # Comprehensive Project Documentation & Setup Guide
```

---

## 🚀 Key Features

### 1. 📸 Strict 5-Class AI Food Vision & Amazon S3 Storage
- **Strict Negative Validation**: Classifies images into `FOOD`, `PACKAGED_FOOD`, `BEVERAGE`, `NON_FOOD`, or `UNCERTAIN`. Water bottles, phones, laptops, shoes, clothes, furniture, people, and cars are strictly rejected with `"Food not detected. Please capture a clear image of your food."` Unannotated or unclear images return `UNCERTAIN` instead of guessing Rice/Dal.
- **Indian & Homemade Food Support**: Identifies multi-item plates separately (Rice, Dal, Chapati, Roti, Idli, Dosa, Upma, Poha, Pongal, Sambar, Rasam, Curd Rice, Vegetable Curry, Paneer, Eggs, Sprouts, Fruits, Nuts, Ragi Java, Millets, Boondi, Kara Boondi, Mixture, Murukku, Sev, Chivda, Khakhra, Makhana).
- **Accurate Portion Scaling & Confirmation**: Converts `grams`, `ml`, `pieces`, `cups`, `bowls`, or `servings` against NIN IFCT 2017 / USDA / nutrition-label entries, displays macros + available vitamins & minerals, and always offers **Edit Food Details** and **Confirm and Save**.
- **Cloud Object Storage**: Uploaded meal images are stored in private **Amazon S3** with presigned URLs (local fallback when awaiting credentials) and cleaned up on meal deletion.

### 2. 🔐 Amazon Cognito User Authentication
- **Managed Identity Ready**: Supports AWS Cognito User Pools (`USER_PASSWORD_AUTH`), email OTP confirmation (`/api/auth/cognito/confirm`), and cryptographic JWT verification via `aws-jwt-verify`.
- **Seamless Dual-Mode**: Automatically falls back to local `bcryptjs` + JWT when Cognito env vars are not set.

### 3. 🤖 Amazon Bedrock AI Wellness Assistant
- **Unified Converse API**: Grounds every response strictly in the user's real logged meals, lifestyle profile, and nutrition targets — never fabricating intake numbers.
- **Interactive Coach & Concierge**: Powers both the `/coach` AI Wellness Coach and global Enquiry Assistant with transparent provider badges (`Amazon Bedrock` vs fallback).

### 4. 📊 Amazon CloudWatch Monitoring & Error Tracking
- **Full-Stack Telemetry**: Tracks HTTP request volume, error rates, average latency, memory RSS, S3 uploads, and Bedrock invocations.
- **Structured Log Shipping**: Automatically creates/ships JSON log events to CloudWatch Logs (`/vitacare/backend`) and surfaces live metrics in the in-app **AWS Cloud Console** (`/aws-cloud`).

### 5. ⚡ Lifestyle Intelligence, Missed Meals & VitaCare Store
- Deep lifestyle & circadian analysis, missed-meal detection with protein rollover, curated whole-food marketplace, and flexible subscriptions.

---

## 🛠️ Architecture & Tech Stack

| Layer | Component | Technology | Description |
| :--- | :--- | :--- | :--- |
| **1. Frontend** | Client Application | React 19, Vite, TailwindCSS, Lucide Icons, React Router | Responsive web app with `/aws-cloud` console & camera/voice logging |
| **2. Backend** | API & AWS Services | Node.js, Express.js, AWS SDK v3, Google Gemini API | RESTful API integrating S3, Cognito, Bedrock & CloudWatch |
| **3. Database** | Data Persistence | MongoDB + Mongoose + Resilient Embedded Storage | Dual-mode persistence storing `s3Key`, `s3Bucket`, `cognitoSub` |
| **4. Documentation** | Project Guide | Markdown (README.md), Schema Specs | Architecture, AWS setup guide & live deployment links |

---

## 🏁 Getting Started Locally

### Prerequisites
- Node.js (v18+)
- npm
- (Optional) MongoDB & an AWS account with IAM credentials

### 0. Clone the Repository
```bash
git clone https://github.com/irfankhanpathan2802-max/VITA-AI-Health-Care-Taker.git
cd VITA-AI-Health-Care-Taker
```

---

### 1. 📱 Frontend Setup
```bash
cd 1_frontend
npm install

# Configure 1_frontend/.env
# VITE_API_URL=http://localhost:5000/api

npm run dev
```
> The frontend client will run at `http://localhost:5173`.

---

### 2. ⚙️ Backend & AWS Setup
```bash
cd ../2_backend
npm install

# Copy 2_backend/.env.example -> 2_backend/.env and configure:
# PORT=5000
# MONGODB_URI=mongodb://localhost:27017/vitacare
# JWT_SECRET=your_jwt_secret_key
#
# AWS Credentials (leave blank for local fallback mode):
# AWS_REGION=ap-south-1
# AWS_ACCESS_KEY_ID=your_aws_access_key_id
# AWS_SECRET_ACCESS_KEY=your_aws_secret_access_key
#
# 1. Amazon S3
# AWS_S3_BUCKET=your-vitacare-food-images-bucket
# AWS_S3_REGION=ap-south-1
#
# 2. Amazon Cognito
# AWS_COGNITO_REGION=ap-south-1
# AWS_COGNITO_USER_POOL_ID=ap-south-1_xxxxxxxxx
# AWS_COGNITO_CLIENT_ID=your_app_client_id
#
# 3. Amazon Bedrock
# AWS_BEDROCK_ENABLED=true
# AWS_BEDROCK_REGION=us-east-1
# AWS_BEDROCK_MODEL_ID=anthropic.claude-3-5-sonnet-20241022-v2:0
#
# 4. Amazon CloudWatch
# AWS_CLOUDWATCH_ENABLED=true
# AWS_CLOUDWATCH_REGION=ap-south-1
# AWS_CLOUDWATCH_LOG_GROUP=/vitacare/backend
#
# 5. AWS Lambda
# AWS_LAMBDA_REGION=ap-south-1
# AWS_LAMBDA_IMAGE_PROCESSOR_FN=vitacare-image-processor
# AWS_LAMBDA_REPORT_GENERATOR_FN=vitacare-report-generator

npm run dev
```
> Backend runs at `http://localhost:5000` (Health: `http://localhost:5000/api/health`, AWS Status: `http://localhost:5000/api/aws/status`).

---

### 3. 🗄️ Database Setup
- **Option A (MongoDB / Atlas)**: Set `MONGODB_URI` in `2_backend/.env` and seed data:
  ```bash
  cd ../2_backend
  npm run seed
  ```
- **Option B (Zero-Config Embedded Mode)**: Automatically activates if no MongoDB daemon is running.

See [`3_database/README.md`](./3_database/README.md) for collection schemas including S3 and Cognito metadata fields.

---

### 4. ✅ Verify AWS Integration
1. Open `http://localhost:5173/aws-cloud` (or **AWS Cloud** in the top navbar after logging in / launching Demo Mode).
2. Inspect live readiness badges (`AWS Live` vs `Fallback Ready`) for **S3**, **Cognito**, **Bedrock**, and **CloudWatch**.
3. Test uploading a food image, invoking Bedrock AI Coach, and emitting a CloudWatch telemetry log event.

> **Deployment Note (Vercel / Render)**: Because folders are ordered `1_frontend`, `2_backend`, `3_database`, ensure Vercel's **Root Directory** is set to `1_frontend` and Render's **Root Directory** is set to `2_backend` (and add the AWS environment variables in Render's Environment tab for live cloud mode).

---

## 🔒 Security & Privacy
- Zero hardcoded AWS or API secrets: all credentials live in `.env` files excluded by `.gitignore`.
- IAM least-privilege recommended: grant only `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `bedrock:InvokeModel`, and `logs:CreateLogGroup`/`CreateLogStream`/`PutLogEvents`/`GetLogEvents`.
- Password hashing with `bcryptjs`, stateless JWTs, and Amazon Cognito JWT verification via `aws-jwt-verify`.

---

## 📄 License
This project is licensed under the MIT License.
