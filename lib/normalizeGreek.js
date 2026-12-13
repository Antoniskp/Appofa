export function normalizeGreek(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('el').replaceAll('ς', 'σ');
}
