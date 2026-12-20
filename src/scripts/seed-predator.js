// Run against a local review database with node src/scripts/seed-predator.js <moderator-id>.
const { sequelize, User, Article, Poll, PollOption, Suggestion, Tag, TaggableItem } = require('../models');

const story = {
  title: 'Predator – Τι ζήτησε ο εισαγγελέας του Αρείου Πάγου για τις αρχειοθετημένες δικογραφίες',
  summary: 'Μετά τη δήλωση Ντίλιαν, ο Ευάγγελος Μπακέλας ζήτησε να εξεταστεί αν υπάρχουν λόγοι να ανοίξουν ξανά δικογραφίες για τις υποκλοπές.',
  content: `Τι θα μπορούσε να αλλάξει την πορεία της έρευνας για τις υποκλοπές; Στις 11 Δεκεμβρίου 2026 ο εισαγγελέας του Αρείου Πάγου Ευάγγελος Μπακέλας ανέθεσε σε αντεισαγγελέα να αξιολογήσει αν τα νέα στοιχεία δικαιολογούν την ανάσυρση δικογραφιών από το αρχείο, σύμφωνα με το [Πρώτο Θέμα](https://www.protothema.gr/greece/article/1925557/nea-ereuna-gia-tis-upoklopes-me-edoli-tou-eisaggelea-tou-areiou-pagou-bakela/).

**Ποια στοιχεία επικαλέστηκε ο Ντίλιαν;**

Ο Ταλ Ντίλιαν, ιδρυτής της Intellexa και κατηγορούμενος στη δίκη, υποστήριξε ότι η ΕΥΠ αγόρασε και χρησιμοποίησε το Predator. Επικαλέστηκε μεταξύ άλλων συμφωνητικά και ηλεκτρονική αλληλογραφία. [Σύμφωνα με το NEWS 24/7, κυβερνητικές πηγές δήλωσαν](https://www.news247.gr/politiki/maximou-gia-ipoklopes-i-efp-den-exei-ipograpsei-simvasi-gia-to-predator/) ότι η ΕΥΠ δεν έχει υπογράψει σύμβαση για την προμήθεια τέτοιου λογισμικού.

Όπως εξηγεί [η Καθημερινή](https://www.kathimerini.com.cy/gr/ellada/ypoklopes-ta-stoixeia-toy-ntilian-sto-mikroskopio-toy-areioy-pagoy), το κρίσιμο ερώτημα είναι αν ο Ντίλιαν μπορεί να τεκμηριώσει όσα είπε. Η εισαγγελική παραγγελία για αξιολόγηση από μόνη της δεν σημαίνει ότι οι δικογραφίες άνοιξαν ξανά.

**Ποιοι καλούνται στο δικαστήριο;**

Παράλληλα, στη δίκη σε δεύτερο βαθμό, το δικαστήριο αποφάσισε να καλέσει ως μάρτυρες τον πρώην διοικητή της ΕΥΠ Παναγιώτη Κοντολέοντα και τον πρώην γενικό γραμματέα του πρωθυπουργού Γρηγόρη Δημητριάδη. Σύμφωνα με [την ΕΡΤ](https://www.ertnews.gr/roi-idiseon/ypothesi-ypoklopon-kliteysi-dimitriadi-kai-kontoleonta-meta-tin-katathesi-ntilian-sto-efeteio-gia-tis-21-12-diakopike-i-diki-androulakis-protos-martyras/), η επόμενη συνεδρίαση ορίστηκε για τις 21 Δεκεμβρίου 2026 με πρώτο προγραμματισμένο μάρτυρα τον Νίκο Ανδρουλάκη.`,
};

const people = [
  ['evangelos-bakelas', 'Ευάγγελος', 'Μπακέλας', 'Evangelos', 'Bakelas'],
  ['tal-dilian', 'Ταλ', 'Ντίλιαν', 'Tal', 'Dilian'],
  ['panagiotis-kontoleon', 'Παναγιώτης', 'Κοντολέων', 'Panagiotis', 'Kontoleon'],
  ['grigoris-dimitriadis', 'Γρηγόρης', 'Δημητριάδης', 'Grigoris', 'Dimitriadis'],
  ['nikos-androulakis', 'Νίκος', 'Ανδρουλάκης', 'Nikos', 'Androulakis'],
];

