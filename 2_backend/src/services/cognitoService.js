import crypto from 'crypto';
import {
  CognitoIdentityProviderClient,
  SignUpCommand,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  GetUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { AWS_SERVICE_CONFIG, getAwsClientConfig } from '../config/aws.js';
import { logEvent, logError } from './cloudwatchService.js';

let cognitoClient = null;
let idTokenVerifier = null;
let accessTokenVerifier = null;

const getClient = () => {
  if (!cognitoClient && AWS_SERVICE_CONFIG.cognito.enabled) {
    cognitoClient = new CognitoIdentityProviderClient(
      getAwsClientConfig(AWS_SERVICE_CONFIG.cognito.region)
    );
  }
  return cognitoClient;
};

const getVerifiers = () => {
  if (!AWS_SERVICE_CONFIG.cognito.enabled) return null;

  if (!idTokenVerifier) {
    idTokenVerifier = CognitoJwtVerifier.create({
      userPoolId: AWS_SERVICE_CONFIG.cognito.userPoolId,
      tokenUse: 'id',
      clientId: AWS_SERVICE_CONFIG.cognito.clientId,
    });
  }
  if (!accessTokenVerifier) {
    accessTokenVerifier = CognitoJwtVerifier.create({
      userPoolId: AWS_SERVICE_CONFIG.cognito.userPoolId,
      tokenUse: 'access',
      clientId: AWS_SERVICE_CONFIG.cognito.clientId,
    });
  }

  return { idTokenVerifier, accessTokenVerifier };
};

const computeSecretHash = (username) => {
  const clientSecret = AWS_SERVICE_CONFIG.cognito.clientSecret;
  if (!clientSecret) return undefined;

  return crypto
    .createHmac('sha256', clientSecret)
    .update(`${username}${AWS_SERVICE_CONFIG.cognito.clientId}`)
    .digest('base64');
};

const formatPhoneE164 = (phone = '') => {
  const cleaned = String(phone).replace(/[^0-9+]/g, '');
  if (!cleaned) return undefined;
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10) return `+91${cleaned}`;
  return `+${cleaned}`;
};

export const isCognitoConfigured = () => AWS_SERVICE_CONFIG.cognito.enabled;

/**
 * Register a new user in Amazon Cognito User Pool.
 */
export const signUpWithCognito = async ({ email, password, fullName, mobileNumber }) => {
  if (!isCognitoConfigured()) {
    return { enabled: false, mode: 'local-fallback' };
  }

  const client = getClient();
  const username = email.toLowerCase().trim();
  const secretHash = computeSecretHash(username);
  const formattedPhone = formatPhoneE164(mobileNumber);

  const userAttributes = [
    { Name: 'email', Value: username },
    { Name: 'name', Value: fullName.trim() },
  ];
  if (formattedPhone) {
    userAttributes.push({ Name: 'phone_number', Value: formattedPhone });
  }

  try {
    const res = await client.send(
      new SignUpCommand({
        ClientId: AWS_SERVICE_CONFIG.cognito.clientId,
        Username: username,
        Password: password,
        UserAttributes: userAttributes,
        ...(secretHash ? { SecretHash: secretHash } : {}),
      })
    );

    logEvent('INFO', 'cognito', `User registered in Amazon Cognito (${username})`, {
      userSub: res.UserSub,
      userConfirmed: res.UserConfirmed,
    });

    return {
      enabled: true,
      mode: 'aws-live',
      userSub: res.UserSub,
      userConfirmed: Boolean(res.UserConfirmed),
      codeDeliveryDetails: res.CodeDeliveryDetails || null,
    };
  } catch (err) {
    logError('cognito', `Cognito SignUp failed for ${username}`, err);
    throw err;
  }
};

/**
 * Confirm a Cognito user registration with an OTP verification code.
 */
