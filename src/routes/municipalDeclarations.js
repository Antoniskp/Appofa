const { logFailure } = require('../utils/logFailure');
const router = require('express').Router();
const { apiLimiter } = require('../middleware/rateLimiter');
const auth = require('../middleware/auth');
const csrf = require('../middleware/csrfProtection');
const checkRole = require('../middleware/checkRole');
const declarations = require('../services/municipalDeclarations');
const { ServiceError } = require('../services/userService');

const reviewers = checkRole('admin', 'moderator');
const handle = operation => async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const data = await operation(req);
    return res.json({ success: true, data });
  } catch (error) {
    if (error instanceof ServiceError) return res.status(error.status).json({ success: false, message: error.message });
    logFailure('Municipal declaration operation failed', error);
    return res.status(500).json({ success: false, message: 'Η ενέργεια δεν ολοκληρώθηκε.' });
  }
};

router.use(apiLimiter, auth);
router.get('/', handle(req => declarations.mine(req.user.id)));
router.post('/', csrf, handle(req => declarations.submit(req.user.id, req.body || {})));
router.get('/reviews', reviewers, handle(req => declarations.queue(req.user.id, req.query)));
router.post('/reviews/:id', reviewers, csrf, handle(req => declarations.review(req.user.id, Number(req.params.id), req.body || {})));

module.exports = router;
