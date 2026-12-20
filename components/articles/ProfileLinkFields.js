import { useTranslations } from 'next-intl';
import NewsProfilePicker from './NewsProfilePicker';

export default function ProfileLinkFields({ type, value, onChange, disabled }) {
  const t = useTranslations('articles.newsLinks');
  return (
    <fieldset className="space-y-3 rounded-lg border border-gray-200 px-4 pb-4">
      <legend className="px-1 text-sm font-medium text-gray-800">
        {t(type === 'video' ? 'relatedProfiles' : 'mentioned')}
      </legend>
      <NewsProfilePicker
        kind="people"
        selected={value.linkedPeople}
        onChange={(linkedPeople) => onChange({ linkedPeople })}
        disabled={disabled}
      />
      <NewsProfilePicker
        kind="organizations"
        selected={value.linkedOrganizations}
        onChange={(linkedOrganizations) => onChange({ linkedOrganizations })}
        disabled={disabled}
      />
    </fieldset>
  );
}
