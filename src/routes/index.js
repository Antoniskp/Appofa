const express = require('express');
const authRoutes = require('./authRoutes');
const articleRoutes = require('./articleRoutes');
const adminRoutes = require('./adminRoutes');
const locationRoutes = require('./locationRoutes');
const pollRoutes = require('./pollRoutes');
const civicQuestionRoutes = require('./civicQuestionRoutes');
const bookmarkRoutes = require('./bookmarkRoutes');
const messageRoutes = require('./messageRoutes');
const statsRoutes = require('./statsRoutes');
const followRoutes = require('./followRoutes');
const tagRoutes = require('./tagRoutes');
const topicRoutes = require('./topicRoutes');
const commentRoutes = require('./commentRoutes');
const endorsementRoutes = require('./endorsementRoutes');
const suggestionRoutes = require('./suggestionRoutes');
const solutionRoutes = require('./solutionRoutes');
const linkPreviewRoutes = require('./linkPreviewRoutes');
const personRoutes = require('./personRoutes');
const personRemovalRequestRoutes = require('./personRemovalRequestRoutes');
const reportRoutes = require('./reportRoutes');
const dreamTeamRoutes = require('./dreamTeamRoutes');
const homepageRoutes = require('./homepageRoutes');
const heroSettingsRoutes = require('./heroSettingsRoutes');
const homepageSettingsRoutes = require('./homepageSettingsRoutes');
const badgeRoutes = require('./badges');
const manifestRoutes = require('./manifestRoutes');
const notificationRoutes = require('./notificationRoutes');
const geoStatsRoutes = require('./geoStatsRoutes');
const geoDetectRoutes = require('./geoDetectRoutes');
const { geoAccessPublicRoutes, geoAccessAdminRoutes } = require('./geoAccessRoutes');
const organizationRoutes = require('./organizationRoutes');
const officialPostsRoutes = require('./officialPostsRoutes');
const newsletterRoutes = require('./newsletterRoutes');
const pushRoutes = require('./pushRoutes');
const politicalAffiliationRoutes = require('./politicalAffiliationRoutes');
const mediaRoutes = require('./mediaRoutes');
const candidateRegistrationRoutes = require('./candidateRegistrationRoutes');
const onboardingEventRoutes = require('./onboardingEventRoutes');
const videoPinRoutes = require('./videoPinRoutes');

const geoRoutes = express.Router();
geoRoutes.use(geoAccessPublicRoutes);
geoRoutes.use(geoDetectRoutes);

const routes = [
  { prefix: '/api/laws', router: require('./legalLibraryRoutes') },
  { prefix: '/api/positions', router: require('./positionRoutes') },
  { prefix: '/api/issue-follows', router: require('./issueFollowRoutes') },
  { prefix: '/api/calendar', router: require('./calendarRoutes') },
  { prefix: '/api/auth', router: authRoutes },
  { prefix: '/api/articles', router: articleRoutes },
  { prefix: '/api/admin', router: adminRoutes },
  { prefix: '/api/locations', router: locationRoutes },
  { prefix: '/api/polls', router: pollRoutes },
  { prefix: '/api/curriculum', router: require('./curriculumRoutes') },
  { prefix: '/api/civic-questions', router: civicQuestionRoutes },
  { prefix: '/api/founding-initiative', router: require('./foundingInitiativeRoutes') },
  { prefix: '/api/bookmarks', router: bookmarkRoutes },
  { prefix: '/api/messages', router: messageRoutes },
  { prefix: '/api/feedback', router: require('./platformFeedbackRoutes') },
  { prefix: '/api/stats', router: statsRoutes },
  { prefix: '/api/users', router: followRoutes },
  { prefix: '/api/tags', router: tagRoutes },
  { prefix: '/api/topics', router: topicRoutes },
  { prefix: '/api/comments', router: commentRoutes },
  { prefix: '/api/endorsements', router: endorsementRoutes },
  { prefix: '/api/suggestions', router: suggestionRoutes },
  { prefix: '/api/borrowers', router: require('./borrowerRoutes') },
  { prefix: '/api/solutions', router: solutionRoutes },
  { prefix: '/api/link-preview', router: linkPreviewRoutes },
  { prefix: '/api/persons', router: personRoutes },
  { prefix: '/api/competitions', router: require('./competitionRoutes') },
  // Backward-compat alias — kept until all clients migrate to /api/persons
  { prefix: '/api/candidates', router: personRoutes },
  { prefix: '/api/person-removal-requests', router: personRemovalRequestRoutes },
  { prefix: '/api/reports', router: reportRoutes },
  { prefix: '/api/dream-team', router: dreamTeamRoutes },
  { prefix: '/api/homepage', router: homepageRoutes },
  { prefix: '/api/hero-settings', router: heroSettingsRoutes },
  { prefix: '/api/homepage-settings', router: homepageSettingsRoutes },
  { prefix: '/api/badges', router: badgeRoutes },
  { prefix: '/api/manifests', router: manifestRoutes },
  { prefix: '/api/notifications', router: notificationRoutes },
  { prefix: '/api/admin/geo-stats', router: geoStatsRoutes },
  { prefix: '/api/admin/geo-access', router: geoAccessAdminRoutes },
  { prefix: '/api/geo', router: geoRoutes },
  { prefix: '/api/electoral-districts', router: require('./electoralMapRoutes') },
  { prefix: '/api/organizations', router: organizationRoutes },
  { prefix: '/api/official-posts', router: officialPostsRoutes },
  { prefix: '/api/newsletter', router: newsletterRoutes },
  { prefix: '/api/push', router: pushRoutes },
  { prefix: '/api/media', router: mediaRoutes },
  { prefix: '/api/candidate-registrations', router: candidateRegistrationRoutes },
  { prefix: '/api/users/:id/political-affiliations', router: politicalAffiliationRoutes },
  { prefix: '/api/onboarding', router: onboardingEventRoutes },
  { prefix: '/api/video-pins', router: videoPinRoutes },
  { prefix: '/api/tiktok-creators', router: require('./tiktokCreatorRoutes') },
];

function registerRoutes(app) {
  routes.forEach(({ prefix, router }) => app.use(prefix, router));
}

module.exports = registerRoutes;
