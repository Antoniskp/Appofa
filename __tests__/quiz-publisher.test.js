const { blindQuizPolicy } = require('../lib/utils/quizPublisher');

function mask(name, body) {
  const policy = { position: { organization: { name } }, body };
  return blindQuizPolicy(policy).body;
}

test('removes publisher attribution without removing the substance of the seeded proposal', () => {
  expect(mask('ΑΝΤ.ΑΡ.ΣΥ.Α.', 'Στην ίδια προκήρυξη του 2014, η ΑΝΤΑΡΣΥΑ πρότεινε να περάσουν οι τράπεζες στο Δημόσιο.'))
    .toBe('Στην ίδια προκήρυξη του 2014, το κόμμα πρότεινε να περάσουν οι τράπεζες στο Δημόσιο.');
});

test.each([
  ['ΣΥΡΙΖΑ – Προοδευτική Συμμαχία', 'Ο ΣΥΡΙΖΑ-ΠΣ ζητά αλλαγές.', 'Το κόμμα ζητά αλλαγές.'],
  ['ΚΚΕ', 'Πρόταση του Κομμουνιστικού Κόμματος Ελλάδας', 'Πρόταση του κόμματος'],
  ['ΠΑΣΟΚ-ΚΙΝΗΜΑ ΑΛΛΑΓΗΣ', 'Το ΠΑΣΟΚ και το ΚΙΝΑΛ', 'Το κόμμα και το κόμμα'],
  ['New Democracy', 'Η ΝΔ διαφωνεί με το ΠΑΣΟΚ.', 'Το κόμμα διαφωνεί με το ΠΑΣΟΚ.'],
  ['ΝΙΚΗ', 'Η ΝΙΚΗ για τη Θεσσαλονίκη', 'Το κόμμα για τη Θεσσαλονίκη'],
  ['Νέα Κίνηση (ΝΚ)', 'Πρόταση της ΝΚ για την παιδεία', 'Πρόταση του κόμματος για την παιδεία'],
  ['ΑΝΤΑΡΣΥΑ', 'ANTARSYA and ΑΝΤ.ΑΡ.ΣΥ.Α.', '[…] and […].'],
])('uses full words and known variants for %s', (name, body, expected) => {
  expect(mask(name, body)).toBe(expected);
});
