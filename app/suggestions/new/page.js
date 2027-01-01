'use client';

import LocalAudienceFields, { audiencePayload } from '@/components/polls/LocalAudienceFields';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { INITIATIVE, InitiativeFields, draftPayload, initiativeOption, newDraft, parseLawLink } from '@/components/suggestions/Initiative';
import Link from 'next/link';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { suggestionAPI, tagAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ToastProvider';
import LoginLink from '@/components/ui/LoginLink';
import CascadingLocationSelector from '@/components/ui/CascadingLocationSelector';
import ProposalJourney from '@/components/ProposalJourney';
import TagInput from '@/components/ui/TagInput';
import articleCategories from '@/config/articleCategories.json';
import RecipientSelector from '@/components/suggestions/RecipientSelector';
import SuggestionPinEditor from '@/components/suggestions/SuggestionPinEditor';
import SuggestionPhotos from '@/components/suggestions/SuggestionPhotos';

const SUGGESTION_TYPES = [
  initiativeOption,
  { value: 'idea', label: 'Ιδέα – Πρόταση βελτίωσης' },
  { value: 'problem', label: 'Αναφορά προβλήματος' },
  { value: 'problem_request', label: 'Ερώτημα Κοινότητας – Ζητώ από χρήστες να αναφέρουν προβλήματα' },
  { value: 'location_suggestion', label: 'Τοποθεσία – Αίτημα για συγκεκριμένο χώρο' },
];

const BODY_PLACEHOLDERS = {
  idea: 'Περιγράψτε αναλυτικά την ιδέα σας...',
  problem: 'Περιγράψτε το πρόβλημα που αντιμετωπίζετε...',
  problem_request: 'Διατυπώστε το ερώτημα που θέλετε να απευθύνετε στην κοινότητα...',
  location_suggestion: 'Περιγράψτε αναλυτικά το αίτημά σας για συγκεκριμένο χώρο...',
};

export default function NewSuggestionPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { addToast } = useToast();
  const t = useTranslations('democracy');
  const tCommon = useTranslations('common');

  const [form, setForm] = useState({
    photos: [], mapLat: null, mapLng: null, mapIssueType: null,
    title: '',
    body: '',
    type: 'idea',
    draft: newDraft(),
    locationId: null,
    recipientKey: null,
    voteRestriction: 'authenticated',
    localAudience: 'resident',
    requireModeratorVerification: false,
    hideCreator: false,
    category: '',
    tags: []
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [tagSuggestions, setTagSuggestions] = useState([]);
  const hasAutoFilledLocation = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('locationId');
    if (params.get('type') === INITIATIVE) {
      hasAutoFilledLocation.current = true;
      setForm(prev => ({ ...prev, type: INITIATIVE }));
    }
    if (params.get('type') === 'problem') setForm(prev => ({ ...prev, type: 'problem' }));
    if (requested && /^[1-9]\d*$/.test(requested) && Number.isSafeInteger(Number(requested))) {
      hasAutoFilledLocation.current = true;
      setForm(prev => ({ ...prev, locationId: Number(requested) }));
    }
  }, []);

  // Fetch existing tag suggestions for autocomplete
  useEffect(() => {
    tagAPI.getSuggestions({ entityType: 'suggestion' })
      .then((data) => {
        if (data?.tags) setTagSuggestions(data.tags.map((t) => t.name || t));
      })
      .catch(() => {});
  }, []);

  const handleTagSearch = useCallback((query) => {
    const params = { entityType: 'suggestion' };
    if (query) params.q = query;
    tagAPI.getSuggestions(params)
      .then((data) => {
        if (data?.tags) setTagSuggestions(data.tags.map((t) => t.name || t));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!hasAutoFilledLocation.current && user?.homeLocationId && !form.locationId) {
      hasAutoFilledLocation.current = true;
      setForm((prev) => ({ ...prev, locationId: user.homeLocationId }));
    }
  }, [user?.homeLocationId, form.locationId]);

  // Redirect if not logged in
  if (!user) {
    return (
      <div className="bg-gray-50 min-h-screen py-8">
        <div className="app-container max-w-2xl">
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
            <p className="text-gray-600 mb-4">Πρέπει να συνδεθείτε για να δημιουργήσετε πρόταση.</p>
            <LoginLink
              className="inline-flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-lg hover:bg-blue-700 transition-colors font-medium"
            >
              Σύνδεση
            </LoginLink>
          </div>
        </div>
      </div>
    );
  }

  const validate = () => {
    const errs = {};
    if (!form.title.trim() || form.title.trim().length < 5) {
      errs.title = 'Ο τίτλος πρέπει να έχει τουλάχιστον 5 χαρακτήρες.';
    }
    if (!form.body.trim() || form.body.trim().length < 10) {
      errs.body = 'Η περιγραφή πρέπει να έχει τουλάχιστον 10 χαρακτήρες.';
    }
    if (form.type !== INITIATIVE && form.voteRestriction === 'locals_only' && !form.locationId) {
      errs.locationId = 'Πρέπει να επιλέξετε τοποθεσία για τοπική ψηφοφορία.';
    }
    return errs;
  };

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [e.target.name]: value }));
    if (errors[e.target.name]) {
      setErrors((prev) => ({ ...prev, [e.target.name]: '' }));
    }
    if (e.target.name === 'voteRestriction' && value !== 'locals_only' && errors.locationId) {
      setErrors((prev) => ({ ...prev, locationId: '' }));
    }
  };

  const handleLocationChange = (locationId) => {
    setForm((prev) => ({
      ...prev,
      locationId: locationId || null,
      mapLat: null, mapLng: null, mapIssueType: null,
      recipientKey: null,
    }));
    if (errors.locationId) {
      setErrors((prev) => ({ ...prev, locationId: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (uploadingPhoto) return;
    const errs = validate();
    if (Object.keys(errs).length) {
      setErrors(errs);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        photos: form.photos,
        mapLat: form.mapLat, mapLng: form.mapLng, mapIssueType: form.mapIssueType,
        title: form.title,
        body: form.body,
        type: form.type,
        ...(form.type === INITIATIVE ? { legislation: draftPayload(form.draft) } : {}),
        ...(form.locationId ? { locationId: form.locationId } : { locationId: null }),
        voteRestriction: form.type === INITIATIVE ? 'authenticated' : form.voteRestriction,
        ...audiencePayload(form, form.type !== INITIATIVE && form.voteRestriction === 'locals_only'),
        hideCreator: form.hideCreator,
        ...(form.category ? { category: form.category } : {}),
        tags: form.tags,
        recipientKey: form.recipientKey,
      };
      const res = await suggestionAPI.create(payload);
      if (res.pendingReview) {
        addToast(res.message, { type: 'success' });
        router.push('/suggestions');
        return;
      }
      if (res.success) {
        addToast('Η πρόταση δημιουργήθηκε επιτυχώς!', { type: 'success' });
        router.push(`/suggestions/${res.data.id}`);
      } else {
        addToast(res.message || 'Σφάλμα κατά τη δημιουργία.', { type: 'error' });
      }
    } catch (err) {
      addToast(err.message || 'Σφάλμα κατά τη δημιουργία.', { type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="app-container max-w-2xl">
        {/* Back link */}
        <Link
          href="/suggestions"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-6"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Πίσω στις Προτάσεις
        </Link>

        <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
          <h1 className="text-xl font-bold text-gray-900 mb-6">{form.type === INITIATIVE ? 'Νέα νομοθετική πρωτοβουλία' : 'Νέα Πρόταση'}</h1>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Type */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Τύπος Πρότασης
              </label>
              <select
                name="type"
                value={form.type}
                onChange={handleChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                {SUGGESTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {form.type !== 'problem' && form.type !== INITIATIVE && (
              <section className="rounded-xl border border-slate-200 p-3">
                <h2 className="text-sm font-semibold">{t('progressTitle')}</h2>
                <ProposalJourney />
                <p className="text-xs text-slate-600">{t('supportHint')}</p>
              </section>
            )}

            {/* Category */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Κατηγορία <span className="text-gray-400 font-normal">(προαιρετικό)</span>
              </label>
              <select
                name="category"
                value={form.category}
                onChange={handleChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="">-- Επιλέξτε κατηγορία --</option>
                {(articleCategories.suggestionCategories || []).map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                {form.type === INITIATIVE ? 'Τίτλος πρότασης νόμου' : 'Τίτλος'} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="title"
                value={form.title}
                onChange={handleChange}
                placeholder={form.type === INITIATIVE ? 'π.χ. Δικαίωμα αποσύνδεσης εκτός ωραρίου' : 'π.χ. Χρειαζόμαστε πεζοδρόμιο στην οδό Ελευθερίας'}
                maxLength={200}
                className={`w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.title ? 'border-red-400 focus:ring-red-400' : 'border-gray-300 focus:border-blue-500'
                }`}
              />
              {errors.title && (
                <p className="text-red-500 text-xs mt-1">{errors.title}</p>
              )}
            </div>

            {/* Body */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                {form.type === INITIATIVE ? 'Ποιο πρόβλημα επιλύει;' : 'Περιγραφή'} <span className="text-red-500">*</span>
              </label>
              <textarea
                name="body"
                value={form.body}
                onChange={handleChange}
                rows={6}
                placeholder={BODY_PLACEHOLDERS[form.type] || 'Περιγράψτε αναλυτικά...'}
                maxLength={10000}
                className={`w-full border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y min-h-[120px] ${
                  errors.body ? 'border-red-400 focus:ring-red-400' : 'border-gray-300 focus:border-blue-500'
                }`}
              />
              {errors.body && (
                <p className="text-red-500 text-xs mt-1">{errors.body}</p>
              )}
              <p className="text-xs text-gray-400 mt-1 text-right">
                {form.body.length}/10000
              </p>
            </div>

            {form.type === INITIATIVE && (
              <InitiativeFields draft={form.draft} editing={form.originalType === INITIATIVE}
                converting={Boolean(form.originalType && form.originalType !== INITIATIVE)}
                onChange={draft => setForm(prev => ({ ...prev, draft }))} />
            )}

            {/* Location (optional) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Τοποθεσία <span className="text-gray-400 font-normal">(προαιρετικό)</span>
              </label>
              {form.type === 'problem' && <p className="mb-2 text-sm text-gray-600">Για τοπικό πρόβλημα χρειάζεται δήλωση κατοικίας στην περιοχή.</p>}
              <CascadingLocationSelector
                value={form.locationId}
                onChange={handleLocationChange}
                allowClear
              />
            </div>

            <SuggestionPinEditor form={form} onLocationChange={handleLocationChange} disabled={submitting}
              onChange={patch => setForm(prev => ({ ...prev, ...patch }))} />
            <SuggestionPhotos photos={form.photos} onChange={photos => setForm(prev => ({ ...prev, photos }))} onBusyChange={setUploadingPhoto} disabled={submitting || uploadingPhoto} />

            <RecipientSelector locationId={form.locationId} value={form.recipientKey}
              onChange={(recipientKey) => setForm(prev => ({ ...prev, recipientKey }))} />

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Ποιος μπορεί να ψηφίσει
              </label>
              <select
                name="voteRestriction"
                disabled={form.type === INITIATIVE}
                value={form.type === INITIATIVE ? 'authenticated' : form.voteRestriction}
                onChange={handleChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="authenticated">Μόνο συνδεδεμένοι χρήστες</option>
                <option value="locals_only">Τοπική συμμετοχή</option>
              </select>
              {form.type !== INITIATIVE && <LocalAudienceFields formData={form} handleInputChange={handleChange}
                legacyLocal={form.legacyLocal} locked={form.audienceLocked} />}
              {form.type !== INITIATIVE && form.voteRestriction === 'locals_only' && !form.locationId && (
                <p className="text-amber-600 text-xs mt-1">⚠️ Πρέπει να επιλέξετε τοποθεσία για τοπική ψηφοφορία</p>
              )}
              {errors.locationId && (
                <p className="text-red-500 text-xs mt-1">{errors.locationId}</p>
              )}
            </div>

            <label className="flex items-center">
              <input
                type="checkbox"
                name="hideCreator"
                checked={form.hideCreator}
                onChange={handleChange}
                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
              />
              <span className="ml-2 text-sm text-gray-700">
                {tCommon('hide_creator')}
              </span>
            </label>

            {/* Tags (optional) */}
            <div>
              <TagInput
                label="Ετικέτες (προαιρετικό)"
                value={form.tags}
                onChange={(tags) => setForm((prev) => ({ ...prev, tags }))}
                suggestions={tagSuggestions}
                onSearch={handleTagSearch}
                placeholder="π.χ. περιβάλλον, συγκοινωνία"
              />
            </div>

            {/* Submit */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Link
                href="/suggestions"
                className="px-4 py-2.5 text-sm font-medium text-gray-600 hover:text-gray-800"
              >
                Ακύρωση
              </Link>
              <button
                type="submit"
                disabled={submitting || uploadingPhoto || (form.type === INITIATIVE && form.draft.laws.some(ref => !parseLawLink(ref.href)))}
                className="bg-blue-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {submitting ? 'Υποβολή...' : form.type === INITIATIVE ? 'Δημοσίευση πρωτοβουλίας' : 'Δημοσίευση Πρότασης'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
