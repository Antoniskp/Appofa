'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import FormInput from '@/components/ui/FormInput';
import LocationSelector from '@/components/ui/LocationSelector';
import { messageAPI } from '@/lib/api';

export default function ContactForm({ 
  type = 'contact',
  showLocationSelector = false,
  onSuccess,
  submitButtonText
}) {
  const translate = useTranslations('static_pages');
  const t = key => translate(`write.${key}`);
  const { user } = useAuth();
  const [formData, setFormData] = useState({
    type,
    name: user ? `${user.firstNameNative || ''} ${user.lastNameNative || ''}`.trim() : '',
    email: user?.email || '',
    subject: '',
    message: '',
    locationId: null,
    metadata: {}
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const updateField = (name, value) => {
    setSuccess(false);
    setError('');
    setFormData(prev => ({ ...prev, [name]: value }));
  };
  const handleChange = ({ target }) => updateField(target.name, target.value);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccess(false);
    setError('');

    try {
      const response = await messageAPI.create(formData);
      if (response.success) {
        setSuccess(true);
        setFormData({
          type,
          name: user ? `${user.firstNameNative || ''} ${user.lastNameNative || ''}`.trim() : '',
          email: user?.email || '',
          subject: '',
          message: '',
          locationId: null,
          metadata: {}
        });
        if (onSuccess) onSuccess();
      } else {
        setError(t('error'));
      }
    } catch (err) {
      setError(err.message || t('error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800 font-medium">✗ {error}</p>
        </div>
      )}
      
      {success && (
        <div role="status" className="bg-green-50 border border-green-200 rounded-lg p-4">
          <p className="text-green-800 font-medium">{t('sent')}</p>
        </div>
      )}

      {!user && (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            name="name"
            label={t('name')}
            autoComplete="name"
            maxLength={200}
            value={formData.name}
            onChange={handleChange}
            required
          />

          <FormInput
            name="email"
            type="email"
            label={t('email')}
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            required
            placeholder="email@example.com"
          />
        </div>
      )}

      {type === 'contact' && (
        <fieldset>
          <legend className="mb-2 text-sm text-stone-600">{t('topics')}</legend>
          <div className="flex flex-wrap gap-2">
            {['issue', 'help', 'party'].map(key => (
              <button key={key} type="button" aria-pressed={formData.subject === t(key)}
                className="min-h-11 rounded-xl border border-brand-border px-3 text-sm hover:bg-ivory aria-pressed:bg-charcoal aria-pressed:text-white"
                onClick={() => updateField('subject', t(key))}>
                {t(key)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <FormInput
        name="subject"
        label={t('subject')}
        value={formData.subject}
        onChange={handleChange}
        required
        maxLength={200}
        showCharCount
      />

      {showLocationSelector && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Περιοχή (για αίτηση moderator) <span className="text-red-600" aria-label="required">*</span>
          </label>
          <LocationSelector
            value={formData.locationId}
            onChange={(locationId) => setFormData(prev => ({ ...prev, locationId }))}
            placeholder="Επιλέξτε την περιοχή που θέλετε να διαχειριστείτε"
          />
        </div>
      )}

      <FormInput
        name="message"
        type="textarea"
        label={t('message')}
        rows={6}
        value={formData.message}
        onChange={handleChange}
        required
        maxLength={5000}
        showCharCount
        placeholder={type === 'contact' ? t('hint') : undefined}
      />

      <button
        type="submit"
        disabled={submitting}
        className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? t('sending') : submitButtonText || t('send')}
      </button>
    </form>
  );
}
