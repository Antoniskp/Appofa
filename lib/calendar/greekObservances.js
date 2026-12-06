const { shiftDate } = require('./dates');

const churchCalendar = 'https://apostoliki-diakonia.gr/en/eortologio-agion-en/';
const movableNameDayGuide = 'https://greececalendar.online/en/articles/movable-name-days';
const greekHolidays = 'https://www.mfa.gr/uk/public-holidays/';
const greekCustoms = 'https://www.mfa.gr/cyprus/en/about-greece/history-and-culture/culture/customs/';
const greekEaster = 'https://www.visitgreece.gr/inspirations/easter-in-greece';
const officialHolidays = 'https://www.gov.gr/el/sdg/work-and-retirement/terms-and-conditions-of-employment/general/official-holidays';
const patrasParadeDates = {
  2027: ['03-14', 'https://www.carnivalpatras.gr/carnival-news/%CF%84%CE%B5%CF%83%CF%83%CE%AC%CF%81%CE%B9%CF%83%CE%B7-%CE%BC%CE%AE%CE%BD%CE%B5%CF%82-%CF%80%CF%81%CE%B9%CE%BD-%CF%84%CE%B7%CE%BD-%CE%AD%CE%BD%CE%B1%CF%81%CE%BE%CE%B7-%CE%BC%CE%B9%CE%B1/'],
};
// Add transferred public holidays when the Ministry of Labour publishes its decision.
const transferredMayDays = {
  2022: ['05-02', 'https://ypergasias.gov.gr/tin-deftera-2-maiou-2022-metatithetai-i-argia-tis-protomagias/'],
  2024: ['05-07', 'https://ypergasias.gov.gr/domna-michailidou-tin-triti-7-maiou-metatithetai-i-argia-tis-protomagias/'],
};

