const { recordFailedSignIn } = require('../services/failedSignInService');

const OUTCOMES = { 400: 'rejected', 401: 'invalid_credentials', 429: 'rate_limited' };

function logFailedSignIn(method) {
  return (req, res, next) => {
    res.once('finish', () => {
      const outcome = OUTCOMES[res.statusCode];
      if (!outcome) return;

      recordFailedSignIn({ email: req.body?.email, ip: req.ip, method, outcome })
        .catch(() => console.error('Failed to record a failed sign-in.'));
    });
    next();
  };
}

module.exports = logFailedSignIn;
