// Load environment variables before any module reads process.env at import time.
// securityHeaders.js (and other config modules) read process.env.FRONTEND_URL
// as a module-level constant, so dotenv must run first.
require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const uploadStaticOptions = require('./config/uploadStaticOptions');
const cors = require('cors');
const helmet = require('helmet');
const { helmetConfig, corsOptions } = require('./config/securityHeaders');
const { sequelize } = require('./models');
const { errorHandler } = require('./middleware/errorHandler');

const registerRoutes = require('./routes');
const { ipBlockMiddleware, internalIpAccessCheck } = require('./middleware/rateLimiter');
const { suspiciousPathMiddleware } = require('./middleware/suspiciousPathMiddleware');
const countryBlockMiddleware = require('./middleware/countryBlockMiddleware');
const { deduplicateHeroSettings } = require('./controllers/heroSettingsController');
const { createWorkerWsServer } = require('./websocket/workerWsServer');

const app = express();

// Only accept forwarded client addresses from the configured reverse proxy.
app.set('trust proxy', process.env.TRUSTED_PROXY_CIDRS || 'loopback');

const PORT = process.env.PORT || 3000;
const isProductionEnv = () => process.env.NODE_ENV === 'production';
const shouldSyncSchema = () => !isProductionEnv() && process.env.AUTO_SYNC_SCHEMA === 'true';

// Middleware
app.use(helmet(helmetConfig));
app.use(cors(corsOptions));
// Article-by-article drafts can exceed the default JSON limit, especially in Greek.
app.post('/api/suggestions', express.json({ limit: '2mb' }));
app.patch('/api/suggestions/:id', express.json({ limit: '2mb' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Private loopback-only check used by Next.js before serving a page.
app.post('/api/internal/ip-access/check', internalIpAccessCheck);

// Serve uploaded files (avatars, location images) as static assets.
// Use __dirname so this resolves correctly regardless of working directory at start-up.
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), uploadStaticOptions));

// Block blacklisted IPs before any route runs
app.use(ipBlockMiddleware);
app.use(suspiciousPathMiddleware);
app.use(countryBlockMiddleware);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'News Application API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      articles: '/api/articles',
      locations: '/api/locations',
      polls: '/api/polls',
      civicQuestions: '/api/civic-questions'
    }
  });
});

registerRoutes(app);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

// Error handling middleware (must be last)
app.use(errorHandler);

// Database sync and server start
const startServer = async () => {
  try {
    require('./config/validateProductionConfig').validateProductionConfig();
    // Test database connection
    await sequelize.authenticate();
    console.log('Database connection established successfully.');

    if (shouldSyncSchema()) {
      // Explicitly opt in to model sync for disposable local databases.
      await sequelize.sync({ alter: true });
      console.log('Database models synchronized.');
      
      // Apply column comments separately to avoid Sequelize bug #17894
      // (ENUM + comment causes invalid USING clause in COMMENT statement)
      try {
        await sequelize.query(`
          COMMENT ON COLUMN "${sequelize.models.Location.tableName}"."type" IS 'Hierarchical level of the location';
        `);
        await sequelize.query(`
          COMMENT ON COLUMN "${sequelize.models.LocationLink.tableName}"."entity_type" IS 'Type of entity linked to location';
        `);
        console.log('Column comments applied successfully.');
      } catch (error) {
        // Ignore errors if columns don't exist yet (first run)
        if (error?.message && !error.message.includes('does not exist')) {
          console.warn('Warning: Could not apply column comments:', error.message);
        }
      }
    } else if (isProductionEnv()) {
      console.log('Skipping Sequelize sync in production. Run migrations before starting the server.');
    } else {
      console.log('Skipping Sequelize sync. Set AUTO_SYNC_SCHEMA=true only for disposable local databases.');
    }

    try {
      await deduplicateHeroSettings();
    } catch (error) {
      console.warn('Warning: Failed to deduplicate hero settings:', error.message);
    }

    // Start server
    const server = http.createServer(app);
    createWorkerWsServer(server);

    server.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    });

    // Start background jobs
    const { startNotificationCleanupJob } = require('./jobs/notificationCleanup');
    const { startNewsletterCampaignScheduler } = require('./jobs/newsletterCampaignScheduler');
    const { startProposalDigestScheduler } = require('./jobs/proposalDigestScheduler');
    const { startOnboardingFollowupScheduler } = require('./jobs/onboardingFollowupScheduler');
    const { startFailedSignInCleanup } = require('./services/failedSignInService');
    const { startProductAnalyticsCleanup } = require('./services/productAnalytics');
    startNotificationCleanupJob();
    require('./jobs/tiktokCoverScheduler').startTikTokCoverScheduler();
    startNewsletterCampaignScheduler();
    startProposalDigestScheduler();
    startOnboardingFollowupScheduler();
    startFailedSignInCleanup();
    startProductAnalyticsCleanup();
    require('./jobs/guestVoteCleanup').startGuestVoteCleanup();
  } catch (error) {
    console.error('Unable to start server:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = app;
module.exports.startServer = startServer;
module.exports.shouldSyncSchema = shouldSyncSchema;