// ID, month and day, Greek title, English title, Romanian title.
const fixedNameDays = [
  ['saint-basil', '01-01', 'Άγιος Βασίλειος (Βασίλης, Βασιλική)', 'Saint Basil (Vasilis, Vasiliki)', 'Sfântul Vasile (Vasilis, Vasiliki)'],
  ['saint-john-baptist', '01-07', 'Άγιος Ιωάννης ο Πρόδρομος (Γιάννης, Ιωάννα)', 'Saint John the Baptist (Giannis, Ioanna)', 'Sfântul Ioan Botezătorul (Giannis, Ioanna)'],
  ['saint-anthony', '01-17', 'Άγιος Αντώνιος (Αντώνης, Αντωνία)', 'Saint Anthony (Antonis, Antonia)', 'Sfântul Antonie (Antonis, Antonia)'],
  ['saints-athanasius-and-cyril', '01-18', 'Άγιοι Αθανάσιος και Κύριλλος (Θανάσης, Αθανασία, Κύριλλος)', 'Saints Athanasius and Cyril (Thanasis, Athanasia, Kyrillos)', 'Sfinții Atanasie și Chiril (Thanasis, Athanasia, Kyrillos)'],
  ['saint-charalambos', '02-10', 'Άγιος Χαράλαμπος (Χαράλαμπος, Χαραλαμπία)', 'Saint Charalambos (Charalambos, Charalampia)', 'Sfântul Haralambie (Charalambos, Charalampia)'],
  ['annunciation-name-day', '03-25', 'Ευάγγελος, Ευαγγελία', 'Evangelos, Evangelia', 'Evangelos, Evangelia'],
  ['saint-irene', '05-05', 'Αγία Ειρήνη (Ειρήνη, Ρένα)', 'Saint Irene (Irini, Rena)', 'Sfânta Irina (Irini, Rena)'],
  ['saints-constantine-and-helen', '05-21', 'Άγιοι Κωνσταντίνος και Ελένη (Κώστας, Κωνσταντίνα, Ελένη)', 'Saints Constantine and Helen (Kostas, Konstantina, Eleni)', 'Sfinții Constantin și Elena (Kostas, Konstantina, Eleni)'],
  ['saints-peter-and-paul', '06-29', 'Άγιοι Πέτρος και Παύλος (Πέτρος, Παύλος, Παυλίνα)', 'Saints Peter and Paul (Petros, Pavlos, Pavlina)', 'Sfinții Petru și Pavel (Petros, Pavlos, Pavlina)'],
  ['saint-kyriaki', '07-07', 'Αγία Κυριακή (Κυριακή, Κυριάκος)', 'Saint Kyriaki (Kyriaki, Kyriakos)', 'Sfânta Chiriachi (Kyriaki, Kyriakos)'],
  ['prophet-elijah', '07-20', 'Προφήτης Ηλίας (Ηλίας)', 'Prophet Elijah (Ilias)', 'Sfântul Proroc Ilie (Ilias)'],
  ['saint-paraskevi', '07-26', 'Αγία Παρασκευή (Παρασκευή, Βούλα)', 'Saint Paraskevi (Paraskevi, Voula)', 'Sfânta Muceniță Parascheva (Paraskevi, Voula)'],
  ['saint-panteleimon', '07-27', 'Άγιος Παντελεήμων (Παντελής, Παντελεήμων)', 'Saint Panteleimon (Pantelis, Panteleimon)', 'Sfântul Pantelimon (Pantelis, Panteleimon)'],
  ['transfiguration-name-day', '08-06', 'Σωτήρης, Σωτηρία', 'Sotiris, Sotiria', 'Sotiris, Sotiria'],
  ['dormition-name-day', '08-15', 'Μαρία, Παναγιώτης, Παναγιώτα, Δέσποινα', 'Maria, Panagiotis, Panagiota, Despoina', 'Maria, Panagiotis, Panagiota, Despoina'],
  ['saint-fanourios', '08-27', 'Άγιος Φανούριος (Φανούρης, Φανουρία)', 'Saint Fanourios (Fanouris, Fanouria)', 'Sfântul Fanurie (Fanouris, Fanouria)'],
  ['saint-alexander', '08-30', 'Άγιος Αλέξανδρος (Αλέξανδρος, Αλεξάνδρα)', 'Saint Alexander (Alexandros, Alexandra)', 'Sfântul Alexandru (Alexandros, Alexandra)'],
  ['holy-cross-name-day', '09-14', 'Σταύρος, Σταυρούλα', 'Stavros, Stavroula', 'Stavros, Stavroula'],
  ['saint-sophia', '09-17', 'Αγία Σοφία και οι κόρες της (Σοφία, Πίστη, Ελπίδα, Αγάπη)', 'Saint Sophia and her daughters (Sofia, Pisti, Elpida, Agapi)', 'Sfânta Sofia și fiicele ei (Sofia, Pisti, Elpida, Agapi)'],
  ['saint-demetrios', '10-26', 'Άγιος Δημήτριος (Δημήτρης, Δήμητρα)', 'Saint Demetrios (Dimitris, Dimitra)', 'Sfântul Dimitrie (Dimitris, Dimitra)'],
  ['archangels-michael-and-gabriel', '11-08', 'Ταξιάρχες (Μιχάλης, Γαβριήλ, Άγγελος, Αγγελική)', 'Archangels Michael and Gabriel (Michalis, Gavriil, Angelos, Angeliki)', 'Sfinții Arhangheli Mihail și Gavriil (Michalis, Gavriil, Angelos, Angeliki)'],
  ['saint-nektarios', '11-09', 'Άγιος Νεκτάριος (Νεκτάριος, Νεκταρία)', 'Saint Nektarios (Nektarios, Nektaria)', 'Sfântul Nectarie (Nektarios, Nektaria)'],
  ['saint-catherine', '11-25', 'Αγία Αικατερίνη (Κατερίνα)', 'Saint Catherine (Katerina)', 'Sfânta Ecaterina (Katerina)'],
  ['saint-stylianos', '11-26', 'Άγιος Στυλιανός (Στέλιος, Στυλιανή)', 'Saint Stylianos (Stelios, Styliani)', 'Sfântul Stelian (Stelios, Styliani)'],
  ['saint-andrew', '11-30', 'Άγιος Ανδρέας (Ανδρέας, Ανδριάνα)', 'Saint Andrew (Andreas, Andriana)', 'Sfântul Andrei (Andreas, Andriana)'],
  ['saint-nicholas', '12-06', 'Άγιος Νικόλαος (Νίκος, Νικολέτα)', 'Saint Nicholas (Nikos, Nikoleta)', 'Sfântul Nicolae (Nikos, Nikoleta)'],
  ['saint-spyridon', '12-12', 'Άγιος Σπυρίδων (Σπύρος, Σπυριδούλα)', 'Saint Spyridon (Spyros, Spyridoula)', 'Sfântul Spiridon (Spyros, Spyridoula)'],
  ['saint-eleftherios', '12-15', 'Άγιος Ελευθέριος (Λευτέρης, Ελευθερία)', 'Saint Eleftherios (Lefteris, Eleftheria)', 'Sfântul Elefterie (Lefteris, Eleftheria)'],
  ['christmas-name-day', '12-25', 'Χρήστος, Χριστίνα', 'Christos, Christina', 'Christos, Christina'],
  ['saint-stephen', '12-27', 'Άγιος Στέφανος (Στέφανος, Στεφανία)', 'Saint Stephen (Stefanos, Stefania)', 'Sfântul Ștefan (Stefanos, Stefania)'],
];

