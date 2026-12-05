export function newsProfileName(profile) {
  const nativeName = [profile.firstNameNative, profile.lastNameNative].filter(Boolean).join(' ');
  const englishName = [profile.firstNameEn, profile.lastNameEn].filter(Boolean).join(' ');
  return profile.name || nativeName || englishName || profile.nickname || profile.username || profile.slug;
}
