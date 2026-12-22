import partyLogos from '@/config/partyLogos.json';
import politicalParties from '@/config/politicalParties.json';

// Forms used in running Greek text in addition to the registered names.
const aliases = {
  nd: ['Νέας Δημοκρατίας'],
  pasok: ['ΚΙΝΑΛ', 'Κίνημα Αλλαγής', 'Κινήματος Αλλαγής'],
  syriza: ['ΣΥΡΙΖΑ ΠΣ', 'Προοδευτική Συμμαχία'],
  kke: ['Κομμουνιστικού Κόμματος Ελλάδας'],
  'elliniki-lysi': ['Ελληνικής Λύσης'],
  'nea-aristera': ['Νέας Αριστεράς', 'ΝΕΑΡ'],
  plefsi: ['Πλεύσης Ελευθερίας'],
  'foni-logikis': ['Φωνής Λογικής'],
  mera25: ['ΜέΡΑ 25', 'MeRA25'],
  niki: ['Νίκης'],
  spartiates: ['Σπαρτιατών'],
};

const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const key = name => fold(name).replace(/[^\p{L}\p{N}]/gu, '');
const namesByParty = new Map();
for (const { id, names } of partyLogos) namesByParty.set(id, [...names]);
for (const { id, name, abbreviation, nameEn, abbreviationEn } of politicalParties.parties) {
  const slug = id === 'el-lysi' ? 'elliniki-lysi' : id;
  namesByParty.set(slug, [...(namesByParty.get(slug) || []), name, abbreviation, nameEn, abbreviationEn]);
}

function publisherNames({ name, slug }) {
  const parts = name.split(/\s*[–—]\s*|\s+-\s+|[()]/u).map(part => part.trim()).filter(Boolean);
  const keys = new Set([name, ...parts].map(key));
  const names = [name, ...parts];
  for (const [id, variants] of namesByParty) {
    const allNames = [...variants, ...(aliases[id] || [])];
    if (slug === id || allNames.some(variant => keys.has(key(variant)))) {
      names.push(...allNames);
    }
  }
  return [...new Set(names.map(fold))].sort((a, b) => b.length - a.length);
}

// Use only letters and numbers from publisher data in the pattern. NFD keeps
// accents on the rest of the sentence while matching e.g. Νέα and ΝΕΑ.
function namePattern(name) {
  const words = name.match(/[\p{L}\p{N}]+/gu) || [];
  return words.map(word => Array.from(word, letter => letter + '\\p{M}*').join('(?:\\.\\s*)?'))
    .join('[\\s.·–—()\\-]+');
}

const articles = {
  η: 'το κόμμα', ο: 'το κόμμα', το: 'το κόμμα', την: 'το κόμμα', τη: 'το κόμμα', τον: 'το κόμμα',
  της: 'του κόμματος', του: 'του κόμματος', στη: 'στο κόμμα', στην: 'στο κόμμα', στον: 'στο κόμμα', στο: 'στο κόμμα',
  the: 'the party',
};

export function blindQuizPolicy(policy) {
  const names = publisherNames(policy.position.organization).map(namePattern).filter(Boolean);
  if (!names.length) return policy;
  const publisher = new RegExp(
    '(?<![\\p{L}\\p{M}\\p{N}])(?:(' + Object.keys(articles).join('|') + ')\\s+)?(?:' +
    names.join('|') + ')(?![\\p{L}\\p{M}\\p{N}])(\\.)?', 'giu',
  );
  function mask(text) {
    return text?.normalize('NFD')
      .replace(/(?:https?:\/\/|www\.)\S+/giu, '…')
      .replace(publisher, (match, article, period, offset, input) => {
        // Drop the final dot of Ν.Δ. mid-sentence but keep sentence endings.
        const continues = period && match.slice(0, -1).includes('.') && /^\s+\p{Ll}/u.test(input.slice(offset + match.length));
        const suffix = period && !continues ? '.' : '';
        const replacement = articles[article?.toLowerCase()];
        if (!replacement) return '[…]' + suffix;
        const capitalized = match[0] === match[0].toUpperCase();
        return (capitalized ? replacement[0].toUpperCase() + replacement.slice(1) : replacement) + suffix;
      }).normalize('NFC');
  }
  const { position } = policy;
  return {
    ...policy, title: mask(policy.title), body: mask(policy.body), explanation: mask(policy.explanation),
    position: position.category
      ? { ...position, category: { ...position.category, name: mask(position.category.name) } }
      : position,
  };
}
