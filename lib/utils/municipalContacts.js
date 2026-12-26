// Older council directories store Appofasi profiles alongside source documents.
export function splitMunicipalContacts(sections, { extractProfiles = true } = {}) {
  const people = [];
  const contacts = [];
  const documents = [];
  for (const section of sections) {
    const content = section.content;
    if (section.type === 'contacts' && (content?.phones?.length || content?.emails?.length)) {
      contacts.push(section);
    }
    if (section.type !== 'official_links' || !content?.links?.length) continue;
    const links = [];
    for (const link of content.links) {
      const match = /^(?:https?:\/\/(?:www\.)?appofasi\.gr)?(\/persons\/[^/?#\s]+)\/?(?:[?#].*)?$/i.exec(link.url);
      if (!extractProfiles || !match || !link.label?.trim()) {
        links.push(link);
        continue;
      }
      const [name, title] = link.label.split('·').map(part => part.trim());
      const leadership = /^(?:αντιδήμαρχ|δήμαρχ|(?:deputy )?mayor|viceprimar|primar)/iu.test(title || '');
      people.push({ href: match[1], name, title, leadership });
    }
    if (links.length) documents.push({ ...section, content: { ...content, links } });
  }
  return { people, contacts, documents };
}

export function municipalMembers(roles, profiles) {
  const members = new Map();
  for (const role of roles) {
    for (const item of role.repeatable ? role.assignments : [role.assignment]) {
      if (!item?.user || item.isActive === false) continue;
      const user = item.user;
      const href = user.slug ? `/persons/${user.slug}` : `/users/${user.username || user.id}`;
      const name = [user.firstNameNative, user.lastNameNative].filter(Boolean).join(' ') || user.username;
      const leadership = ['mayor', 'deputy_mayor'].includes(role.key);
      const current = members.get(href);
      if (!current || (leadership && !current.leadership) || current.key === 'municipal_council') {
        members.set(href, { href, name, user, key: role.key, leadership });
      }
    }
  }
  for (const profile of profiles) {
    const assigned = members.get(profile.href);
    if (!assigned) {
      members.set(profile.href, { ...profile, user: {}, key: 'municipal_council' });
    } else if (profile.title && (!assigned.leadership || profile.leadership)) {
      assigned.title = profile.title;
      assigned.leadership = profile.leadership;
    }
  }
  return [...members.values()];
}
