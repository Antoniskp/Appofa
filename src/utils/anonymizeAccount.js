'use strict';

const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');

// Also used to finish anonymizing accounts deleted before disabledAt was added.
// Keep the original account ID for content ownership and foreign keys.
async function anonymizeAccount(queryInterface, id, transaction) {
  const username = `deleted-user-${id}`;
  const options = { transaction };
  await queryInterface.bulkUpdate('Users', {
    username, email: `${username}@deleted.invalid`, disabledAt: new Date(), updatedAt: new Date(),
    role: 'viewer', profileVisibility: 'hidden', registrationAreaPending: false,
    sessionVersion: randomUUID(), password: null, resetPasswordTokenHash: null, resetPasswordExpires: null,
    emailVerified: false, emailVerifToken: null, emailVerifExpires: null,
    githubId: null, githubAccessToken: null, githubAvatar: null,
    googleId: null, googleAccessToken: null, googleAvatar: null,
    firstNameNative: null, lastNameNative: null, firstNameEn: null, lastNameEn: null, nickname: null,
    avatar: null, avatarUrl: null, avatarUpdatedAt: null, avatarColor: null,
    mobileTel: null, bio: null, socialLinks: null, dateOfBirth: null, twitchChannel: null,
    homeLocationId: null, electoralDistrictSlug: null, nationality: null, isDiaspora: false, residenceCountryCode: null,
    professions: null, interests: null, expertiseArea: null, notificationPreferences: null,
    politicalAffiliationStatus: null, politicalAffiliationOtherText: null, parliamentaryPublisherName: null,
    isVerified: false, verifiedAt: null, verifiedByUserId: null, verifiedScopeLocationId: null,
    displayBadgeSlug: null, displayBadgeTier: null, slug: null, photo: null, contactEmail: null,
    personHistory: null, politicalPositions: null, position: null, manifesto: null, countryCode: null,
    constituencyId: null, source: null, claimStatus: null, claimedByUserId: null, claimRequestedAt: null,
    claimVerifiedAt: null, claimVerifiedByUserId: null, claimToken: null, claimTokenExpiresAt: null,
    onboardingGoal: null, onboardingSecondaryGoals: null, onboardingDismissed: true,
    onboardingFollowupSentAt: new Date(),
  }, { id }, options);
  await queryInterface.bulkDelete('LocationLinks', { entity_type: 'user', entity_id: id }, options);
  await queryInterface.bulkDelete('Follows', { [Op.or]: [{ followerId: id }, { followingId: id }] }, options);
  for (const table of ['UserLocationRoles', 'UserPoliticalAffiliations', 'OrganizationMembers',
    'CalendarSubscriptions', 'PushSubscriptions']) {
    await queryInterface.bulkDelete(table, { userId: id }, options);
  }
  await queryInterface.bulkUpdate('Articles', { hideAuthor: true }, { authorId: id }, options);
  await queryInterface.bulkUpdate('Polls', { hideCreator: true }, { creatorId: id }, options);
}

module.exports = { anonymizeAccount };
