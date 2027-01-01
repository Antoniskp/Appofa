const { logFailure } = require('../utils/logFailure');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize, User } = require('../models');
const { PROFILE_VISIBILITY, isValidProfileVisibility } = require('../utils/profileVisibility');
const { getJwtExpiresIn } = require('../config/session');
const { sendMail } = require('./mailService');
const newsletterService = require('./newsletterService');
const { notifyNewRegistration, notifyRegistrationArea } = require('./notificationService');
const {
  normalizeRequiredText,
  normalizeOptionalText,
  normalizeEmail,
  normalizePassword
} = require('../utils/validators');
require('dotenv').config();

const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 50;
const PASSWORD_MIN_LENGTH = 8;
const NAME_MAX_LENGTH = 100;
const PASSWORD_RESET_DEFAULT_TTL_MINUTES = 60;
const PASSWORD_RESET_TOKEN_BYTES = 32;
const PASSWORD_RESET_GENERIC_SUCCESS_MESSAGE = 'If an account with that email exists, a password reset link has been sent.';
const PASSWORD_RESET_EMAIL_SUBJECT = 'Appofasi password reset request';
const EMAIL_VERIF_DEFAULT_TTL_HOURS = 24;
const EMAIL_VERIF_TOKEN_BYTES = 32;
const SUPPORTED_LOCALES = ['el', 'en', 'ro'];
const verificationCopy = {
  el: { subject: 'Επιβεβαίωσε το email σου για το Appofasi', welcome: 'Καλώς ήρθες στο Appofasi', intro: 'Επιβεβαίωσε τη διεύθυνση email σου για να συνεχίσεις.', action: 'Επιβεβαίωση email', expiry: 'Ο σύνδεσμος ισχύει για 24 ώρες.', next: 'Δες τα θέματα της περιοχής σου και ξεκίνα να συμμετέχεις.', fallback: 'Αν το κουμπί δεν λειτουργεί, άνοιξε αυτόν τον σύνδεσμο:', ignore: 'Αν δεν δημιούργησες εσύ αυτόν τον λογαριασμό, αγνόησε αυτό το email.' },
  en: { subject: 'Verify your Appofasi email address', welcome: 'Welcome to Appofasi', intro: 'Verify your email address to continue.', action: 'Verify email', expiry: 'This link is valid for 24 hours.', next: 'Explore topics in your area and start taking part.', fallback: 'If the button does not work, open this link:', ignore: 'If you did not create this account, you can ignore this email.' },
  ro: { subject: 'Confirmă adresa de e-mail pentru Appofasi', welcome: 'Bun venit pe Appofasi', intro: 'Confirmă adresa de e-mail pentru a continua.', action: 'Confirmă e-mailul', expiry: 'Linkul este valabil timp de 24 de ore.', next: 'Descoperă subiecte din zona ta și începe să participi.', fallback: 'Dacă butonul nu funcționează, deschide acest link:', ignore: 'Dacă nu ai creat acest cont, poți ignora acest e-mail.' },
};
const normalizeLocale = (locale) => SUPPORTED_LOCALES.includes(String(locale || '').toLowerCase()) ? String(locale).toLowerCase() : 'el';

const generateSignupUsername = () => `citizen-${crypto.randomBytes(12).toString('hex')}`;

const findUserByEmail = (email) => User.findOne({
  where: sequelize.where(sequelize.fn('lower', sequelize.col('email')), email),
});

class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = 'ServiceError';
  }
}

function generateToken(user) {
  if (user.disabledAt) throw new ServiceError(401, 'Account unavailable.');
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be configured');
  }
  return jwt.sign(
    {
      id: user.id,
      sessionVersion: user.sessionVersion ?? '0',
      username: user.username,
      email: user.email,
      role: user.role,
      isVerified: Boolean(user.isVerified),
      emailVerified: Boolean(user.emailVerified)
    },
    process.env.JWT_SECRET,
    { expiresIn: getJwtExpiresIn() }
  );
}

const getPasswordResetTtlMinutes = () => {
  const raw = Number.parseInt(process.env.PASSWORD_RESET_TOKEN_TTL_MINUTES || '', 10);
  return Number.isInteger(raw) && raw > 0 ? raw : PASSWORD_RESET_DEFAULT_TTL_MINUTES;
};

const getFrontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:3001').replace(/\/+$/, '');

const getResetTokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const getEmailVerifTokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const sendPasswordResetEmail = async (email, token, expiresInMinutes) => {
  const frontendUrl = getFrontendUrl();
  const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;
  const safeResetUrl = escapeHtml(resetUrl);

  await sendMail({
    to: email,
    subject: PASSWORD_RESET_EMAIL_SUBJECT,
    text: [
      'You requested a password reset for your Appofasi account.',
      '',
      `Reset your password using this link (valid for ${expiresInMinutes} minutes):`,
      resetUrl,
      '',
      'If you did not request this, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <p>You requested a password reset for your Appofasi account.</p>
      <p><strong>This link expires in ${expiresInMinutes} minutes.</strong></p>
      <p>
        Click here to reset your password:<br />
        <a href="${safeResetUrl}">${safeResetUrl}</a>
      </p>
      <p>If the button/link does not work, copy and paste this URL in your browser:</p>
      <p>${safeResetUrl}</p>
      <p>If you did not request this, you can safely ignore this email.</p>
    `,
  });
};

const sendVerificationEmail = async (email, token, locale = 'el') => {
  const copy = verificationCopy[normalizeLocale(locale)];
  const frontendUrl = getFrontendUrl();
  const verificationUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const safeVerificationUrl = escapeHtml(verificationUrl);

  await sendMail({
    to: email,
    subject: copy.subject,
    text: [
      copy.welcome,
      '',
      copy.intro,
      copy.expiry,
      verificationUrl,
      '',
      copy.next,
      '',
      copy.ignore,
    ].join('\n'),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033;max-width:600px;margin:auto">
      <h1 style="font-size:24px">${copy.welcome}</h1>
      <p>${copy.intro}</p>
      <p><a href="${safeVerificationUrl}" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${copy.action}</a></p>
      <p>${copy.expiry}</p>
      <p>${copy.next}</p>
      <p>${copy.fallback}</p>
      <p>${safeVerificationUrl}</p>
      <p>${copy.ignore}</p>
      </div>
    `,
  });
};

async function createRegisteredUser(values) {
  const user = await User.create({
    ...values, registrationAreaPending: true, termsAcceptedAt: new Date(), termsVersion: '2027-01',
  });
  await notifyNewRegistration(user);
  await notifyRegistrationArea(user);
  return user;
}

async function registerUser({
  username,
  email,
  password,
  firstNameNative,
  lastNameNative,
  nationality,
  profileVisibility,
  isDiaspora,
  residenceCountryCode,
  homeLocationId,
  newsletterOptIn,
  locale
}) {
  // Do not derive public handles from email addresses or require one during signup.
  const generatedUsername = username == null || username === ''
    ? generateSignupUsername()
    : username;
  const usernameResult = normalizeRequiredText(generatedUsername, 'Username', USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH);
  if (usernameResult.error) throw new ServiceError(400, usernameResult.error);

  const emailResult = normalizeEmail(email);
  if (emailResult.error) throw new ServiceError(400, emailResult.error);

  const passwordResult = normalizePassword(password, 'Password', PASSWORD_MIN_LENGTH);
  if (passwordResult.error) throw new ServiceError(400, passwordResult.error);

  const firstNameNativeResult = normalizeOptionalText(firstNameNative, 'First name', undefined, NAME_MAX_LENGTH);
  if (firstNameNativeResult.error) throw new ServiceError(400, firstNameNativeResult.error);

  const lastNameNativeResult = normalizeOptionalText(lastNameNative, 'Last name', undefined, NAME_MAX_LENGTH);
  if (lastNameNativeResult.error) throw new ServiceError(400, lastNameNativeResult.error);

  const normalizedNationality = nationality == null || nationality === ''
    ? null
    : String(nationality).trim().toUpperCase();

  if (normalizedNationality && normalizedNationality.length > 5) {
    throw new ServiceError(400, 'Nationality code must be at most 5 characters.');
  }

  const normalizedProfileVisibility = profileVisibility == null || profileVisibility === ''
    ? PROFILE_VISIBILITY.REGISTERED
    : String(profileVisibility).trim().toLowerCase();
  if (!isValidProfileVisibility(normalizedProfileVisibility)) {
    throw new ServiceError(
      400,
      `profileVisibility must be one of: ${PROFILE_VISIBILITY.HIDDEN}, ${PROFILE_VISIBILITY.REGISTERED}, ${PROFILE_VISIBILITY.PUBLIC}.`
    );
  }

  const existingUser = await User.findOne({
    where: {
      [Op.or]: [{ email: emailResult.value }, { username: usernameResult.value }]
    }
  });

  if (existingUser) {
    throw new ServiceError(400, 'User with this email or username already exists.');
  }

  const parsedHomeLocationId = Number.parseInt(homeLocationId, 10);
  const normalizedHomeLocationId = homeLocationId == null || homeLocationId === '' || Number.isNaN(parsedHomeLocationId)
    ? null
    : parsedHomeLocationId;

  const user = await createRegisteredUser({
    username: usernameResult.value,
    email: emailResult.value,
    password: passwordResult.value,
    role: 'viewer',
    firstNameNative: firstNameNativeResult.value,
    lastNameNative: lastNameNativeResult.value,
    nationality: normalizedNationality,
    profileVisibility: normalizedProfileVisibility,
    isDiaspora: Boolean(isDiaspora),
    residenceCountryCode: residenceCountryCode ? String(residenceCountryCode).trim().toUpperCase() : null,
    homeLocationId: normalizedHomeLocationId,
    preferredLocale: normalizeLocale(locale),
  });

  if (user.email) {
    const rawToken = crypto.randomBytes(EMAIL_VERIF_TOKEN_BYTES).toString('hex');
    user.emailVerifToken = getEmailVerifTokenHash(rawToken);
    user.emailVerifExpires = new Date(Date.now() + EMAIL_VERIF_DEFAULT_TTL_HOURS * 60 * 60 * 1000);
    await user.save();

    try {
      await sendVerificationEmail(user.email, rawToken, user.preferredLocale);
    } catch (error) {
      logFailure('[registerUser] SMTP send failed:', error);
    }
  }

  // Newsletter consent is optional and independent from creating an account.
  // Keep registration successful if newsletter persistence is temporarily unavailable.
  if (newsletterOptIn === true && user.email) {
    try {
      await newsletterService.subscribePublic({ email: user.email, name: user.username, locale });
    } catch (error) {
      logFailure('[registerUser] Newsletter opt-in could not be saved:', error);
    }
  }

  const token = generateToken(user);
  return { user, token };
}

async function loginUser(email, password) {
  const emailResult = normalizeEmail(email);
  if (emailResult.error) throw new ServiceError(400, emailResult.error);

  const passwordResult = normalizeRequiredText(password, 'Password', 1);
  if (passwordResult.error) throw new ServiceError(400, passwordResult.error);

  const user = await User.findOne({ where: { email: emailResult.value } });
  if (!user || user.disabledAt) throw new ServiceError(401, 'Invalid email or password.');

  const isValidPassword = await user.comparePassword(passwordResult.value);
  if (!isValidPassword) throw new ServiceError(401, 'Invalid email or password.');

  const token = generateToken(user);
  return { user, token };
}

// Write the hash, invalidate outstanding recovery links and revoke sessions
// in the same conditional update. Bulk updates do not run instance hooks.
async function replacePassword(user, password, condition) {
  const hash = await User.hashPassword(password);
  const [changed] = await User.update({
    password: hash, sessionVersion: crypto.randomUUID(),
    resetPasswordTokenHash: null, resetPasswordExpires: null,
  }, {
    where: {
      id: user.id, disabledAt: null, sessionVersion: user.sessionVersion, ...condition,
      ...(condition.resetPasswordTokenHash && { resetPasswordExpires: { [Op.gt]: new Date() } }),
    },
  });
  return changed === 1;
}

async function changePassword(userId, currentPassword, newPassword) {
  const currentPasswordResult = normalizeRequiredText(currentPassword, 'Current password', 1);
  if (currentPasswordResult.error) throw new ServiceError(400, currentPasswordResult.error);

  const newPasswordResult = normalizePassword(newPassword, 'New password', PASSWORD_MIN_LENGTH);
  if (newPasswordResult.error) throw new ServiceError(400, newPasswordResult.error);

  const user = await User.findByPk(userId);
  if (!user) throw new ServiceError(404, 'User not found.');

  const isValidPassword = await user.comparePassword(currentPasswordResult.value);
  if (!isValidPassword) throw new ServiceError(400, 'Current password is incorrect.');

  if (!await replacePassword(user, newPasswordResult.value, { password: user.password })) {
    throw new ServiceError(409, 'Account changed. Please sign in again.');
  }
}

async function setPassword(userId, newPassword) {
  const newPasswordResult = normalizePassword(newPassword, 'New password', PASSWORD_MIN_LENGTH);
  if (newPasswordResult.error) throw new ServiceError(400, newPasswordResult.error);

  const user = await User.findByPk(userId);
  if (!user) throw new ServiceError(404, 'User not found.');
  if (user.password) {
    throw new ServiceError(400, 'Account already has a password. Use change password instead.');
  }

  if (!await replacePassword(user, newPasswordResult.value, { password: user.password })) {
    throw new ServiceError(409, 'Account changed. Please sign in again.');
  }
}

async function requestPasswordReset(email) {
  const emailResult = normalizeEmail(email);
  if (emailResult.error) throw new ServiceError(400, emailResult.error);

  const user = await User.findOne({ where: { email: emailResult.value } });
  if (!user || user.disabledAt) {
    return { message: PASSWORD_RESET_GENERIC_SUCCESS_MESSAGE };
  }

  const expiresInMinutes = getPasswordResetTtlMinutes();
  const rawToken = crypto.randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString('hex');
  const tokenHash = getResetTokenHash(rawToken);
  const resetPasswordExpires = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  const [issued] = await User.update({ resetPasswordTokenHash: tokenHash, resetPasswordExpires }, {
    where: { id: user.id, email: user.email, sessionVersion: user.sessionVersion, disabledAt: null },
  });
  if (!issued) return { message: PASSWORD_RESET_GENERIC_SUCCESS_MESSAGE };

  try {
    await sendPasswordResetEmail(user.email, rawToken, expiresInMinutes);
  } catch (error) {
    // SMTP send failure: log for operator visibility but do not re-throw.
    // The token is cleared so no orphaned reset entry lingers in the DB.
    // The generic success message is returned regardless to avoid leaking
    // whether the account exists or whether email delivery succeeded
    // (enumeration protection).
    logFailure('[requestPasswordReset] SMTP send failed:', error);
    await User.update({ resetPasswordTokenHash: null, resetPasswordExpires: null }, {
      where: { id: user.id, resetPasswordTokenHash: tokenHash },
    });
  }

  return { message: PASSWORD_RESET_GENERIC_SUCCESS_MESSAGE };
}

async function resetPasswordWithToken(token, newPassword) {
  const tokenResult = normalizeRequiredText(token, 'Reset token', 1);
  if (tokenResult.error) throw new ServiceError(400, tokenResult.error);

  const newPasswordResult = normalizePassword(newPassword, 'New password', PASSWORD_MIN_LENGTH);
  if (newPasswordResult.error) throw new ServiceError(400, newPasswordResult.error);

  const tokenHash = getResetTokenHash(tokenResult.value);
  const user = await User.findOne({ where: { resetPasswordTokenHash: tokenHash } });

  if (!user) {
    const error = new ServiceError(400, 'Invalid password reset token.');
    error.code = 'RESET_TOKEN_INVALID';
    throw error;
  }

  if (!user.resetPasswordExpires || user.resetPasswordExpires.getTime() <= Date.now()) {
    await User.update({ resetPasswordTokenHash: null, resetPasswordExpires: null }, {
      where: { id: user.id, resetPasswordTokenHash: tokenHash },
    });
    const error = new ServiceError(400, 'Password reset token has expired.');
    error.code = 'RESET_TOKEN_EXPIRED';
    throw error;
  }

  const changed = await replacePassword(user, newPasswordResult.value, {
    resetPasswordTokenHash: tokenHash,
  });
  if (!changed) {
    const error = new ServiceError(400, 'Invalid password reset token.');
    error.code = 'RESET_TOKEN_INVALID';
    throw error;
  }
}

async function verifyEmailWithToken(token) {
  const tokenResult = normalizeRequiredText(token, 'Email verification token', 1);
  if (tokenResult.error) throw new ServiceError(400, tokenResult.error);

  const tokenHash = getEmailVerifTokenHash(tokenResult.value);
  const user = await User.findOne({ where: { emailVerifToken: tokenHash } });

  if (!user) {
    const error = new ServiceError(400, 'Invalid email verification token.');
    error.code = 'EMAIL_VERIF_TOKEN_INVALID';
    throw error;
  }

  if (!user.emailVerifExpires || user.emailVerifExpires.getTime() <= Date.now()) {
    await User.update({ emailVerifToken: null, emailVerifExpires: null }, { where: { id: user.id, emailVerifToken: tokenHash } });
    const error = new ServiceError(400, 'Email verification token has expired.');
    error.code = 'EMAIL_VERIF_TOKEN_EXPIRED';
    throw error;
  }

  // A correction or resend can rotate the token while verification is in flight.
  const [verified] = await User.update({ emailVerified: true, emailVerifToken: null, emailVerifExpires: null }, {
    where: { id: user.id, emailVerifToken: tokenHash, emailVerifExpires: { [Op.gt]: new Date() } },
  });
  if (!verified) {
    const error = new ServiceError(400, 'Invalid email verification token.');
    error.code = 'EMAIL_VERIF_TOKEN_INVALID';
    throw error;
  }
  user.set({ emailVerified: true, emailVerifToken: null, emailVerifExpires: null });

  return { user };
}

async function resendVerificationEmail(userId, correctedEmail) {
  const user = await User.findByPk(userId);
  if (!user) throw new ServiceError(404, 'User not found.');
  if (user.emailVerified) throw new ServiceError(400, 'Email is already verified.');
  const previousEmail = user.email;
  const previousToken = user.emailVerifToken;
  if (correctedEmail !== undefined) {
    const result = normalizeEmail(correctedEmail);
    if (result.error) throw new ServiceError(400, result.error);
    if (result.value !== user.email) {
      // Only an unverified password account can correct its signup address.
      if (!user.password || user.googleId || user.githubId) {
        throw new ServiceError(400, 'This account cannot change its email during verification.');
      }
      if (await User.findOne({ where: { email: result.value, id: { [Op.ne]: user.id } } })) {
        throw new ServiceError(400, 'This email address is already in use.');
      }
      user.email = result.value;
    }
  }
  if (!user.email) throw new ServiceError(400, 'No email address on this account.');

  const rawToken = crypto.randomBytes(EMAIL_VERIF_TOKEN_BYTES).toString('hex');
  try {
    await sendVerificationEmail(user.email, rawToken, user.preferredLocale);
  } catch (error) {
    logFailure('[resendVerificationEmail] SMTP send failed:', error);
    throw new ServiceError(503, 'The verification email could not be sent. Please try again.');
  }

  const [updated] = await User.update({
    email: user.email,
    ...(user.email !== previousEmail && { resetPasswordTokenHash: null, resetPasswordExpires: null }),
    emailVerifToken: getEmailVerifTokenHash(rawToken),
    emailVerifExpires: new Date(Date.now() + EMAIL_VERIF_DEFAULT_TTL_HOURS * 60 * 60 * 1000),
  }, {
    where: { id: user.id, emailVerified: false, email: previousEmail, emailVerifToken: previousToken },
  });
  if (!updated) throw new ServiceError(409, 'The account changed. Please refresh and try again.');

  return { message: 'Verification email sent.' };
}

module.exports = {
  generateSignupUsername,
  findUserByEmail,
  ServiceError,
  generateToken,
  createRegisteredUser,
  registerUser,
  loginUser,
  changePassword,
  setPassword,
  requestPasswordReset,
  resetPasswordWithToken,
  verifyEmailWithToken,
  resendVerificationEmail,
};
