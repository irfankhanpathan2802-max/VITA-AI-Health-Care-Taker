import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, Profile, Lifestyle, NutritionTarget, Reminder, Meal, Product } from '../models/index.js';
import { calculateNutritionTargets } from '../services/nutritionEngine.js';
import { getDefaultReminders } from '../services/reminderService.js';
import {
  isCognitoConfigured,
  signUpWithCognito,
  confirmCognitoSignUp,
  signInWithCognito,
} from '../services/cognitoService.js';
import { logEvent, logError } from '../services/cloudwatchService.js';

const generateToken = (id) => {
  const secret = process.env.JWT_SECRET || 'vitacare_super_secret_jwt_key_2026_production';
  return jwt.sign({ id }, secret, { expiresIn: '30d' });
};

export const register = async (req, res) => {
  try {
    const { fullName, email, mobileNumber, password, confirmPassword } = req.body;

    if (!fullName || !email || !mobileNumber || !password) {
      return res.status(400).json({ success: false, message: 'All registration fields are required.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
    }

    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match.' });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists. Please log in.' });
    }

    // Optional Amazon Cognito User Pool registration when configured
    let cognitoSub = null;
    let authProvider = 'local-jwt';
    let cognitoConfirmationRequired = false;
    if (isCognitoConfigured()) {
      try {
        const cogRes = await signUpWithCognito({
          email,
          password,
          fullName,
          mobileNumber,
        });
        if (cogRes.enabled) {
          cognitoSub = cogRes.userSub || null;
          authProvider = 'cognito';
          cognitoConfirmationRequired = !cogRes.userConfirmed;
        }
      } catch (cogErr) {
        if (cogErr.name === 'UsernameExistsException') {
          return res.status(400).json({ success: false, message: 'An account with this email already exists in Amazon Cognito.' });
        }
        return res.status(400).json({ success: false, message: cogErr.message || 'Amazon Cognito registration failed.' });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = await User.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      mobileNumber: mobileNumber.trim(),
      password: hashedPassword,
      role: 'user',
      isOnboarded: false,
      cognitoSub,
      authProvider,
    });

    const token = generateToken(user._id);

    logEvent('INFO', 'auth', `New user registered (${authProvider})`, {
      userId: user._id?.toString(),
      authProvider,
      cognitoLinked: Boolean(cognitoSub),
    });

    return res.status(201).json({
      success: true,
      message: cognitoConfirmationRequired
        ? 'Account created in Amazon Cognito! Please confirm the verification code sent to your email.'
        : 'Account created successfully! Welcome to VitaCare.',
      token,
      authProvider,
      cognitoConfirmationRequired,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        mobileNumber: user.mobileNumber,
        role: user.role,
        isOnboarded: user.isOnboarded,
        authProvider: user.authProvider || 'local-jwt',
        cognitoLinked: Boolean(user.cognitoSub),
      },
    });
  } catch (error) {
    logError('auth', 'Registration error', error);
    console.error('Registration error:', error);
    return res.status(500).json({ success: false, message: 'We could not complete your registration. Please try again.' });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide both email and password.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid email or password.' });
    }

    // Attempt Amazon Cognito authentication when configured and user is linked
    let authProvider = user.authProvider || 'local-jwt';
    let cognitoTokens = null;
    if (isCognitoConfigured() && (user.cognitoSub || user.authProvider === 'cognito')) {
      try {
        const cogAuth = await signInWithCognito({ email, password });
        if (cogAuth.enabled && cogAuth.idToken) {
          authProvider = 'cognito';
          cognitoTokens = {
            idToken: cogAuth.idToken,
            accessToken: cogAuth.accessToken,
            expiresIn: cogAuth.expiresIn,
          };
        }
      } catch (cogErr) {
        if (cogErr.name === 'UserNotConfirmedException') {
          return res.status(403).json({
            success: false,
            requiresConfirmation: true,
            message: 'Please confirm your Amazon Cognito email verification code before logging in.',
          });
        }
        return res.status(400).json({ success: false, message: 'Invalid email or password.' });
      }
    } else {
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Invalid email or password.' });
      }
    }

    const token = cognitoTokens?.idToken || generateToken(user._id);

    logEvent('INFO', 'auth', `User logged in (${authProvider})`, {
      userId: user._id?.toString(),
      authProvider,
    });

    return res.json({
      success: true,
      message: `Welcome back, ${user.fullName}!`,
      token,
      authProvider,
      ...(cognitoTokens ? { cognitoTokens } : {}),
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        mobileNumber: user.mobileNumber,
        role: user.role,
        isOnboarded: user.isOnboarded,
        isDemoUser: user.isDemoUser || false,
        authProvider,
        cognitoLinked: Boolean(user.cognitoSub),
      },
    });
  } catch (error) {
    logError('auth', 'Login error', error);
    console.error('Login error:', error);
    return res.status(500).json({ success: false, message: 'We could not log you in. Please check your connection and try again.' });
  }
};

