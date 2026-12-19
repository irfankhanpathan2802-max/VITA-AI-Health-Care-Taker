import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
import { isCognitoConfigured, verifyCognitoToken } from '../services/cognitoService.js';

export const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
    }

    const token = authHeader.split(' ')[1];

    // Support demo mode token
    if (token === 'demo-token') {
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
          authProvider: 'local-jwt',
        });
      }
      req.user = demoUser;
      req.authProvider = 'demo';
      return next();
    }

    // 1. Try Amazon Cognito JWT verification when configured
    if (isCognitoConfigured()) {
      const cognitoPayload = await verifyCognitoToken(token);
      if (cognitoPayload?.sub) {
        let user = await User.findOne({ cognitoSub: cognitoPayload.sub });
        if (!user && cognitoPayload.email) {
          user = await User.findOne({ email: String(cognitoPayload.email).toLowerCase().trim() });
        }
        if (user) {
          req.user = user;
          req.authProvider = 'cognito';
          return next();
        }
      }
    }

    // 2. Fallback / standard VitaCare JWT verification
    const secret = process.env.JWT_SECRET || 'vitacare_super_secret_jwt_key_2026_production';
    const decoded = jwt.verify(token, secret);

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found. Please log in again.' });
    }

    req.user = user;
    req.authProvider = user.authProvider || 'local-jwt';
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Session expired or invalid token. Please log in again.' });
  }
};

export const adminMiddleware = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Admin access required.' });
  }
  next();
};
