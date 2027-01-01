import Link from 'next/link';

export default function LegalContact() {
  const name = process.env.APP_OFASI_OPERATOR_NAME || 'Antonios Panagiotopoulos';
  const address = process.env.APP_OFASI_OPERATOR_ADDRESS;
  const email = process.env.APP_OFASI_PRIVACY_EMAIL || 'antonis@appofasi.gr';
  return (
    <aside className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-5">
      <h2 className="text-xl font-semibold">Φορέας λειτουργίας και υπεύθυνος επεξεργασίας</h2>
      {name && <p>{name}</p>}
      {address && <p>{address}</p>}
      {email && <p><a className="break-all underline" href={`mailto:${email}`}>{email}</a></p>}
      <p>Μπορείτε να στείλετε μήνυμα χωρίς λογαριασμό μέσω της <Link className="underline" href="/contact#contact-form">φόρμας επικοινωνίας</Link>. Το διαβάζει η ομάδα διαχείρισης. Μην στέλνετε κωδικούς πρόσβασης, κωδικούς επαλήθευσης ή αντίγραφα ταυτότητας.</p>
    </aside>
  );
}
