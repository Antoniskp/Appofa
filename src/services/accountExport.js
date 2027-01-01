'use strict';

const { LegalLibraryVote, PersonVote, MunicipalDeclaration, User, UserPoliticalAffiliation, FoundingInterest, PollVote, PositionVote, ProjectVote,
  CivicQuestionVote, DreamTeamVote, SuggestionVote, InitiativeSupport, LocationElectionVote } = require('../models');

// An explicit allowlist keeps credentials, government codes, and internal
// identifiers out of the download even as new columns are added.
module.exports = async function accountExport(userId) {
  const [profile, affiliations, polls, foundingInterest] = await Promise.all([
    User.findByPk(userId, { attributes: [
      'username', 'email', 'firstNameNative', 'lastNameNative', 'firstNameEn', 'lastNameEn',
      'nickname', 'mobileTel', 'bio', 'dateOfBirth', 'socialLinks', 'profileVisibility',
      'homeLocationId', 'nationality', 'politicalAffiliationStatus', 'politicalAffiliationOtherText',
      'politicsConsentAt', 'termsVersion', 'termsAcceptedAt', 'createdAt',
    ] }),
    UserPoliticalAffiliation.findAll({ where: { userId }, attributes: ['organizationId', 'endorsementLevel', 'consentAt'] }),
    PollVote.findAll({ where: { userId }, attributes: ['pollId', 'optionId', 'identityVisibility', 'consentVersion', 'updatedAt'] }),
    FoundingInterest.findOne({ where: { userId }, attributes: [
      'wantsToSign', 'wantsToVolunteer', 'signingPreference', 'contactPhone', 'signingStatus',
    ] }),
  ]);
  const participation = {};
  participation.municipalDeclarations = await MunicipalDeclaration.findAll({
    where: { userId },
    attributes: ['kind', 'locationId', 'slot', 'status', 'declaredAt', 'requestedAt', 'reviewedAt', 'method', 'revokedAt', 'archivedAt'],
  });
  for (const [model, fields] of [
    [LegalLibraryVote, ['targetId', 'choice']],
    [PersonVote, ['round', 'personId']],
    [PositionVote, ['revisionId', 'value', 'identityVisibility']],
    [ProjectVote, ['projectId', 'question', 'answer']],
    [CivicQuestionVote, ['civicQuestionId', 'choice']],
    [DreamTeamVote, ['positionId', 'candidateUserId']],
    [SuggestionVote, ['targetType', 'targetId', 'value', 'identityVisibility']],
    [InitiativeSupport, ['suggestionId', 'revision']],
    [LocationElectionVote, ['locationId', 'roleKey', 'candidateUserId']],
  ]) {
    const where = (model === LocationElectionVote || model === PersonVote) ? { voterId: userId } : { userId };
    participation[model.name] = await model.findAll({ where, attributes: fields });
  }
  return { profile, affiliations, polls, foundingInterest, participation };
};