export const confirmCognitoSignUp = async ({ email, confirmationCode }) => {
  if (!isCognitoConfigured()) {
    return {
      enabled: false,
      mode: 'local-fallback',
      message: 'Amazon Cognito is not configured on this server.',
    };
  }

  const client = getClient();
  const username = email.toLowerCase().trim();
  const secretHash = computeSecretHash(username);

  try {
    await client.send(
      new ConfirmSignUpCommand({
        ClientId: AWS_SERVICE_CONFIG.cognito.clientId,
        Username: username,
        ConfirmationCode: String(confirmationCode).trim(),
        ...(secretHash ? { SecretHash: secretHash } : {}),
      })
    );

    logEvent('INFO', 'cognito', `User confirmed in Amazon Cognito (${username})`);
    return { enabled: true, mode: 'aws-live', confirmed: true };
  } catch (err) {
    logError('cognito', `Cognito confirmation failed for ${username}`, err);
    throw err;
  }
};

/**
 * Authenticate a user against Amazon Cognito User Pool (USER_PASSWORD_AUTH flow).
 */
export const signInWithCognito = async ({ email, password }) => {
  if (!isCognitoConfigured()) {
    return { enabled: false, mode: 'local-fallback' };
  }

  const client = getClient();
  const username = email.toLowerCase().trim();
  const secretHash = computeSecretHash(username);

  const authParameters = {
    USERNAME: username,
    PASSWORD: password,
    ...(secretHash ? { SECRET_HASH: secretHash } : {}),
  };

  try {
    const res = await client.send(
      new InitiateAuthCommand({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: AWS_SERVICE_CONFIG.cognito.clientId,
        AuthParameters: authParameters,
      })
    );

    const authResult = res.AuthenticationResult || {};
    let cognitoSub = null;
    if (authResult.IdToken) {
      try {
        const verified = await verifyCognitoToken(authResult.IdToken);
        cognitoSub = verified?.sub || null;
      } catch {
        // Ignore if verifier unavailable
      }
    }

    logEvent('INFO', 'cognito', `User authenticated via Amazon Cognito (${username})`, {
      cognitoSub,
    });

    return {
      enabled: true,
      mode: 'aws-live',
      cognitoSub,
      idToken: authResult.IdToken || null,
      accessToken: authResult.AccessToken || null,
      refreshToken: authResult.RefreshToken || null,
      expiresIn: authResult.ExpiresIn || 3600,
    };
  } catch (err) {
    logError('cognito', `Cognito SignIn failed for ${username}`, err);
    throw err;
  }
};

/**
 * Verify a Cognito ID or Access JWT token using official aws-jwt-verify.
 */
export const verifyCognitoToken = async (token) => {
  const verifiers = getVerifiers();
  if (!verifiers || !token) return null;

  try {
    return await verifiers.idTokenVerifier.verify(token);
  } catch {
    try {
      return await verifiers.accessTokenVerifier.verify(token);
    } catch {
      return null;
    }
  }
};

/**
 * Fetch Cognito user attributes using an access token.
 */
export const getCognitoUserProfile = async (accessToken) => {
  if (!isCognitoConfigured() || !accessToken) return null;
  const client = getClient();
  const res = await client.send(new GetUserCommand({ AccessToken: accessToken }));
  const attrs = {};
  for (const a of res.UserAttributes || []) {
    attrs[a.Name] = a.Value;
  }
  return { username: res.Username, attributes: attrs };
};

export const getCognitoPublicStatus = () => ({
  configured: isCognitoConfigured(),
  mode: isCognitoConfigured() ? 'aws-live' : 'local-fallback',
  region: AWS_SERVICE_CONFIG.cognito.region,
  userPoolConfigured: Boolean(AWS_SERVICE_CONFIG.cognito.userPoolId),
  appClientConfigured: Boolean(AWS_SERVICE_CONFIG.cognito.clientId),
  authFlow: isCognitoConfigured() ? 'Cognito User Pool (USER_PASSWORD_AUTH + JWT)' : 'Local bcryptjs + JWT (Cognito-ready)',
});