const question = 'Predator – Αν μπορούσες να πάρεις μία τεκμηριωμένη απάντηση, τι θα ρωτούσες πρώτα;';
const options = [
  'Ποιος πλήρωσε για το λογισμικό;',
  'Ποιος αποφάσιζε ποιοι θα γίνουν στόχοι;',
  'Πότε και πώς ενημερώθηκαν όσοι στοχοποιήθηκαν;',
  'Ποιος έλεγχε τη χρήση του λογισμικού;',
  'Άλλη ερώτηση – θα τη γράψω στα σχόλια',
];

const idea = {
  title: 'Predator σε 60 δευτερόλεπτα – Μία ερώτηση, μία κάρτα, μία πηγή',
  body: `Προτείνω να φτιάξουμε στο Appofasi μια κάρτα που να μπορείς να στείλεις σε μια ομαδική συνομιλία μετά από κάθε συνεδρίαση. Στη μία πλευρά η ερώτηση με τις περισσότερες ψήφους. Στην άλλη, τι γνωρίζουμε, τι μένει ανοιχτό και ένας σύνδεσμος στην πηγή με ημερομηνία.

Πρώτο παράδειγμα για το Predator – «Άνοιξαν ξανά οι δικογραφίες;» Η εντολή για αξιολόγηση είναι ένα βήμα. Για να γράψουμε «ναι», χρειαζόμαστε πηγή που να επιβεβαιώνει την ανάσυρση.

Ψήφισε αν θέλεις να ξεκινήσει η σειρά. Γράψε στα σχόλια την ερώτησή σου σε μία πρόταση, χωρίς προσωπικά δεδομένα, και στείλε την πρόταση σε έναν φίλο που θα ρωτούσε κάτι διαφορετικό.`,
};

async function seed(authorId) {
  return sequelize.transaction(async transaction => {
    const author = await User.findByPk(authorId, { transaction });
    if (!author || !['admin', 'moderator'].includes(author.role)) throw new Error('Expected a moderator or admin ID');
    const [tag] = await Tag.findOrCreate({ where: { name: 'predator' }, transaction });
    const now = new Date();
    const [article] = await Article.findOrCreate({
      where: { title: story.title, type: 'news', authorId },
      defaults: { ...story, status: 'published', publishedAt: now, newsApprovedAt: now, newsApprovedBy: authorId },
      transaction,
    });
    for (const [slug, firstNameNative, lastNameNative, firstNameEn, lastNameEn] of people) {
      const [person] = await User.findOrCreate({
        where: { slug },
        defaults: {
          firstNameNative, lastNameNative, firstNameEn, lastNameEn, createdByUserId: authorId,
          profileVisibility: 'public', claimStatus: 'unclaimed', source: 'moderator',
        },
        transaction,
      });
      if (!person.claimStatus || person.firstNameNative !== firstNameNative || person.lastNameNative !== lastNameNative) {
        throw new Error(`Check profile identity for ${slug}`);
      }
      await article.addLinkedPerson(person, { transaction });
    }
    const [poll, created] = await Poll.findOrCreate({
      where: { title: question, creatorId: authorId },
      defaults: { description: 'Διάλεξε μία ερώτηση για την πρώτη κάρτα της σειράς «Predator σε 60 δευτερόλεπτα». Ποια πηγή θα σε έπειθε ότι απαντήθηκε;' },
      transaction,
    });
    if (created) {
      await PollOption.bulkCreate(options.map((text, order) => ({ pollId: poll.id, text, order })), { transaction });
    }
    const [suggestion] = await Suggestion.findOrCreate({
      where: { title: idea.title, authorId }, defaults: idea, transaction,
    });
    for (const [entityType, item] of Object.entries({ article, poll, suggestion })) {
      await TaggableItem.findOrCreate({ where: { tagId: tag.id, entityType, entityId: item.id }, transaction });
    }
    return { article: article.id, poll: poll.id, suggestion: suggestion.id };
  });
}

if (require.main === module) {
  seed(Number(process.argv[2])).then(console.log).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => sequelize.close());
}

module.exports = seed;
