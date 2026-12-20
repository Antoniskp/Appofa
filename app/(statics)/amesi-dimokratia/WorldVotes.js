import { useTranslations } from 'next-intl';
import { BanknotesIcon, IdentificationIcon, MapPinIcon } from '@heroicons/react/24/outline';

const cases = [
  {
    key: 'swiss', year: 2024, Icon: BanknotesIcon, share: 58.3,
    system: 'https://www.aboutswitzerland.eda.admin.ch/en/direct-democracy',
    result: 'https://www.bk.admin.ch/dam/bk/de/dokumente/komm-ue/Buku2025/BUKU%202025_EN.pdf.download.pdf/BUKU%202025_EN.pdf#page=23',
    outcome: 'https://www.zas.admin.ch/de/13-altersrente-erste-auszahlung-im-dezember-2026',
  },
  {
    key: 'irish', year: 2015, Icon: IdentificationIcon, share: 73.06,
    system: 'https://www.electoralcommission.ie/referendums/',
    result: 'https://www.referendum.ie/archive/referendum-on-presidential-candidate-age-thirty-fifth-amendment-of-the-constitution-bill-2015/',
    outcome: 'https://www.electoralcommission.ie/referendum/marriage-referendum-and-age-of-presidential-candidates-referendum/',
  },
  {
    key: 'paris', year: 2023, Icon: MapPinIcon, share: 89.03,
    result: 'https://presse.paris.fr/communiques/10235',
    outcome: 'https://www.paris.fr/pages/pour-ou-contre-les-trottinettes-en-libre-service-23231',
  },
];

export default function WorldVotes() {
  const t = useTranslations('directDemocracy');
  return (
    <section id="world" className="scroll-mt-24">
      <h2 className="text-2xl font-bold">{t('world')}</h2>
      <p className="mt-2 mb-5 text-stone-600">{t('compare')}</p>
      <div className="grid gap-5 lg:grid-cols-3">
        {cases.map(({ key, year, Icon, share, system, result, outcome }) => (
          <article key={key} className="flex flex-col overflow-hidden rounded-2xl border border-brand-border bg-white">
            <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
              <div className="flex items-center gap-2 font-semibold text-copper">
                <Icon aria-hidden="true" className="h-6 w-6" />
                {t(key + '.place')} · {year}
              </div>
              <h3 className="text-xl font-bold leading-snug">{t(key + '.question')}</h3>
              <p>{t(key + '.method')}</p>
              <div className="mt-auto pt-2">
                <p className="text-2xl font-bold tabular-nums text-teal-900">{t(key + '.score')}</p>
                <div aria-hidden="true" className="my-2 h-2 rounded-full bg-stone-200">
                  <div className="h-full rounded-full bg-teal-700" style={{ width: share + '%' }} />
                </div>
                <p className="text-sm text-stone-600">{t('valid')}</p>
              </div>
            </div>
            <div className="space-y-3 border-t border-brand-border bg-stone-50 p-5 sm:p-6">
              <p>{t(key + '.change')}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-teal-900 underline underline-offset-4">
                {system && <a href={system}>{t('system')}</a>}
                <a href={result}>{t('data')}</a>
                <a href={outcome}>{t('outcome')}</a>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
