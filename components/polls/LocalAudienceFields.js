import FormSelect from '@/components/ui/FormSelect';
import { localAudiences } from './PollAudience';

export function audiencePayload(form, enabled = form.voteRestriction === 'locals_only') {
  const localAudience = enabled && form.localAudience !== 'legacy' ? form.localAudience || 'resident' : null;
  return { localAudience, requireModeratorVerification: Boolean(localAudience && form.requireModeratorVerification) };
}

export default function LocalAudienceFields({ formData, handleInputChange, legacyLocal, locked = false }) {
  if (formData.voteRestriction !== 'locals_only') return null;
  return (
    <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
      <FormSelect showPlaceholder={false} name="localAudience" label="Ποιοι συμμετέχουν στην περιοχή" required
        disabled={locked} value={formData.localAudience} onChange={handleInputChange}
        options={[...(legacyLocal ? [{ value: 'legacy', label: 'Περιοχή προφίλ (παλιός κανόνας)' }] : []), ...localAudiences]} />
      {formData.localAudience !== 'legacy' && <>
        <label className="flex items-start gap-2 text-sm font-semibold text-gray-900">
          <input type="checkbox" name="requireModeratorVerification" className="mt-1 h-4 w-4"
            checked={formData.requireModeratorVerification} onChange={handleInputChange} disabled={locked} />
          Απαιτείται επιβεβαίωση από συντονιστή
        </label>
        <p className="text-sm leading-6 text-gray-700">
          {formData.requireModeratorVerification ? 'Η επιβεβαίωση πρέπει να αφορά τη συγκεκριμένη ιδιότητα και περιοχή.' : 'Αρκεί η δήλωση του μέλους για την αντίστοιχη περιοχή.'}
          {formData.localAudience === 'both' && ' Αρκεί μία από τις δύο ιδιότητες. Κάθε λογαριασμός έχει μία ψήφο.'}
        </p>
        <p className="text-xs text-gray-600">Η ομάδα, η επιβεβαίωση και η περιοχή κλειδώνουν με την πρώτη ψήφο.</p>
      </>}
    </div>
  );
}