export const getMe = async (req, res) => {
  try {
    const user = req.user;
    return res.json({
      success: true,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        mobileNumber: user.mobileNumber,
        role: user.role,
        isOnboarded: user.isOnboarded,
        isDemoUser: user.isDemoUser || false,
        authProvider: req.authProvider || user.authProvider || 'local-jwt',
        cognitoLinked: Boolean(user.cognitoSub),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error fetching account profile.' });
  }
};

export const confirmCognitoAccount = async (req, res) => {
  try {
    const { email, confirmationCode } = req.body;
    if (!email || !confirmationCode) {
      return res.status(400).json({ success: false, message: 'Email and verification code are required.' });
    }
    const result = await confirmCognitoSignUp({ email, confirmationCode });
    if (!result.enabled) {
      return res.status(400).json({ success: false, message: result.message });
    }
    return res.json({
      success: true,
      message: 'Account verified in Amazon Cognito! You can now log in.',
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Verification failed.' });
  }
};

export const loadDemoMode = async (req, res) => {
  try {
    // Check or create demo user
    let demoUser = await User.findOne({ email: 'demo@vitacare.ai' });
    if (!demoUser) {
      demoUser = await User.create({
        fullName: 'Rahul Sharma',
        email: 'demo@vitacare.ai',
        mobileNumber: '+91 98765 43210',
        password: 'demo_password_hash',
        role: 'user',
        isOnboarded: true,
        isDemoUser: true,
      });
    }

    // Set up demo profile
    await Profile.findOneAndUpdate(
      { userId: demoUser._id },
      {
        userId: demoUser._id,
        name: 'Rahul Sharma',
        age: 29,
        gender: 'Male',
        heightCm: 175,
        weightKg: 72,
        goals: ['Improve protein intake', 'Better nutrition awareness', 'Better hydration habits'],
        healthConditions: ['None reported'],
        medications: ['None reported'],
      },
      { upsert: true, new: true }
    );

    // Set up demo lifestyle
    await Lifestyle.findOneAndUpdate(
      { userId: demoUser._id },
      {
        userId: demoUser._id,
        workType: 'Desk job',
        workActivity: 'Mostly sitting',
        sittingDurationHours: 8,
        standingDurationHours: 2,
        screenTimeHours: 8,
        exerciseLevel: 'Lightly active',
        dailySteps: 5400,
        sleepTime: '23:30',
        wakeUpTime: '07:00',
        sleepDurationHours: 7.5,
        sleepConsistency: 'Mostly consistent',
        mealRoutine: {
          breakfastTime: '09:00',
          lunchTime: '13:30',
          snackTime: '17:00',
          dinnerTime: '20:30',
        },
        dietPreference: 'Vegetarian',
        foodPreferences: ['Ragi', 'Dal', 'Paneer', 'Sprouts', 'Fruits'],
        foodsDisliked: ['Bitter Gourd'],
        allergies: ['None'],
      },
      { upsert: true, new: true }
    );

    // Compute targets
    const targets = calculateNutritionTargets(
      { age: 29, gender: 'Male', heightCm: 175, weightKg: 72, goals: ['Improve protein intake'] },
      { exerciseLevel: 'Lightly active', sittingDurationHours: 8 }
    );

    await NutritionTarget.findOneAndUpdate(
      { userId: demoUser._id },
      { userId: demoUser._id, ...targets },
      { upsert: true, new: true }
    );

    // Ensure default reminders
    const reminders = getDefaultReminders(demoUser._id);
    for (const r of reminders) {
      await Reminder.findOneAndUpdate(
        { userId: demoUser._id, type: r.type },
        r,
        { upsert: true }
      );
    }

    const token = generateToken(demoUser._id);

    return res.json({
      success: true,
      message: 'Demo Mode loaded successfully. You can now explore all VitaCare features.',
      token,
      user: {
        id: demoUser._id,
        fullName: demoUser.fullName,
        email: demoUser.email,
        mobileNumber: demoUser.mobileNumber,
        role: demoUser.role,
        isOnboarded: true,
        isDemoUser: true,
      },
    });
  } catch (error) {
    console.error('Demo mode error:', error);
    return res.status(500).json({ success: false, message: 'Error loading Demo Mode.' });
  }
};