// Numeric dates are day offsets from Orthodox Easter Sunday.
const easterNameDays = [
  ['lazarus-saturday', -8, 'Σάββατο του Λαζάρου (Λάζαρος)', 'Lazarus Saturday (Lazaros)', 'Sâmbăta lui Lazăr (Lazaros)'],
  ['palm-sunday-name-day', -7, 'Κυριακή των Βαΐων (Βάιος, Βάια)', 'Palm Sunday (Vaios, Vaia)', 'Duminica Floriilor (Vaios, Vaia)'],
  ['easter-name-day', 0, 'Αναστάσιος, Αναστασία, Λάμπρος, Λαμπρινή', 'Anastasios, Anastasia, Lambros, Lambrini', 'Anastasios, Anastasia, Lambros, Lambrini'],
  ['saints-raphael-nicholas-and-irene', 2, 'Άγιοι Ραφαήλ, Νικόλαος και Ειρήνη', 'Saints Raphael, Nicholas and Irene', 'Sfinții Rafael, Nicolae și Irina'],
  ['life-giving-spring', 5, 'Ζωοδόχος Πηγή (Ζωή)', 'Life-Giving Spring (Zoi)', 'Izvorul Tămăduirii (Zoi)'],
  ['thomas-sunday', 7, 'Κυριακή του Θωμά (Θωμάς, Θωμαή)', 'Thomas Sunday (Thomas, Thomai)', 'Duminica Sfântului Toma (Thomas, Thomai)'],
];

