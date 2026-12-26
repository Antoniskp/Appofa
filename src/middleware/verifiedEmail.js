function verifiedEmail(req, res, next) {
  if (req.user?.emailVerified === true) return next();
  return res.status(403).json({
    success: false,
    code: 'EMAIL_VERIFICATION_REQUIRED',
    message: 'Επιβεβαιώστε το email σας πριν δημοσιεύσετε ή ψηφίσετε.',
  });
}

// Only polls explicitly support guest votes.
verifiedEmail.orGuest = (req, res, next) => req.user ? verifiedEmail(req, res, next) : next();
module.exports = verifiedEmail;
