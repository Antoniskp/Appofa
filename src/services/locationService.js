'use strict';
const { logFailure } = require('../utils/logFailure');

const { sequelize, Location, LocationLink, LocationImprovement, Article, User, UserLocationRole, Poll, PollVote, PollAttachment, LocationRequest, MunicipalityDistrictMap, CandidateRegistration } = require('../models');
const { Op, fn, col, where, QueryTypes } = require('sequelize');
const { fetchWikipediaData } = require('../utils/wikipediaFetcher');
const { getDescendantLocationIds, getManageableLocationIdsFromAssignments } = require('../utils/locationUtils');
const { canManage } = require('./locationManagementPermissions');
const { canViewArticle, sanitizeArticle } = require('./articleService');
const { getPollAccessError, sanitizePoll } = require('./pollService');
const { PROFILE_VISIBILITY, getDiscoverableVisibilities, canViewProfile } = require('../utils/profileVisibility');

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

const generateSlug = (name, _type) => {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');
};

const isValidWikipediaUrl = (url) => {
  if (!url) return true;
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.hostname.endsWith('.wikipedia.org');
  } catch {
    return false;
  }
};

const SUPPORTED_BOUNDARY_GEOMETRY_TYPES = new Set(['Polygon', 'MultiPolygon']);

const hasValidCoordinates = (value) => {
  if (!Array.isArray(value) || value.length === 0) return false;
  if (
    value.length >= 2
    && typeof value[0] === 'number'
    && Number.isFinite(value[0])
    && typeof value[1] === 'number'
    && Number.isFinite(value[1])
  ) {
    return true;
  }
  return value.some((entry) => hasValidCoordinates(entry));
};

const validateBoundaryGeometry = (geometry) => {
  if (!geometry || typeof geometry !== 'object') return false;
  if (!SUPPORTED_BOUNDARY_GEOMETRY_TYPES.has(geometry.type)) return false;
  return hasValidCoordinates(geometry.coordinates);
};

const normalizeBoundaryGeoJson = (input) => {
  if (input === undefined) return { success: true, value: undefined };
  if (input === null || input === '') return { success: true, value: null };

  const parsed = typeof input === 'string'
    ? (() => {
      try {
        return JSON.parse(input);
      } catch {
        return null;
      }
    })()
    : input;

  if (!parsed || typeof parsed !== 'object') {
    return { success: false, message: 'Invalid boundary GeoJSON: expected a JSON object.' };
  }

  if (parsed.type === 'FeatureCollection') {
    if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
      return { success: false, message: 'Invalid boundary GeoJSON: FeatureCollection must include at least one Feature.' };
    }
    const hasInvalidFeature = parsed.features.some((feature) => feature?.type !== 'Feature' || !validateBoundaryGeometry(feature.geometry));
    if (hasInvalidFeature) {
      return { success: false, message: 'Invalid boundary GeoJSON: only Polygon and MultiPolygon Features are supported.' };
    }
    return { success: true, value: parsed };
  }

  if (parsed.type === 'Feature') {
    if (!validateBoundaryGeometry(parsed.geometry)) {
      return { success: false, message: 'Invalid boundary GeoJSON: only Polygon and MultiPolygon geometries are supported.' };
    }
    return { success: true, value: parsed };
  }

  if (validateBoundaryGeometry(parsed)) {
    return { success: true, value: parsed };
  }

  return {
    success: false,
    message: 'Invalid boundary GeoJSON: root must be FeatureCollection, Feature, Polygon, or MultiPolygon.'
  };
};

function serializeCandidatePreviewRegistration(registration) {
  const data = registration.toJSON ? registration.toJSON() : registration;
  const candidate = data.candidate || null;
  const displayName = candidate
    ? [candidate.firstNameNative, candidate.lastNameNative].filter(Boolean).join(' ').trim()
      || [candidate.firstNameEn, candidate.lastNameEn].filter(Boolean).join(' ').trim()
      || candidate.nickname
      || candidate.username
      || 'Candidate'
    : 'Candidate';

  return {
    id: data.id,
    positionType: data.positionType,
    positionTitle: data.positionTitle,
    electionCycle: data.electionCycle,
    partyName: data.partyName,
    isIndependent: Boolean(data.isIndependent),
    candidate: candidate ? {
      id: candidate.id,
      username: candidate.username,
      firstNameNative: candidate.firstNameNative,
      lastNameNative: candidate.lastNameNative,
      firstNameEn: candidate.firstNameEn,
      lastNameEn: candidate.lastNameEn,
      nickname: candidate.nickname,
      avatar: candidate.avatar,
      avatarUrl: candidate.avatarUrl,
      avatarColor: candidate.avatarColor,
      photo: candidate.photo,
      isVerified: candidate.isVerified,
      slug: candidate.slug,
      displayName,
    } : null,
  };
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

const normalizeBoundaryColor = (input) => {
  if (input === undefined) return { success: true, value: undefined };
  if (input === null || input === '') return { success: true, value: null };
  const value = String(input).trim();
  if (!HEX_COLOR_RE.test(value)) {
    return { success: false, message: 'Invalid boundary color: expected a hex color like #3b82f6.' };
  }
  return { success: true, value: value.toLowerCase() };
};

const parseOptionalCoord = (value, min, max, label) => {
  if (value === undefined) return { success: true, value: undefined };
  if (value === null || value === '') return { success: true, value: null };
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    return { success: false, message: `${label} must be a number between ${min} and ${max}.` };
  }
  return { success: true, value: n };
};

const parseOptionalMapZoom = (value) => {
  if (value === undefined) return { success: true, value: undefined };
  if (value === null || value === '') return { success: true, value: null };
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 18) {
    return { success: false, message: 'Map default zoom must be an integer between 1 and 18.' };
  }
  return { success: true, value: n };
};

const validateMapDefaults = ({ latResult, lngResult, zoomResult }) => {
  const hasLat = latResult.value != null;
  const hasLng = lngResult.value != null;
  if (hasLat !== hasLng) {
    return { success: false, message: 'Map default center requires both latitude and longitude.' };
  }
  if (!hasLat && !hasLng && zoomResult.value != null) {
    return { success: false, message: 'Map default zoom requires map default center latitude and longitude.' };
  }
  if ((hasLat || hasLng) && zoomResult.value == null) {
    return { success: false, message: 'Map default zoom is required when map default center is set.' };
  }
  return { success: true };
};

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

/**
 * Create a new location.
 * @param {object} locationData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, location?: object}>}
 */
