import { useTranslations } from 'next-intl';

export default function SignupStep({ step }) {
  const t = useTranslations('signupJourney');

  return (
    <p className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-blue-800">
      <span aria-hidden="true" className="flex gap-1">
        <span className="h-1 w-5 rounded-full bg-blue-600" />
        <span className={`h-1 w-5 rounded-full ${step === 2 ? 'bg-blue-600' : 'bg-gray-300'}`} />
      </span>
      {t('setup_step', { step })}
    </p>
  );
}
