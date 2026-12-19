import { Router } from 'express';
import { register, login, getMe, loadDemoMode, confirmCognitoAccount } from '../controllers/authController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/cognito/confirm', confirmCognitoAccount);
router.get('/me', authMiddleware, getMe);
router.post('/demo', loadDemoMode);

export default router;
