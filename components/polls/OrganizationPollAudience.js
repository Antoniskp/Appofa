import CascadingLocationSelector from '@/components/ui/CascadingLocationSelector';
import FormSelect from '@/components/ui/FormSelect';
import { localAudiences } from './PollAudience';

export default function OrganizationPollAudience({ form, setForm }) {
  const update = changes => setForm(previous => ({ ...previous, ...changes }));
  return <div className="space-y-3">
    <FormSelect name="localAudience" label="Ποια μέλη μπορούν να ψηφίσουν" showPlaceholder={false}
      options={[{ value: 'all', label: 'Όλα τα ενεργά μέλη' }, ...localAudiences]}
      value={form.localAudience || 'all'} onChange={event => {
        const value = event.target.value;
        update(value === 'all' ? { localAudience: null, requireModeratorVerification: false, locationId: null } : { localAudience: value });
      }} />
    {form.localAudience && <>
      <CascadingLocationSelector value={form.locationId || null} onChange={locationId => update({ locationId })} placeholder="Επιλέξτε περιοχή" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(form.requireModeratorVerification)}
          onChange={event => update({ requireModeratorVerification: event.target.checked })} />
        Απαιτείται επιβεβαίωση από συντονιστή
      </label>
    </>}
  </div>;
}
