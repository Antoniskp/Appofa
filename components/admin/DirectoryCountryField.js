import { useTranslations } from 'next-intl';

export default function DirectoryCountryField({ value, onChange }) {
  const t = useTranslations('nav');
  return (
    <label className="block text-sm font-medium text-gray-700">
      {t('directoryCountry')}
      <select value={value} onChange={event => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2">
        <option value="">{t('countryFromLocation')}</option>
        {['GR', 'CY', 'RO'].map(code => <option key={code} value={code}>{t('countries.' + code)}</option>)}
        {value && !['GR', 'CY', 'RO'].includes(value) && <option value={value}>{value}</option>}
      </select>
    </label>
  );
}
