const express = require('express');
const path = require('node:path');
const { apiLimiter } = require('../middleware/rateLimiter');

const router = express.Router();
const boundariesDirectory = path.join(__dirname, '..', '..', 'config', 'map-data');

router.get('/candidates', apiLimiter, require('../controllers/politicalMapController').candidates);

// Production proxies /api/* directly to Express, so this public map data must
// be available here as well as through Next's development API proxy.
router.get('/', apiLimiter, (req, res) => {
  // Resolve relative to a root so Express accepts releases under .deploy.
  res.type('application/geo+json').sendFile('electoral-districts.geojson', {
    root: boundariesDirectory,
    maxAge: '1h',
  });
});

module.exports = router;
