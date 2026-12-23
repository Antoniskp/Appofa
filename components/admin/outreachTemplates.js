export const categories = {
  municipality: 'Δήμοι', party: 'Κόμματα', person: 'Δημόσια πρόσωπα', association: 'Σύλλογοι',
  youth: 'Συμβούλια νέων', media: 'Μέσα ενημέρωσης', ngo: 'ΜΚΟ', university: 'Πανεπιστήμια',
};

const invitations = {
  municipality: [
    ['Δημόσια διαβούλευση', 'Προτείνουμε μια πιλοτική διαβούλευση για ένα τοπικό πρόβλημα. Οι δημότες μπορούν να υποβάλουν λύσεις, να στηρίξουν προτάσεις και να παρακολουθούν την εξέλιξή τους παράλληλα με την επίσημη διαδικασία.'],
    ['Public consultation', 'Could we pilot a consultation on one local issue? Residents could suggest solutions, support ideas and follow their progress alongside the official process.'],
  ],
  party: [
    ['Επίσημη παρουσία στο Appofasi', 'Σας προσκαλούμε να παρουσιάσετε τις επίσημες θέσεις του κόμματός σας στο Appofasi. Μπορούμε να σας δείξουμε πώς να διαχειρίζεστε τη σελίδα σας και να συζητάτε συγκεκριμένες πολιτικές προτάσεις με τους πολίτες.'],
    ['Party presence on Appofasi', 'We invite your party to present its official positions on Appofasi. We can show you how to manage your page and discuss specific policy proposals with citizens.'],
  ],
  person: [
    ['Δημόσιες δεσμεύσεις', 'Θα θέλατε να παρουσιάσετε τις δεσμεύσεις σας και να ενημερώνετε τους πολίτες για την πρόοδο κάθε πρωτοβουλίας σας;'],
    ['Public commitments', 'Would you like to publish your commitments and keep residents informed about progress on each initiative?'],
  ],
  association: [
    ['Ιδέες μελών', 'Προτείνουμε να συγκεντρώσουμε ιδέες από τα μέλη του συλλόγου σας για την επόμενη δράση σας και να δούμε ποιες συγκεντρώνουν υποστήριξη.'],
    ['Member ideas', 'Could we collect suggestions from your members for your next activity and see which ideas attract support?'],
  ],
  youth: [
    ['Η ατζέντα των νέων', 'Μετά την επόμενη συνάντησή σας, οι νέοι μπορούν να συνεχίσουν τη συζήτηση online και να προτείνουν προτεραιότητες για το συμβούλιο.'],
    ['Youth priorities', 'After your next meeting, young people could continue the discussion online and suggest priorities for the council.'],
  ],
  media: [
    ['Συμμετοχή αναγνωστών', 'Θα σας ενδιέφερε να συνοδεύσετε ένα τοπικό ρεπορτάζ με μια ανοιχτή, μη αντιπροσωπευτική ψηφοφορία και προτάσεις αναγνωστών;'],
    ['Reader participation', 'Could we pair a local story with an informal, non-representative poll and invite readers to contribute solutions?'],
  ],
  ngo: [
    ['Διάλογος με την κοινότητα', 'Θα θέλατε να συγκεντρώσετε προτάσεις για την επόμενη δράση σας και να δημοσιεύσετε την πορεία τους στην κοινότητα;'],
    ['Community dialogue', 'Would you like to collect proposals for your next project and share progress with the community?'],
  ],
  university: [
    ['Φοιτητικές προτάσεις', 'Προτείνουμε μια πιλοτική συζήτηση όπου οι φοιτητές καταθέτουν και στηρίζουν ιδέες για τη βελτίωση της καθημερινότητας στη σχολή.'],
    ['Student proposals', 'Could we pilot a discussion where students submit and support ideas to improve everyday life on campus?'],
  ],
};

export const starters = Object.entries(invitations).flatMap(([category, versions]) =>
  versions.map(([title, message], index) => ({
    kind: 'template', name: title, language: index ? 'en' : 'el', category,
    subject: title + ' · {{name}}',
    body: index
      ? 'Hello,\n\n' + message + '\n\nCould we arrange a 15-minute demo?\n\nThe Appofasi team\nhttps://appofasi.gr'
      : 'Καλησπέρα σας,\n\n' + message + '\n\nΘα σας ενδιέφερε μια σύντομη παρουσίαση 15 λεπτών;\n\nΜε εκτίμηση,\nΗ ομάδα του Appofasi\nhttps://appofasi.gr',
  }))
);

export function personalize(template, name) {
  const fill = text => text.replaceAll('{{name}}', () => name);
  return { subject: fill(template.subject), body: fill(template.body), language: template.language };
}

export function mailLinks({ email, subject, body }) {
  const query = 'subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  const to = encodeURIComponent(email);
  return {
    Email: 'mailto:' + to + '?' + query,
    Gmail: 'https://mail.google.com/mail/?view=cm&fs=1&to=' + to + '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body),
    Outlook: 'https://outlook.office.com/mail/deeplink/compose?to=' + to + '&' + query,
  };
}
