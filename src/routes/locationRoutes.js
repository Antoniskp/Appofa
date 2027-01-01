const verifiedEmail = require('../middleware/verifiedEmail');
const express = require('express');
const router = express.Router();
const locationController = require('../controllers/locationController');
const improvements = require('../controllers/locationImprovementController');
const projects = require('../controllers/municipalProjectController');
const locationSectionController = require('../controllers/locationSectionController');
const locationRoleController = require('../controllers/locationRoleController');
const locationPlatformRoleController = require('../controllers/locationPlatformRoleController');
const regionalAdminController = require('../controllers/regionalAdminController');
const locationElectionController = require('../controllers/locationElectionController');
const electoralDistrictController = require('../controllers/electoralDistrictController');
const authMiddleware = require('../middleware/auth');
const optionalAuthMiddleware = require('../middleware/optionalAuth');
const checkRole = require('../middleware/checkRole');
const { apiLimiter, uploadLimiter, createLimiter } = require('../middleware/rateLimiter');
const { locationImageUpload } = require('../middleware/upload');
const csrfProtection = require('../middleware/csrfProtection');
const { REGIONAL_ADMIN, canManage } = require('../services/locationManagementPermissions');

// A new place belongs to its parent's territory. Root creation is admin-only.
async function requireTerritory(req, res, next) {
  const locationId = req.params.id ?? req.body?.parent_id;
  if (req.user.role === 'admin' || (Number.isSafeInteger(Number(locationId)) && Number(locationId) > 0 &&
      await canManage(req.user, Number(locationId)))) return next();
  return res.status(403).json({ success: false, message: 'Forbidden: location outside your scope.' });
}

const sectionStaff = checkRole('admin', 'moderator', REGIONAL_ADMIN);
const regionalAdminCsrf = (req, res, next) => req.user.role === REGIONAL_ADMIN
  ? csrfProtection(req, res, next)
  : next();

// Public routes
router.get('/:locationId/projects', optionalAuthMiddleware, apiLimiter, projects.read);
router.get('/:locationId/projects/:id', optionalAuthMiddleware, apiLimiter, projects.read);
router.put('/:locationId/projects/:id/vote', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, projects.vote);
router.post('/:locationId/projects', apiLimiter, authMiddleware, sectionStaff, csrfProtection, verifiedEmail, projects.save);
router.put('/:locationId/projects/:id', apiLimiter, authMiddleware, sectionStaff, csrfProtection, verifiedEmail, projects.save);
router.get('/:locationId/improvements', optionalAuthMiddleware, apiLimiter, improvements.list);
router.post('/:locationId/improvements', createLimiter, authMiddleware, csrfProtection, verifiedEmail, improvements.create);
router.patch('/:locationId/improvements/:id', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, improvements.revise);
router.patch('/:locationId/improvements/:id/review', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, improvements.review);
router.get('/', locationController.getLocations);
router.get('/municipality-centers', apiLimiter, locationController.getMunicipalityCenters);
router.get('/map-activity', apiLimiter, require('../controllers/homeMapController').list);
router.get('/cameras', apiLimiter, locationSectionController.getAllCameras);
router.put('/cameras/:sectionId/:index/status', apiLimiter, authMiddleware, locationSectionController.updateCameraStatus);

// Country request routes (must be before /:id to avoid 'requests' being treated as an ID)
router.post('/requests', apiLimiter, authMiddleware, locationController.createLocationRequest);
router.get('/requests', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), locationController.getLocationRequests);
router.put('/requests/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), locationController.updateLocationRequest);
router.get('/regional-admin', apiLimiter, authMiddleware, checkRole(REGIONAL_ADMIN), regionalAdminController.list);

// Protected routes - require authentication
router.post('/link', apiLimiter, authMiddleware, locationController.linkLocation);
router.post('/unlink', apiLimiter, authMiddleware, locationController.unlinkLocation);

router.get('/:id', locationController.getLocation);
router.get('/:id/entities', optionalAuthMiddleware, apiLimiter, locationController.getLocationEntities);
router.get('/:entity_type/:entity_id/locations', optionalAuthMiddleware, apiLimiter, locationController.getEntityLocations);

// Location sections routes
// Public: list published sections (optionalAuth so moderators can also see drafts)
router.get('/:locationId/sections', optionalAuthMiddleware, apiLimiter, locationSectionController.getSections);
// Moderator/Admin: create, update, delete, reorder
router.post('/:locationId/sections', apiLimiter, authMiddleware, sectionStaff, regionalAdminCsrf, locationSectionController.createSection);
router.put('/:locationId/sections/reorder', apiLimiter, authMiddleware, sectionStaff, regionalAdminCsrf, locationSectionController.reorderSections);
router.put('/:locationId/sections/:id', apiLimiter, authMiddleware, sectionStaff, regionalAdminCsrf, locationSectionController.updateSection);
router.delete('/:locationId/sections/:id', apiLimiter, authMiddleware, sectionStaff, regionalAdminCsrf, locationSectionController.deleteSection);

// Location roles routes
router.get('/:locationId/roles', optionalAuthMiddleware, apiLimiter, locationRoleController.getRoles);
router.put('/:locationId/roles', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, locationRoleController.upsertRoles);

// The controller enforces which assignment types and locations each role can manage.
const platformRoleStaff = checkRole('admin', 'moderator', REGIONAL_ADMIN);
router.get('/:locationId/platform-roles', apiLimiter, authMiddleware, platformRoleStaff, locationPlatformRoleController.listAssignments);
router.post('/:locationId/platform-roles', apiLimiter, authMiddleware, platformRoleStaff, csrfProtection, locationPlatformRoleController.addAssignment);
router.delete('/:locationId/platform-roles/:assignmentId', apiLimiter, authMiddleware, platformRoleStaff, csrfProtection, locationPlatformRoleController.removeAssignment);
router.get('/:locationId/elections', optionalAuthMiddleware, apiLimiter, locationElectionController.getElections);
router.post('/:locationId/elections/:roleKey/vote', apiLimiter, authMiddleware, csrfProtection, verifiedEmail, locationElectionController.castVote);
router.delete('/:locationId/elections/:roleKey/vote', apiLimiter, authMiddleware, csrfProtection, locationElectionController.removeVote);

// Electoral district mapping routes
// Public: read mappings
router.get('/:id/electoral-districts', apiLimiter, electoralDistrictController.getMunicipalityDistricts);
router.get('/:id/municipalities', apiLimiter, electoralDistrictController.getDistrictMunicipalities);
// Admin/Moderator: manage mappings
router.post('/:id/electoral-districts', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, requireTerritory, electoralDistrictController.addMapping);
router.delete('/:id/electoral-districts/:mappingId', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), csrfProtection, requireTerritory, electoralDistrictController.removeMapping);

// Admin/Moderator only routes
router.post('/', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), requireTerritory, locationController.createLocation);
router.put('/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), locationController.updateLocation);
router.delete('/:id', apiLimiter, authMiddleware, checkRole('admin', 'moderator'), locationController.deleteLocation);

// Location image upload (admin/moderator only) — overwrites previous image
router.post('/:id/image', uploadLimiter, authMiddleware, checkRole('admin', 'moderator'), requireTerritory, csrfProtection, (req, res, next) => {
  locationImageUpload.single('image')(req, res, (err) => {
    if (!err) return next();
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : (err.status || 400);
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File too large. Maximum size is 10 MB.' : err.message;
    return res.status(status).json({ success: false, message });
  });
}, locationController.uploadLocationImage);

module.exports = router;