const fixedCelebrations = [
  ['new-year', '01-01', 'Πρωτοχρονιά', 'New Year’s Day', 'Anul Nou', greekHolidays],
  ['epiphany', '01-06', 'Θεοφάνεια', 'Epiphany', 'Boboteaza', greekHolidays],
  ['womens-day', '03-08', 'Παγκόσμια Ημέρα της Γυναίκας', 'International Women’s Day', 'Ziua Internațională a Femeii', 'https://www.un.org/en/observances/womens-day'],
  ['independence-day', '03-25', 'Εθνική εορτή της 25ης Μαρτίου και Ευαγγελισμός της Θεοτόκου', 'Greek Independence Day and the Annunciation', 'Ziua Independenței Greciei și Buna Vestire', 'https://www.mfa.gr/uk/en/about-greece/government-and-politics/greek-independence-day/'],
  ['may-day', '05-01', 'Εργατική Πρωτομαγιά', 'May Day (International Workers’ Day)', 'Ziua Internațională a Muncii', officialHolidays],
  ['families-day', '05-15', 'Διεθνής Ημέρα Οικογένειας', 'International Day of Families', 'Ziua Internațională a Familiei', 'https://www.un.org/en/observances/international-day-of-families'],
  ['pontic-greek-remembrance', '05-19', 'Ημέρα Μνήμης της Γενοκτονίας των Ελλήνων του Πόντου', 'Pontic Greek Genocide Remembrance Day', 'Ziua comemorării genocidului grecilor pontici', 'https://www.mfa.gr/en/minister-of-foreign-affairs-nikos-dendias-message-regarding-the-pontic-genocide-on-the-occasion-of-the-un-genocide-prevention-day-9122022/'],
  ['restoration-of-democracy', '07-24', 'Επέτειος Αποκατάστασης της Δημοκρατίας', 'Anniversary of the Restoration of Democracy', 'Aniversarea restaurării democrației în Grecia', 'https://www.hellenicparliament.gr/Enimerosi/Deltia-Typou?press=fa3da1b5-3f33-475e-8a0c-b4910096bbcc'],
  ['dormition', '08-15', 'Κοίμηση της Θεοτόκου', 'Dormition of the Theotokos', 'Adormirea Maicii Domnului', greekHolidays],
  ['ochi-day', '10-28', 'Επέτειος του «Όχι»', 'Ochi Day', 'Ziua „Nu” în Grecia', greekHolidays],
  ['polytechnic-uprising', '11-17', 'Επέτειος της Εξέγερσης του Πολυτεχνείου', 'Anniversary of the Athens Polytechnic Uprising', 'Aniversarea revoltei de la Politehnica din Atena', 'https://www.hellenicparliament.gr/UserFiles/67715b2c-ec81-4f0c-ad6a-476a34d732bd/13119800.pdf#page=1'],
  ['childrens-day', '11-20', 'Παγκόσμια Ημέρα του Παιδιού', 'World Children’s Day', 'Ziua Mondială a Copilului', 'https://www.unicef.org/take-action/campaigns/world-childrens-day'],
  ['christmas', '12-25', 'Χριστούγεννα', 'Christmas Day', 'Crăciunul', greekHolidays],
  ['second-day-of-christmas', '12-26', 'Δεύτερη ημέρα των Χριστουγέννων', 'Second Day of Christmas', 'A doua zi de Crăciun', officialHolidays],
];

const easterCelebrations = [
  ['tsiknopempti', -59, 'Τσικνοπέμπτη', 'Tsiknopempti (Smoky Thursday)', 'Tsiknopempti (Joia fripturilor)', greekCustoms],
  ['clean-monday', -48, 'Καθαρά Δευτέρα', 'Clean Monday', 'Lunea Curată', greekCustoms],
  ['good-friday', -2, 'Μεγάλη Παρασκευή', 'Orthodox Good Friday', 'Vinerea Mare ortodoxă', greekEaster],
  ['easter', 0, 'Κυριακή του Πάσχα', 'Orthodox Easter Sunday', 'Duminica Paștelui ortodox', greekEaster],
  ['easter-monday', 1, 'Δευτέρα του Πάσχα', 'Orthodox Easter Monday', 'Lunea Paștelui ortodox', greekHolidays],
  ['pentecost', 49, 'Πεντηκοστή', 'Orthodox Pentecost', 'Rusaliile ortodoxe', greekHolidays],
  ['holy-spirit-monday', 50, 'Αγίου Πνεύματος', 'Holy Spirit Monday', 'Lunea Sfântului Duh', greekHolidays],
];

