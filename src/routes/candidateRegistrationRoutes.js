const verifiedEmail = require('../middleware/verifiedEmail');
const express = require('express');
const router = express.Router();
const controller = require('../controllers/candidateRegistrationController');
const authMiddleware = require('../middleware/auth');
const optionalAuthMiddleware = require('../middleware/optionalAuth');
const csrfProtection = require('../middleware/csrfProtection');
const { apiLimiter } = require('../middleware/rateLimiter');

router.get('/', optionalAuthMiddleware, apiLimiter, controller.listRegistrations);
router.get('/mine', apiLimiter, authMiddleware, controller.listMine);
router.get('/:id', optionalAuthMiddleware, apiLimiter, controller.getRegistration);
router.post('/', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, controller.createRegistration);
router.put('/:id', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, controller.updateRegistration);
router.delete('/:id', apiLimiter, authMiddleware, csrfProtection, controller.archiveRegistration);

module.exports = router;