const createLocation = async (locationData) => {
  try {
    const {
      name,
      name_local,
      type,
      parent_id,
      code,
      lat,
      lng,
      bounding_box,
      boundary_geojson,
      boundary_color,
      map_default_center_lat,
      map_default_center_lng,
      map_default_zoom,
      wikipedia_url
    } = locationData;
    const normalizedName = typeof name === 'string' ? name.trim() : '';

    if (!normalizedName || !type) {
      return { success: false, status: 400, message: 'Name and type are required' };
    }

    const validTypes = ['international', 'country', 'prefecture', 'electoral_district', 'municipality'];
    if (!validTypes.includes(type)) {
      return { success: false, status: 400, message: 'Invalid location type' };
    }

    if (wikipedia_url && !isValidWikipediaUrl(wikipedia_url)) {
      return {
        success: false, status: 400,
        message: 'Invalid Wikipedia URL. Must be a valid Wikipedia domain URL (e.g., https://en.wikipedia.org/wiki/...)'
      };
    }

    const normalizedBoundary = normalizeBoundaryGeoJson(boundary_geojson);
    if (!normalizedBoundary.success) {
      return { success: false, status: 400, message: normalizedBoundary.message };
    }

    const normalizedBoundaryColor = normalizeBoundaryColor(boundary_color);
    if (!normalizedBoundaryColor.success) {
      return { success: false, status: 400, message: normalizedBoundaryColor.message };
    }

    const mapCenterLat = parseOptionalCoord(map_default_center_lat, -90, 90, 'Map default center latitude');
    if (!mapCenterLat.success) return { success: false, status: 400, message: mapCenterLat.message };
    const mapCenterLng = parseOptionalCoord(map_default_center_lng, -180, 180, 'Map default center longitude');
    if (!mapCenterLng.success) return { success: false, status: 400, message: mapCenterLng.message };
    const mapZoom = parseOptionalMapZoom(map_default_zoom);
    if (!mapZoom.success) return { success: false, status: 400, message: mapZoom.message };

    const mapDefaultsValidation = validateMapDefaults({
      latResult: mapCenterLat,
      lngResult: mapCenterLng,
      zoomResult: mapZoom,
    });
    if (!mapDefaultsValidation.success) {
      return { success: false, status: 400, message: mapDefaultsValidation.message };
    }

    const baseSlug = generateSlug(normalizedName, type);
    let slug = baseSlug;
    let counter = 1;

    while (await Location.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    const existing = await Location.findOne({
      where: {
        type,
        parent_id: parent_id || null,
        [Op.and]: [
          where(fn('LOWER', fn('TRIM', col('name'))), normalizedName.toLowerCase())
        ]
      }
    });

    if (existing) {
      return { success: false, status: 409, message: 'Location with this name already exists at this level' };
    }

    if (parent_id) {
      const parent = await Location.findByPk(parent_id);
      if (!parent) {
        return { success: false, status: 404, message: 'Parent location not found' };
      }
    }

    let wikipedia_image_url = null;
    let population = null;
    let wikipedia_data_updated_at = null;

    if (wikipedia_url) {
      const wikiData = await fetchWikipediaData(wikipedia_url);
      wikipedia_image_url = wikiData.image_url;
      population = wikiData.population;
      wikipedia_data_updated_at = new Date();
    }

    const location = await Location.create({
      name: normalizedName,
      name_local,
      type,
      parent_id: parent_id || null,
      code,
      slug,
      lat,
      lng,
      bounding_box,
      boundary_geojson: normalizedBoundary.value,
      boundary_color: normalizedBoundaryColor.value,
      map_default_center_lat: mapCenterLat.value,
      map_default_center_lng: mapCenterLng.value,
      map_default_zoom: mapZoom.value,
      wikipedia_url,
      wikipedia_image_url,
      population,
      wikipedia_data_updated_at
    });

    return { success: true, location };
  } catch (error) {
    logFailure('Error creating location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to create location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get all locations with optional filtering.
 * @param {object} queryParams - from req.query
 * @param {object|null} user - plain user object { id, role } or null (for auth check)
 * @returns {Promise<{success: boolean, status?: number, message?: string, locations?: object[], pagination?: object}>}
 */
const getLocations = async (queryParams) => {
  try {
    const { type, parent_id, search, code, limit = 100, offset = 0, sort, includeUserCounts, includeCandidatePreview } = queryParams;
    const escapedSearch = search ? search.replace(/[\\%_]/g, '\\$&') : null;
    const shouldIncludeUserCounts = sort === 'mostUsers' || includeUserCounts === true || includeUserCounts === 'true' || includeUserCounts === '1';
    const shouldIncludeCandidatePreview = includeCandidatePreview === true || includeCandidatePreview === 'true' || includeCandidatePreview === '1';

    const whereClause = {};

    if (type) {
      whereClause.type = type;
    }

    if (parent_id !== undefined) {
      whereClause.parent_id = parent_id === 'null' || parent_id === '' ? null : parent_id;
    }

    if (search && sequelize.getDialect() === 'sqlite') {
      whereClause[Op.or] = ['name', 'name_local'].map((field) => (
        sequelize.where(sequelize.fn('instr', sequelize.fn('lower', sequelize.col(`Location.${field}`)), search.toLowerCase()), { [Op.gt]: 0 })
      ));
    } else if (search) {
      whereClause[Op.or] = [
        { name: { [Op.iLike]: `%${escapedSearch}%` } },
        { name_local: { [Op.iLike]: `%${escapedSearch}%` } }
      ];
    }

    if (code) {
      whereClause.code = String(code).toUpperCase();
    }

    const parsedLimit = parseInt(limit, 10);
    const parsedOffset = parseInt(offset, 10);
    let locations;

    if (shouldIncludeUserCounts) {
      const whereConditions = [];
      const replacements = { limit: parsedLimit, offset: parsedOffset };

      if (type) {
        whereConditions.push('l."type" = :type');
        replacements.type = type;
      }

      if (parent_id !== undefined) {
        if (parent_id === 'null' || parent_id === '') {
          whereConditions.push('l."parent_id" IS NULL');
        } else {
          whereConditions.push('l."parent_id" = :parentId');
          replacements.parentId = parent_id;
        }
      }

      if (search) {
        whereConditions.push('(LOWER(l."name") LIKE :search ESCAPE \'\\\\\' OR LOWER(COALESCE(l."name_local", \'\')) LIKE :search ESCAPE \'\\\\\')');
        replacements.search = `%${escapedSearch.toLowerCase()}%`;
      }

      if (code) {
        whereConditions.push('UPPER(COALESCE(l."code", \'\')) = :code');
        replacements.code = String(code).toUpperCase();
      }

      const whereSql = whereConditions.length > 0 ? ` AND ${whereConditions.join(' AND ')}` : '';

      const orderSql = sort === 'mostUsers'
        ? 'ORDER BY "userCount" DESC, l.name ASC'
        : 'ORDER BY l.name ASC';

      const locationsRaw = await sequelize.query(
        `WITH RECURSIVE location_tree AS (
          SELECT l.id AS ancestor_id, l.id AS descendant_id
          FROM "Locations" l
          UNION
          SELECT lt.ancestor_id, child.id AS descendant_id
          FROM location_tree lt
          JOIN "Locations" child ON child.parent_id = lt.descendant_id
        ),
        real_users AS (
          SELECT lt.ancestor_id AS location_id, ll.entity_id AS user_id
          FROM location_tree lt
          JOIN "LocationLinks" ll
            ON ll.location_id = lt.descendant_id
           AND ll.entity_type = 'user'
          JOIN "Users" u ON u.id = ll.entity_id
          WHERE u."claimStatus" IS NULL AND u."profileVisibility" != 'hidden'
          UNION
          SELECT lt.ancestor_id AS location_id, u.id AS user_id
          FROM location_tree lt
          JOIN "Users" u ON u."homeLocationId" = lt.descendant_id
          WHERE u."profileVisibility" != 'hidden'
            AND u."claimStatus" IS NULL
        ),
        user_counts AS (
          SELECT location_id, COUNT(DISTINCT user_id) AS "userCount"
          FROM real_users
          GROUP BY location_id
        )
        SELECT
          l.*,
          COALESCE(uc."userCount", 0) AS "userCount",
          parent.id AS "parentId",
          parent.name AS "parentName",
          parent.type AS "parentType"
        FROM "Locations" l
        LEFT JOIN user_counts uc ON uc.location_id = l.id
        LEFT JOIN "Locations" parent ON parent.id = l.parent_id
        WHERE 1=1${whereSql}
        ${orderSql}
        LIMIT :limit OFFSET :offset`,
        {
          replacements,
          type: QueryTypes.SELECT
        }
      );

      locations = locationsRaw.map((row) => ({
        ...row,
        parent: row.parentId !== null
          ? { id: row.parentId, name: row.parentName, type: row.parentType }
          : null
      }));
    } else {
      const findOptions = {
        where: whereClause,
        limit: parsedLimit,
        offset: parsedOffset,
        order: [['name', 'ASC']],
        include: [
          {
            model: Location,
            as: 'parent',
            attributes: ['id', 'name', 'type']
          }
        ]
      };

      if (queryParams.view === 'picker') {
        const { rows, count } = await Location.findAndCountAll({
          ...findOptions,
          attributes: ['id', 'slug', 'name', 'name_local', 'type'],
          order: [['name', 'ASC'], ['id', 'ASC']],
        });
        return { success: true, locations: rows, pagination: { total: count, limit: parsedLimit, offset: parsedOffset } };
      }
      locations = await Location.findAll(findOptions);
    }

    const locationIds = locations.map((location) => location.id);
    const moderatorLocationIds = new Set();
    const moderatorPreviewByLocationId = new Map();
    const candidateSummaryByLocationId = new Map();

    if (locationIds.length > 0) {
      // Use UserLocationRole join table: find moderator assignments for these exact locations
      const moderatorAssignments = await UserLocationRole.findAll({
        where: {
          locationId: { [Op.in]: locationIds },
          roleKey: 'moderator',
        },
        include: [
          {
            model: User,
            as: 'user',
            attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor'],
            required: true,
          },
        ],
        order: [['createdAt', 'ASC'], ['id', 'ASC']],
      });

      moderatorAssignments.forEach((assignment) => {
        const locId = Number(assignment.locationId);
        if (Number.isInteger(locId) && assignment.user) {
          moderatorLocationIds.add(locId);

          if (!moderatorPreviewByLocationId.has(locId)) {
            moderatorPreviewByLocationId.set(locId, {
              id: assignment.user.id,
              username: assignment.user.username,
              firstNameNative: assignment.user.firstNameNative,
              lastNameNative: assignment.user.lastNameNative,
              avatar: assignment.user.avatar,
              avatarColor: assignment.user.avatarColor,
            });
          }
        }
      });

      if (shouldIncludeCandidatePreview) {
        const descendantPairs = await Promise.all(
          locationIds.map(async (locationId) => ({
            locationId: Number(locationId),
            descendantIds: await getDescendantLocationIds(locationId, true),
          }))
        );
        const descendantIdsByLocationId = new Map(
          descendantPairs.map(({ locationId, descendantIds }) => [
            locationId,
            descendantIds.map(Number).filter((id) => Number.isInteger(id)),
          ])
        );
        const allCandidateLocationIds = Array.from(new Set(
          descendantPairs.flatMap(({ descendantIds }) => descendantIds.map(Number))
        )).filter((id) => Number.isInteger(id));

        if (allCandidateLocationIds.length > 0) {
          const registrations = await CandidateRegistration.findAll({
            where: {
              status: 'approved',
              source: null,
              locationId: { [Op.in]: allCandidateLocationIds },
            },
            include: [
              {
                model: User,
                as: 'candidate',
                required: true,
                where: {
                  profileVisibility: { [Op.in]: getDiscoverableVisibilities(false) },
                  claimStatus: null,
                },
                attributes: [
                  'id', 'username', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
                  'nickname', 'avatar', 'avatarUrl', 'avatarColor', 'photo', 'isVerified', 'slug',
                ],
              },
            ],
            order: [['createdAt', 'DESC'], ['id', 'DESC']],
          });

          locationIds.forEach((locationId) => {
            const normalizedLocationId = Number(locationId);
            const descendantSet = new Set(descendantIdsByLocationId.get(normalizedLocationId) || [normalizedLocationId]);
            const scopedRegistrations = registrations.filter((registration) => descendantSet.has(Number(registration.locationId)));
            candidateSummaryByLocationId.set(normalizedLocationId, {
              candidateCount: scopedRegistrations.length,
              candidatePreview: scopedRegistrations.slice(0, 3).map(serializeCandidatePreviewRegistration),
            });
          });
        }
      }
    }

    const locationsWithModeratorStatus = locations.map((location) => {
      const serializedLocation = location.toJSON ? location.toJSON() : { ...location };
      const hasUserCount = serializedLocation.userCount !== undefined && serializedLocation.userCount !== null;
      const locationId = Number(serializedLocation.id);
      return {
        ...serializedLocation,
        ...(hasUserCount ? { userCount: Number.parseInt(serializedLocation.userCount, 10) || 0 } : {}),
        hasModerator: moderatorLocationIds.has(locationId),
        moderatorPreview: moderatorPreviewByLocationId.get(locationId) || null,
        ...(shouldIncludeCandidatePreview ? (candidateSummaryByLocationId.get(locationId) || { candidateCount: 0, candidatePreview: [] }) : {})
      };
    });

    const total = await Location.count({ where: whereClause });

    return {
      success: true,
      locations: locationsWithModeratorStatus,
      pagination: {
        total,
        limit: parsedLimit,
        offset: parsedOffset
      }
    };
  } catch (error) {
    logFailure('Error fetching locations:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch locations',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

// Only return municipalities selectable in the country → prefecture → municipality form.
const getMunicipalityCenters = () => Location.findAll({
  attributes: ['id', 'name', 'name_local', 'lat', 'lng'],
  where: { type: 'municipality', lat: { [Op.ne]: null }, lng: { [Op.ne]: null } },
  include: [{
    model: Location, as: 'parent', attributes: ['name', 'name_local'], where: { type: 'prefecture' },
    include: [{ model: Location, as: 'parent', attributes: [], where: { type: 'country' } }],
  }],
});

/**
 * Get a single location by ID or slug.
 * @param {string} id - numeric ID or slug string
 * @returns {Promise<{success: boolean, status?: number, message?: string, location?: object, stats?: object}>}
 */
const getLocation = async (id) => {
  try {
    const isNumericId = /^\d+$/.test(id);
    // Municipality → district → country → continent → world.
    const parentInclude = depth => ({
      model: Location,
      as: 'parent',
      attributes: ['id', 'name', 'name_local', 'parent_id', 'type', 'slug', 'code'],
      ...(depth > 1 ? { include: [parentInclude(depth - 1)] } : {}),
    });
    const findOptions = {
      include: [
        parentInclude(4),
        {
          model: Location,
          as: 'children',
          attributes: ['id', 'name', 'name_local', 'parent_id', 'type', 'slug']
        }
      ]
    };

    const location = isNumericId
      ? await Location.findByPk(id, findOptions)
      : await Location.findOne({ where: { slug: id }, ...findOptions });

    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    const locationId = location.id;
    // The detail response is public. Do not count drafts, restricted polls or stale links.
    const contentLinks = await LocationLink.findAll({
      where: { location_id: locationId, entity_type: { [Op.in]: ['article', 'poll'] } },
      attributes: ['entity_type', 'entity_id'], raw: true,
    });
    const idsFor = type => contentLinks.filter(link => link.entity_type === type).map(link => link.entity_id);
    const [articleCount, pollCount] = await Promise.all([
      Article.count({ where: {
        id: { [Op.in]: idsFor('article') }, status: 'published',
        [Op.or]: [{ type: { [Op.ne]: 'news' } }, { newsApprovedAt: { [Op.ne]: null } }],
      } }),
      Poll.count({ where: { id: { [Op.in]: idsFor('poll') }, visibility: 'public' } }),
    ]);
    const allLocationIds = [locationId, ...(await getDescendantLocationIds(locationId))];
    const linkedRows = await LocationLink.findAll({
      where: { location_id: { [Op.in]: allLocationIds }, entity_type: 'user' },
      attributes: ['entity_id'],
      raw: true
    });
    const linkedUserIds = [...new Set(linkedRows.map((row) => row.entity_id))];
    const realLinkedCount = linkedUserIds.length > 0
      ? await User.count({
        where: {
          id: { [Op.in]: linkedUserIds },
          profileVisibility: { [Op.ne]: PROFILE_VISIBILITY.HIDDEN },
          claimStatus: null
        }
      })
      : 0;

    const homeOnlyCount = await User.count({
      where: {
        homeLocationId: { [Op.in]: allLocationIds },
        profileVisibility: { [Op.ne]: PROFILE_VISIBILITY.HIDDEN },
        claimStatus: null,
        ...(linkedUserIds.length > 0 ? { id: { [Op.notIn]: linkedUserIds } } : {})
      }
    });
    const userCount = realLinkedCount + homeOnlyCount;

    const moderatorAssignment = await UserLocationRole.findOne({
      where: { locationId, roleKey: 'moderator' },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor'],
          required: true,
        },
      ],
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
    });

    const moderator = moderatorAssignment ? moderatorAssignment.user : null;

    const locationData = location.toJSON();
    if (location.population_override != null) {
      locationData.populationReview = await LocationImprovement.findOne({
        where: { locationId, field: 'population_override', status: 'accepted', proposedValue: String(location.population_override) },
        attributes: ['sourceUrl', 'reviewedAt'],
        order: [['reviewedAt', 'DESC'], ['id', 'DESC']],
        raw: true,
      });
    }
    locationData.hasModerator = !!moderator;
    locationData.moderatorPreview = moderator ? moderator.toJSON() : null;

    return {
      success: true,
      location: locationData,
      stats: {
        articleCount,
        userCount,
        pollCount,
        childrenCount: location.children?.length || 0
      }
    };
  } catch (error) {
    logFailure('Error fetching location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Update a location.
 * @param {string|number} id - location primary key
 * @param {object} updateData - fields from req.body
 * @returns {Promise<{success: boolean, status?: number, message?: string, location?: object}>}
 */
const updateLocation = async (id, updateData, actorRole = null, actorUserId = null) => {
  try {
    const {
      name,
      name_local,
      type,
      parent_id,
      code,
      lat,
      lng,
      bounding_box,
      boundary_geojson,
      boundary_color,
      map_default_center_lat,
      map_default_center_lng,
      map_default_zoom,
      wikipedia_url,
      population_override
    } = updateData;

    const location = await Location.findByPk(id);
    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    if (actorRole === 'moderator') {
      if (!actorUserId) {
        return { success: false, status: 403, message: 'Moderator must have an assigned location.' };
      }
      const assignments = await UserLocationRole.findAll({
        where: { userId: actorUserId, roleKey: 'moderator' },
        attributes: ['locationId'],
      });
      if (assignments.length === 0) {
        return { success: false, status: 403, message: 'Moderator must have an assigned location.' };
      }
      const allowedIds = await getManageableLocationIdsFromAssignments(assignments);
      const allowedIdSet = new Set(allowedIds);
      if (!allowedIdSet.has(Number(location.id))) {
        return { success: false, status: 403, message: 'Forbidden: location outside your scope.' };
      }
    }

    if (wikipedia_url !== undefined && wikipedia_url !== null && wikipedia_url !== '' && !isValidWikipediaUrl(wikipedia_url)) {
      return {
        success: false, status: 400,
        message: 'Invalid Wikipedia URL. Must be a valid Wikipedia domain URL (e.g., https://en.wikipedia.org/wiki/...)'
      };
    }

    const normalizedBoundary = normalizeBoundaryGeoJson(boundary_geojson);
    if (!normalizedBoundary.success) {
      return { success: false, status: 400, message: normalizedBoundary.message };
    }

    const normalizedBoundaryColor = normalizeBoundaryColor(boundary_color);
    if (!normalizedBoundaryColor.success) {
      return { success: false, status: 400, message: normalizedBoundaryColor.message };
    }

    const mapCenterLat = parseOptionalCoord(map_default_center_lat, -90, 90, 'Map default center latitude');
    if (!mapCenterLat.success) return { success: false, status: 400, message: mapCenterLat.message };
    const mapCenterLng = parseOptionalCoord(map_default_center_lng, -180, 180, 'Map default center longitude');
    if (!mapCenterLng.success) return { success: false, status: 400, message: mapCenterLng.message };
    const mapZoom = parseOptionalMapZoom(map_default_zoom);
    if (!mapZoom.success) return { success: false, status: 400, message: mapZoom.message };

    const mapDefaultsValidation = validateMapDefaults({
      latResult: {
        value: map_default_center_lat !== undefined ? mapCenterLat.value : location.map_default_center_lat
      },
      lngResult: {
        value: map_default_center_lng !== undefined ? mapCenterLng.value : location.map_default_center_lng
      },
      zoomResult: {
        value: map_default_zoom !== undefined ? mapZoom.value : location.map_default_zoom
      },
    });
    if (!mapDefaultsValidation.success) {
      return { success: false, status: 400, message: mapDefaultsValidation.message };
    }

    let slug = location.slug;
    if ((name && name !== location.name) || (type && type !== location.type)) {
      const newName = name || location.name;
      const newType = type || location.type;
      const baseSlug = generateSlug(newName, newType);
      slug = baseSlug;
      let counter = 1;

      while (await Location.findOne({ where: { slug, id: { [Op.ne]: id } } })) {
        slug = `${baseSlug}-${counter}`;
        counter++;
      }
    }

    if (name || type || parent_id !== undefined) {
      const existing = await Location.findOne({
        where: {
          name: name || location.name,
          type: type || location.type,
          parent_id: parent_id !== undefined ? (parent_id || null) : location.parent_id,
          id: { [Op.ne]: id }
        }
      });

      if (existing) {
        return { success: false, status: 409, message: 'Location with this name already exists at this level' };
      }
    }

    const locationUpdateData = {
      name: name || location.name,
      name_local: name_local !== undefined ? name_local : location.name_local,
      type: type || location.type,
      parent_id: parent_id !== undefined ? (parent_id || null) : location.parent_id,
      code: code !== undefined ? code : location.code,
      slug,
      lat: lat !== undefined ? lat : location.lat,
      lng: lng !== undefined ? lng : location.lng,
      bounding_box: bounding_box !== undefined ? bounding_box : location.bounding_box,
      boundary_geojson: boundary_geojson !== undefined ? normalizedBoundary.value : location.boundary_geojson,
      boundary_color: boundary_color !== undefined ? normalizedBoundaryColor.value : location.boundary_color,
      map_default_center_lat: map_default_center_lat !== undefined ? mapCenterLat.value : location.map_default_center_lat,
      map_default_center_lng: map_default_center_lng !== undefined ? mapCenterLng.value : location.map_default_center_lng,
      map_default_zoom: map_default_zoom !== undefined ? mapZoom.value : location.map_default_zoom,
      wikipedia_url: wikipedia_url !== undefined ? wikipedia_url : location.wikipedia_url,
      population_override: population_override !== undefined ? (() => {
        if (population_override === null || population_override === '') return null;
        const v = parseInt(population_override, 10);
        return isNaN(v) ? null : v;
      })() : location.population_override
    };

    const wikipediaUrlChanged = wikipedia_url !== undefined && wikipedia_url !== location.wikipedia_url;

    if (wikipediaUrlChanged) {
      if (wikipedia_url && wikipedia_url.trim()) {
        const wikiData = await fetchWikipediaData(wikipedia_url);
        locationUpdateData.wikipedia_image_url = wikiData.image_url;
        locationUpdateData.population = wikiData.population;
        locationUpdateData.wikipedia_data_updated_at = new Date();
      } else {
        locationUpdateData.wikipedia_image_url = null;
        locationUpdateData.population = null;
        locationUpdateData.wikipedia_data_updated_at = null;
      }
    } else if (wikipedia_url && wikipedia_url.trim() && !location.population) {
      const wikiData = await fetchWikipediaData(wikipedia_url);
      locationUpdateData.wikipedia_image_url = wikiData.image_url;
      locationUpdateData.population = wikiData.population;
      locationUpdateData.wikipedia_data_updated_at = new Date();
    }

    // Serialize hierarchy changes so simultaneous moves cannot create a cycle.
    if (parent_id === undefined || Number(parent_id || 0) === Number(location.parent_id)) {
      delete locationUpdateData.parent_id;
      await location.update(locationUpdateData);
    } else {
      return await sequelize.transaction(async transaction => {
        if (sequelize.getDialect() === 'postgres') {
          await sequelize.query('LOCK TABLE "Locations" IN SHARE ROW EXCLUSIVE MODE', { transaction });
        }
        const nextParent = parent_id === null || parent_id === '' ? null : Number(parent_id);
        if (nextParent !== null && (!Number.isSafeInteger(nextParent) || nextParent < 1 ||
          !await Location.findByPk(nextParent, { attributes: ['id'], transaction }))) {
          return { success: false, status: 400, message: 'Invalid parent location.' };
        }
        if (actorRole === 'moderator') {
          const grants = await UserLocationRole.findAll({
            where: { userId: actorUserId, roleKey: 'moderator' }, attributes: ['locationId'], transaction,
          });
          const scope = await getManageableLocationIdsFromAssignments(grants, transaction);
          if (!scope.includes(location.id) || !scope.includes(nextParent)) {
            return { success: false, status: 403, message: 'Parent outside your scope.' };
          }
        }
        if (nextParent && (await getDescendantLocationIds(location.id, true, transaction)).includes(nextParent)) {
          return { success: false, status: 400, message: 'Location hierarchy cannot contain a cycle.' };
        }
        await location.update({ ...locationUpdateData, parent_id: nextParent }, { transaction });
        return { success: true, location };
      });
    }

    return { success: true, location };
  } catch (error) {
    logFailure('Error updating location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to update location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Delete a location.
 * @param {string|number} id - location primary key
 * @returns {Promise<{success: boolean, status?: number, message?: string}>}
 */
const deleteLocation = async (id, actorRole = null, actorUserId = null) => {
  try {
    const location = await Location.findByPk(id);
    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    if (actorRole === 'moderator') {
      if (!actorUserId) {
        return { success: false, status: 403, message: 'Moderator must have an assigned location.' };
      }
      const assignments = await UserLocationRole.findAll({
        where: { userId: actorUserId, roleKey: 'moderator' },
        attributes: ['locationId'],
      });
      if (assignments.length === 0) {
        return { success: false, status: 403, message: 'Moderator must have an assigned location.' };
      }
      const allowedIds = await getManageableLocationIdsFromAssignments(assignments);
      const allowedIdSet = new Set(allowedIds);
      if (!allowedIdSet.has(Number(location.id))) {
        return { success: false, status: 403, message: 'Forbidden: location outside your scope.' };
      }
    }

    const childrenCount = await Location.count({ where: { parent_id: id } });
    if (childrenCount > 0) {
      return { success: false, status: 400, message: 'Cannot delete location with child locations' };
    }

    await location.destroy();
    return { success: true };
  } catch (error) {
    logFailure('Error deleting location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to delete location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Link a location to an entity.
 * @param {object} linkData - { location_id, entity_type, entity_id }
 * @param {object} user - plain user object { id, role }
 * @returns {Promise<{success: boolean, status?: number, message?: string, link?: object}>}
 */
const linkLocation = async (linkData, user) => {
  try {
    const { location_id, entity_type, entity_id } = linkData;

    if (!location_id || !entity_type || !entity_id) {
      return { success: false, status: 400, message: 'location_id, entity_type, and entity_id are required' };
    }

    if (!['article', 'user', 'poll'].includes(entity_type)) {
      return { success: false, status: 400, message: 'entity_type must be either "article", "user", or "poll"' };
    }

    const location = await Location.findByPk(location_id);
    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    if (entity_type === 'article') {
      const article = await Article.findByPk(entity_id);
      if (!article) {
        return { success: false, status: 404, message: 'Article not found' };
      }
      if (article.authorId !== user.id && !await canManage(user, location_id)) {
        return { success: false, status: 403, message: 'Not authorized to link this article' };
      }
    } else if (entity_type === 'user') {
      const linkedUser = await User.findByPk(entity_id);
      if (!linkedUser) {
        return { success: false, status: 404, message: 'User not found' };
      }
      if (linkedUser.id !== user.id && user.role !== 'admin') {
        return { success: false, status: 403, message: 'Not authorized to link this user' };
      }
    } else if (entity_type === 'poll') {
      const poll = await Poll.findByPk(entity_id);
      if (!poll) {
        return { success: false, status: 404, message: 'Poll not found' };
      }
      if (poll.creatorId !== user.id && !await canManage(user, location_id)) {
        return { success: false, status: 403, message: 'Not authorized to link this poll' };
      }
    }

    const existingLink = await LocationLink.findOne({
      where: { location_id, entity_type, entity_id }
    });

    if (existingLink) {
      return { success: false, status: 409, message: 'Location link already exists' };
    }

    const link = await LocationLink.create({ location_id, entity_type, entity_id });

    return { success: true, link };
  } catch (error) {
    logFailure('Error linking location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to link location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Unlink a location from an entity.
 * @param {object} linkData - { location_id, entity_type, entity_id }
 * @param {object} user - plain user object { id, role }
 * @returns {Promise<{success: boolean, status?: number, message?: string}>}
 */
const unlinkLocation = async (linkData, user) => {
  try {
    const { location_id, entity_type, entity_id } = linkData;

    if (!location_id || !entity_type || !entity_id) {
      return { success: false, status: 400, message: 'location_id, entity_type, and entity_id are required' };
    }

    if (entity_type === 'article') {
      const article = await Article.findByPk(entity_id);
      if (article && article.authorId !== user.id && !await canManage(user, location_id)) {
        return { success: false, status: 403, message: 'Not authorized to unlink this article' };
      }
    } else if (entity_type === 'user') {
      if (parseInt(entity_id) !== user.id && user.role !== 'admin') {
        return { success: false, status: 403, message: 'Not authorized to unlink this user' };
      }
    } else if (entity_type === 'poll') {
      const poll = await Poll.findByPk(entity_id);
      if (poll && poll.creatorId !== user.id && !await canManage(user, location_id)) {
        return { success: false, status: 403, message: 'Not authorized to unlink this poll' };
      }
    }

    const link = await LocationLink.findOne({
      where: { location_id, entity_type, entity_id }
    });

    if (!link) {
      return { success: false, status: 404, message: 'Location link not found' };
    }

    await link.destroy();
    return { success: true };
  } catch (error) {
    logFailure('Error unlinking location:', error);
    return {
      success: false, status: 500,
      message: 'Failed to unlink location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get all locations linked to an entity.
 * @param {string} entity_type - 'article', 'user', or 'poll'
 * @param {string|number} entity_id - entity primary key
 * @returns {Promise<{success: boolean, status?: number, message?: string, locations?: object[]}>}
 */
const getEntityLocations = async (entity_type, entity_id, viewer = null) => {
  try {
    if (!['article', 'user', 'poll'].includes(entity_type)) {
      return { success: false, status: 400, message: 'entity_type must be either "article", "user", or "poll"' };
    }

    // Do not reveal whether an inaccessible entity exists or has a location.
    const empty = { success: true, locations: [] };
    const id = Number(entity_id);
    if (!Number.isSafeInteger(id) || id < 1) return empty;
    if (entity_type === 'user') {
      const account = await User.findByPk(id, { attributes: ['profileVisibility'] });
      if (!account || !canViewProfile({
        profileVisibility: account.profileVisibility, isAuthenticated: !!viewer,
        isOwner: viewer?.id === id, isPrivileged: ['admin', 'moderator'].includes(viewer?.role),
      })) return empty;
    } else if (entity_type === 'article') {
      const article = await Article.findByPk(id, { attributes: ['status', 'type', 'newsApprovedAt', 'authorId'] });
      if (!article || !canViewArticle(article, viewer)) return empty;
    } else {
      const poll = await Poll.findByPk(id, { attributes: ['visibility', 'locationId', 'organizationId', 'creatorId', 'localAudience', 'requireModeratorVerification'] });
      if (!poll || await getPollAccessError(poll, viewer)) return empty;
    }

    const links = await LocationLink.findAll({
      where: { entity_type, entity_id: id },
      include: [
        {
          model: Location,
          as: 'location',
          include: [
            {
              model: Location,
              as: 'parent',
              attributes: ['id', 'name', 'type', 'slug']
            }
          ]
        }
      ]
    });

    const locations = links.map(link => link.location);

    return { success: true, locations };
  } catch (error) {
    logFailure('Error fetching entity locations:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch entity locations',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

// Only materialize cards for the preview or requested archive page.
async function locationUpdateIds(locationId, { updates, filter, page }) {
  const base = `
    FROM "LocationLinks" l JOIN "Articles" a ON a.id = l.entity_id
    WHERE l.location_id = :locationId AND l.entity_type = 'article'
      AND a.status = 'published' AND (a.type <> 'news' OR a."newsApprovedAt" IS NOT NULL)`;
  const select = (sql, params = {}) => sequelize.query(sql, {
    type: QueryTypes.SELECT, replacements: { locationId, ...params },
  });
  const counts = { all: 0, news: 0, articles: 0 };
  for (const row of await select(`SELECT a.type, COUNT(*) AS total ${base} GROUP BY a.type`)) {
    counts[row.type === 'news' ? 'news' : 'articles'] += Number(row.total);
    counts.all += Number(row.total);
  }
  const newest = 'COALESCE(a."publishedAt", a."createdAt") DESC, a.id DESC';
  if (updates === 'archive') {
    const condition = filter === 'news' ? "AND a.type = 'news'" : filter === 'articles' ? "AND a.type <> 'news'" : '';
    const limit = 12;
    const offset = (Math.max(1, Math.min(10000000, parseInt(page, 10) || 1)) - 1) * limit;
    const rows = await select(`SELECT a.id ${base} ${condition} ORDER BY ${newest} LIMIT :limit OFFSET :offset`, { limit, offset });
    return { rows, counts, limit };
  }

  // Keep enough candidates for each tab so switching tabs requires no further requests.
  const rows = await select(`
    WITH linked AS (
      SELECT a.id, (a.type = 'news') AS news, ROW_NUMBER() OVER (
        PARTITION BY (a.type = 'news') ORDER BY ${newest}
      ) AS recent ${base}
    ), activity AS (
      SELECT c."entityId" AS id, COUNT(*) AS comments
      FROM "Comments" c JOIN linked ON linked.id = c."entityId"
      WHERE c."entityType" = 'article' AND c.status = 'visible' AND c."createdAt" >= :since
      GROUP BY c."entityId"
    ), ranked AS (
      SELECT linked.*, COALESCE(activity.comments, 0) AS score,
        ROW_NUMBER() OVER (PARTITION BY news ORDER BY COALESCE(activity.comments, 0) DESC, recent) AS trending
      FROM linked LEFT JOIN activity ON linked.id = activity.id
    )
    SELECT id, score FROM ranked WHERE recent <= 6 OR (score > 0 AND trending <= 3)
  `, { since: new Date(Date.now() - 7 * 86400000) });
  return { rows, counts };
}

/**
 * Get all entities (articles/users/polls) linked to a location.
 * @param {string|number} locationId - location primary key
 * @param {object} queryParams - { entity_type? }
 * @param {object|null} user - plain user object { id, role } or null
 * @returns {Promise<{success: boolean, status?: number, message?: string, articles?: object[], users?: object[], usersCount?: number, polls?: object[]}>}
 */
const getLocationEntities = async (locationId, queryParams, user) => {
  try {
    const isAuthenticated = !!user;
    const { entity_type } = queryParams;

    const updates = ['preview', 'archive'].includes(queryParams.updates) && (!entity_type || entity_type === 'article')
      ? await locationUpdateIds(locationId, queryParams) : null;
    const whereClause = { location_id: locationId };
    if (updates) whereClause.entity_type = { [Op.ne]: 'article' };
    else if (entity_type && ['article', 'user', 'poll'].includes(entity_type)) {
      whereClause.entity_type = entity_type;
    }

    const links = updates && entity_type === 'article' ? [] : await LocationLink.findAll({
      where: whereClause,
      attributes: ['id', 'entity_type', 'entity_id']
    });

    const articleIds = updates ? updates.rows.map(row => row.id) : links.filter(l => l.entity_type === 'article').map(l => l.entity_id);
    const userIds = links.filter(l => l.entity_type === 'user').map(l => l.entity_id);
    const pollIds = links.filter(l => l.entity_type === 'poll').map(l => l.entity_id);

    let combinedUserIds = userIds;
    if (!entity_type || entity_type === 'user') {
      const descendantIds = await getDescendantLocationIds(locationId);
      if (descendantIds.length > 0) {
        const childUserLinks = await LocationLink.findAll({
          where: {
            entity_type: 'user',
            location_id: { [Op.in]: descendantIds }
          },
          attributes: ['entity_id']
        });

        const childUserIds = childUserLinks.map((link) => link.entity_id);
        combinedUserIds = Array.from(new Set([...combinedUserIds, ...childUserIds]));
      }

      // Also include users whose homeLocationId is in the location tree
      // (e.g. moderators assigned via homeLocationId but not via LocationLink)
      const homeLocationUsers = await User.findAll({
        where: {
          homeLocationId: { [Op.in]: [locationId, ...descendantIds] },
          profileVisibility: {
            [Op.in]: getDiscoverableVisibilities(!!user),
          }
        },
        attributes: ['id']
      });

      const homeLocationUserIds = homeLocationUsers.map((u) => u.id);
      const constituencyPersons = await User.findAll({
        where: {
          constituencyId: { [Op.in]: [locationId, ...descendantIds] },
          claimStatus: { [Op.ne]: null }
        },
        attributes: ['id']
      });

      const constituencyPersonIds = constituencyPersons.map((u) => u.id);
      combinedUserIds = Array.from(new Set([...combinedUserIds, ...homeLocationUserIds, ...constituencyPersonIds]));
    }

    const articles = articleIds.length > 0 ? await Article.findAll({
      where: { id: articleIds },
      attributes: ['id', 'title', 'summary', 'status', 'type', 'newsApprovedAt', 'publishedAt', 'createdAt', 'authorId', 'hideAuthor', 'bannerImageUrl', 'sourceMeta'],
      include: [
        {
          model: User,
          as: 'author',
          attributes: ['id', 'username']
        }
      ]
    }) : [];

    const userEntities = combinedUserIds.length > 0 ? await User.findAll({
      where: {
        id: combinedUserIds,
        profileVisibility: {
          [Op.in]: getDiscoverableVisibilities(!!user),
        }
      },
      attributes: ['id', 'username', 'firstNameNative', 'lastNameNative', 'avatar', 'avatarColor', 'claimStatus', 'photo', 'slug']
    }) : [];
    const users = userEntities.map((u) => (u.toJSON ? u.toJSON() : u));
    const regularUsers = users.filter((u) => u.claimStatus === null);
    const unclaimedUsers = users.filter((u) => u.claimStatus !== null);

    const polls = pollIds.length > 0 ? await Poll.findAll({
      where: { id: pollIds },
      attributes: ['id', 'title', 'description', 'category', 'status', 'visibility', 'createdAt', 'deadline', 'creatorId', 'hideCreator', 'locationId', 'organizationId', 'voteRestriction', 'localAudience', 'requireModeratorVerification'],
      include: [
        { model: Location, as: 'location', attributes: ['id', 'name', 'name_local', 'type', 'slug', 'code'], required: false },
        {
          model: User,
          as: 'creator',
          attributes: ['id', 'username']
        }
      ]
    }) : [];

    const articlesWithVisibility = articles.filter(article => canViewArticle(article, user))
      .map(article => sanitizeArticle(article, user));
    let visibleArticles = articlesWithVisibility;
    if (updates) {
      const byId = new Map(articlesWithVisibility.map(item => [item.id, item]));
      visibleArticles = updates.rows.flatMap(({ id, score }) => byId.has(id)
        ? [{ ...byId.get(id), recentComments: Number(score || 0) }] : []);
    }
    const access = {};
    const pollsWithVisibility = [];
    for (const poll of polls) {
      if (!await getPollAccessError(poll, user, access)) pollsWithVisibility.push(sanitizePoll(poll, user));
    }
    if (pollsWithVisibility.length) {
      const pollId = pollsWithVisibility.map(p => p.id);
      const [counts, photos] = await Promise.all([
        PollVote.count({ where: { pollId }, group: ['pollId'] }),
        PollAttachment.findAll({
          where: { pollId, mimeType: { [Op.like]: 'image/%' } },
          attributes: ['pollId', 'id', 'thumbnailKey'],
          order: [['order', 'ASC'], ['createdAt', 'ASC']],
          raw: true,
        }),
      ]);
      const totals = new Map(counts.map(row => [row.pollId, Number(row.count)]));
      const covers = new Map();
      for (const photo of photos) {
        if (covers.has(photo.pollId)) continue;
        const url = `/api/polls/attachments/${photo.id}/file`;
        covers.set(photo.pollId, photo.thumbnailKey ? url + '?thumbnail=true' : url);
      }
      for (const poll of pollsWithVisibility) {
        poll.totalVotes = totals.get(poll.id) ?? 0;
        poll.bannerImageUrl = covers.get(poll.id) ?? null;
      }
    }

    return {
      success: true,
      articles: visibleArticles,
      updateCounts: updates?.counts,
      updateLimit: updates?.limit,
      users: isAuthenticated ? regularUsers : [],
      usersCount: regularUsers.length,
      unclaimed: isAuthenticated ? unclaimedUsers : [],
      unclaimedCount: unclaimedUsers.length,
      polls: pollsWithVisibility
    };
  } catch (error) {
    logFailure('Error fetching location entities:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch location entities',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Create a new location request.
 * @param {object} requestData - { countryName, countryNameLocal, notes }
 * @param {number|null} userId - requesting user ID or null
 * @returns {Promise<{success: boolean, status?: number, message?: string, request?: object}>}
 */
const createLocationRequest = async (requestData, userId) => {
  try {
    const { countryName, countryNameLocal, notes } = requestData;

    if (!countryName || !countryName.trim()) {
      return { success: false, status: 400, message: 'Country name in English is required' };
    }

    const request = await LocationRequest.create({
      countryName: countryName.trim(),
      countryNameLocal: countryNameLocal ? countryNameLocal.trim() : null,
      notes: notes ? notes.trim() : null,
      requestedByUserId: userId || null,
      status: 'pending'
    });

    return { success: true, request };
  } catch (error) {
    logFailure('Error creating location request:', error);
    return {
      success: false, status: 500,
      message: 'Failed to submit country request',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * List location requests with pagination.
 * @param {object} queryParams - { status?, page?, limit? }
 * @returns {Promise<{success: boolean, status?: number, message?: string, requests?: object[], total?: number, page?: number, totalPages?: number}>}
 */
const getLocationRequests = async (queryParams) => {
  try {
    const { status, page = 1, limit = 20 } = queryParams;
    const pageNum = Number(page);
    const limitNum = Number(limit);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > 100000) {
      return { success: false, status: 400, message: 'Page must be an integer between 1 and 100000.' };
    }
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
      return { success: false, status: 400, message: 'Limit must be an integer between 1 and 100.' };
    }
    const offset = (pageNum - 1) * limitNum;

    const whereClause = {};
    if (status) {
      whereClause.status = status;
    }

    const { count, rows } = await LocationRequest.findAndCountAll({
      where: whereClause,
      include: [
        { model: User, as: 'requestedBy', attributes: ['id', 'username', 'firstNameNative', 'lastNameNative'] },
        { model: User, as: 'reviewedBy', attributes: ['id', 'username', 'firstNameNative', 'lastNameNative'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: limitNum,
      offset
    });

    return {
      success: true,
      requests: rows,
      total: count,
      page: pageNum,
      totalPages: Math.ceil(count / limitNum)
    };
  } catch (error) {
    logFailure('Error fetching location requests:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch location requests',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Update a location request status.
 * @param {string|number} id - request primary key
 * @param {object} updateData - { status, reviewNotes }
 * @param {number} userId - reviewing user ID
 * @returns {Promise<{success: boolean, status?: number, message?: string, request?: object}>}
 */
const updateLocationRequest = async (id, updateData, userId) => {
  try {
    const { status, reviewNotes } = updateData;

    const validStatuses = ['pending', 'approved', 'rejected'];
    if (!validStatuses.includes(status)) {
      return { success: false, status: 400, message: 'Invalid status. Must be pending, approved, or rejected' };
    }

    const request = await LocationRequest.findByPk(id);
    if (!request) {
      return { success: false, status: 404, message: 'Location request not found' };
    }

    await request.update({
      status,
      reviewNotes: reviewNotes ? reviewNotes.trim() : null,
      reviewedByUserId: userId,
      reviewedAt: new Date()
    });

    return { success: true, request };
  } catch (error) {
    logFailure('Error updating location request:', error);
    return {
      success: false, status: 500,
      message: 'Failed to update location request',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

// ---------------------------------------------------------------------------
// Electoral District mapping service functions
// ---------------------------------------------------------------------------

/**
 * Get all electoral districts mapped to a given location (typically a municipality).
 * @param {string|number} locationId
 * @returns {Promise<{success: boolean, districts?: object[]}>}
 */
const getMunicipalityDistricts = async (locationId) => {
  try {
    const location = await Location.findByPk(locationId, { attributes: ['id', 'type'] });
    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    const mappings = await MunicipalityDistrictMap.findAll({
      where: { municipalityId: locationId },
      include: [
        {
          model: Location,
          as: 'electoralDistrict',
          attributes: ['id', 'name', 'name_local', 'slug', 'code', 'parent_id']
        }
      ],
      order: [['createdAt', 'ASC']]
    });

    const districts = mappings.map((m) => ({ mappingId: m.id, ...m.electoralDistrict.toJSON() }));
    return { success: true, districts };
  } catch (error) {
    logFailure('Error fetching municipality districts:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch electoral districts for location',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Get all municipalities (locations) mapped to a given electoral district.
 * @param {string|number} districtId - ID of an electoral_district Location
 * @returns {Promise<{success: boolean, municipalities?: object[]}>}
 */
const getDistrictMunicipalities = async (districtId) => {
  try {
    const district = await Location.findByPk(districtId, { attributes: ['id', 'type'] });
    if (!district) {
      return { success: false, status: 404, message: 'Electoral district not found' };
    }
    if (district.type !== 'electoral_district') {
      return { success: false, status: 400, message: 'Location is not an electoral district' };
    }

    const mappings = await MunicipalityDistrictMap.findAll({
      where: { electoralDistrictId: districtId },
      include: [
        {
          model: Location,
          as: 'municipality',
          attributes: ['id', 'name', 'name_local', 'slug', 'type', 'parent_id']
        }
      ],
      order: [['createdAt', 'ASC']]
    });

    const municipalities = mappings.map((m) => ({ mappingId: m.id, ...m.municipality.toJSON() }));
    return { success: true, municipalities };
  } catch (error) {
    logFailure('Error fetching district municipalities:', error);
    return {
      success: false, status: 500,
      message: 'Failed to fetch municipalities for electoral district',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Add a mapping between a location and an electoral district.
 * @param {number} municipalityId - location ID (typically a municipality)
 * @param {number} electoralDistrictId - ID of an electoral_district Location
 * @returns {Promise<{success: boolean, mapping?: object}>}
 */
const addMunicipalityDistrictMapping = async (municipalityId, electoralDistrictId) => {
  try {
    const location = await Location.findByPk(municipalityId, { attributes: ['id', 'type'] });
    if (!location) {
      return { success: false, status: 404, message: 'Location not found' };
    }

    const district = await Location.findByPk(electoralDistrictId, { attributes: ['id', 'type'] });
    if (!district) {
      return { success: false, status: 404, message: 'Electoral district not found' };
    }
    if (district.type !== 'electoral_district') {
      return { success: false, status: 400, message: 'Target location is not an electoral district' };
    }

    const existing = await MunicipalityDistrictMap.findOne({
      where: { municipalityId, electoralDistrictId }
    });
    if (existing) {
      return { success: false, status: 409, message: 'Mapping already exists' };
    }

    const mapping = await MunicipalityDistrictMap.create({ municipalityId, electoralDistrictId });
    return { success: true, mapping };
  } catch (error) {
    logFailure('Error adding municipality-district mapping:', error);
    return {
      success: false, status: 500,
      message: 'Failed to add mapping',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

/**
 * Remove a mapping between a location and an electoral district by mapping ID.
 * @param {number} mappingId - primary key of the MunicipalityDistrictMap row
 * @returns {Promise<{success: boolean}>}
 */
const removeMunicipalityDistrictMapping = async (mappingId, municipalityId) => {
  try {
    const mapping = await MunicipalityDistrictMap.findOne({ where: { id: mappingId, municipalityId } });
    if (!mapping) {
      return { success: false, status: 404, message: 'Mapping not found' };
    }
    await mapping.destroy();
    return { success: true };
  } catch (error) {
    logFailure('Error removing municipality-district mapping:', error);
    return {
      success: false, status: 500,
      message: 'Failed to remove mapping',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    };
  }
};

module.exports = {
  createLocation,
  getMunicipalityCenters,
  getLocations,
  getLocation,
  updateLocation,
  deleteLocation,
  linkLocation,
  unlinkLocation,
  getEntityLocations,
  getLocationEntities,
  createLocationRequest,
  getLocationRequests,
  updateLocationRequest,
  getMunicipalityDistricts,
  getDistrictMunicipalities,
  addMunicipalityDistrictMapping,
  removeMunicipalityDistrictMapping
};