function orthodoxEaster(year, yearText) {
  // Julian computus, then convert the resulting March/April date to Gregorian.
  const fullMoon = (19 * (year % 19) + 15) % 30;
  const sunday = (2 * (year % 4) + 4 * (year % 7) - fullMoon + 34) % 7;
  const calendarDifference = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return shiftDate(`${yearText}-03-22`, fullMoon + sunday + calendarDifference);
}

function nthSunday(firstOfMonth, occurrence) {
  const weekday = new Date(`${firstOfMonth}T00:00:00Z`).getUTCDay();
  return shiftDate(firstOfMonth, (7 - weekday) % 7 + 7 * (occurrence - 1));
}

function observancesForYear(year) {
  const yearText = String(year).padStart(4, '0');
  const easter = orthodoxEaster(year, yearText);
  const georgeDay = `${yearText}-04-23`;
  const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
  const entries = [];

  function add(id, date, el, en, ro, href, category, locationSlugs) {
    entries.push({ id, date, titles: { el, en, ro }, href, category, locationSlugs });
  }

  for (const [id, monthDay, el, en, ro] of fixedNameDays) {
    const date = `${yearText}-${monthDay}`;
    const month = monthName.format(new Date(`${date}T00:00:00Z`)).toLowerCase();
    add(id, date, el, en, ro, `${churchCalendar}?month=${month}`, 'name-days');
  }
  for (const [id, offset, el, en, ro] of easterNameDays) {
    add(id, shiftDate(easter, offset), el, en, ro, movableNameDayGuide, 'name-days');
  }
  add('saint-george', georgeDay <= easter ? shiftDate(easter, 1) : georgeDay,
    'Άγιος Γεώργιος (Γιώργος, Γεωργία)', 'Saint George (Giorgos, Georgia)', 'Sfântul Gheorghe (Giorgos, Georgia)',
    'https://greeknamedays.online/en/articles/st-george-after-easter', 'name-days');

  for (const [id, monthDay, el, en, ro, href] of fixedCelebrations) {
    add(id, `${yearText}-${monthDay}`, el, en, ro, href, 'celebrations');
  }
  for (const [id, offset, el, en, ro, href] of easterCelebrations) {
    add(id, shiftDate(easter, offset), el, en, ro, href, 'celebrations');
  }
  add('mothers-day', nthSunday(`${yearText}-05-01`, 2), 'Γιορτή της Μητέρας', 'Mother’s Day', 'Ziua Mamei în Grecia',
    'https://giortologio.gr/imeres/giorti-miteras', 'celebrations');
  add('fathers-day', nthSunday(`${yearText}-06-01`, 3), 'Γιορτή του Πατέρα', 'Father’s Day', 'Ziua Tatălui în Grecia',
    'https://giortologio.gr/imeres/giorti-patera', 'celebrations');

  const transferredMayDay = transferredMayDays[year];
  if (transferredMayDay) {
    const [day, href] = transferredMayDay;
    add('may-day-holiday', `${yearText}-${day}`, 'Αργία Πρωτομαγιάς (μεταφορά)', 'May Day Public Holiday (Observed)',
      'Ziua Muncii (zi liberă reprogramată)', href, 'celebrations');
  }
  const patrasParade = patrasParadeDates[year];
  if (patrasParade) {
    const [day, href] = patrasParade;
    add('patras-carnival-parade', `${yearText}-${day}`, 'Πατρινό Καρναβάλι — Μεγάλη Παρέλαση', 'Patras Carnival Grand Parade',
      'Marea paradă a Carnavalului din Patras', href, 'celebrations',
      ['greece-western-greece-official-dimos-patreon', 'greece-west-greece-patras', 'patras']);
  }
  add('tinos-pilgrimage', `${yearText}-08-15`, 'Προσκύνημα στην Παναγία της Τήνου', 'Pilgrimage to Panagia of Tinos',
    'Pelerinaj la Maica Domnului din Tinos', 'https://www.panagiatinou.gr/eng/', 'celebrations',
    ['greece-south-aegean-dimos-tinoy', 'tinos']);

  return entries;
}

module.exports = { observancesForYear };
