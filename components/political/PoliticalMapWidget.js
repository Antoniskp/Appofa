'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { ArrowRightIcon, MagnifyingGlassIcon, MapPinIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { locationAPI } from '@/lib/api/locations';
import { getElectoralDistrictId, loadMappedElectoralDistrictIds } from '@/lib/electoral-districts';
import { getProfileDistrictId } from '@/lib/parliamentary-districts';
import { loadParliamentarians, loadPoliticalCandidates, politicalPersonName } from '@/lib/political-map-data';
import { mapGeometryBounds, normalizeMapSearch } from '@/lib/map-utils';
import { mapLayerHref } from '@/lib/map-layers';
import districtsMetadata from '@/config/map-data/electoral-districts.metadata.json';
import ConsultationCommitment from './ConsultationCommitment';

const BaseMap = dynamic(() => import('@/components/map/BaseMap'), { ssr: false });
const DISTRICTS = [...districtsMetadata.electoralDistricts].sort((a, b) => a.name.localeCompare(b.name, 'el'));
const COUNTRY_BOUNDS = { north: 42, south: 34.7, east: 29.8, west: 19.2 };
const initialFeed = { loading: true, error: false, items: [] };

function PersonPreview({ person, registration }) {
  const t = useTranslations('politicalWidget');
  const name = politicalPersonName(person);
  const image = person.photo || person.avatar;
  const href = registration ? `/candidate-registrations/${registration.id}` : `/persons/${person.slug}`;
  const party = registration ? registration.isIndependent ? t('independent') : registration.partyName
    : person.politicalAffiliations?.find(item => item.organization)?.organization.name;
  return <li className="rounded-xl border border-brand-border bg-white p-2.5">
    <Link href={href} className="group flex items-start gap-2.5 rounded-lg" aria-label={t(registration ? 'openCampaign' : 'openProfile', { name })}>
      {image ? <Image src={image} alt="" width={36} height={36} unoptimized className="h-9 w-9 shrink-0 rounded-full object-cover" />
        : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ivory text-sm font-semibold text-copper" aria-hidden="true">{name.slice(0, 1)}</span>}
      <span className="min-w-0"><span className="block break-words text-sm font-semibold text-charcoal group-hover:text-copper">{name}</span>
        <span className="block break-words text-xs text-gray-600">{party || t('noParty')}</span>
        {registration && <span className="mt-1 block text-xs text-copper">{t('cycle', { cycle: registration.electionCycle && registration.electionCycle !== 'current' ? registration.electionCycle : t('unspecifiedCycle') })}</span>}
      </span>
    </Link>
    {registration && <ConsultationCommitment registration={registration} compact />}
  </li>;
}

export default function PoliticalMapWidget({ homeLocationId, homeLocation, electoralDistrictSlug }) {
  const t = useTranslations('politicalWidget');
  const mapText = useTranslations('homeMap');
  const id = useId();
  const [districtId, setDistrictId] = useState('');
  const [query, setQuery] = useState('');
  const [areaSearch, setAreaSearch] = useState({ loading: false, error: false, items: [] });
  const [suggestedDistricts, setSuggestedDistricts] = useState([]);
  const [areaStatus, setAreaStatus] = useState('');
  const [representatives, setRepresentatives] = useState(initialFeed);
  const [candidates, setCandidates] = useState(initialFeed);
  const [geojson, setGeojson] = useState(null);
  const [boundaryError, setBoundaryError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [desktop, setDesktop] = useState(false);
  const [mapRequested, setMapRequested] = useState(false);
  const mapFrame = useRef(null);
  const searchInput = useRef(null);
  const districtSelect = useRef(null);
  const manualSelection = useRef(false);
  const resolutionRequest = useRef(0);
  const savedDistrictId = getElectoralDistrictId(electoralDistrictSlug);
  const districts = useMemo(() => [...DISTRICTS, { id: 'district-state', name: mapText('electoral.state') }], [mapText]);
  const district = districts.find(item => item.id === districtId);
  const selectedFeature = geojson?.features.find(feature => feature.properties?.id === districtId);
  const focusTarget = useMemo(() => selectedFeature ? {
    bounds: mapGeometryBounds(selectedFeature),
    // Leave room for the 384px desktop preview and its gutter.
    paddingBottomRight: desktop ? [420, 40] : undefined,
  } : null, [selectedFeature, desktop]);
  const href = mapLayerHref('parliamentarians', districtId);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // People are only shown once a district is chosen, so fetch them on first selection
  // instead of on page load (the full MP roster is several hundred KB).
  const peopleNeeded = Boolean(districtId);
  const [peopleRequested, setPeopleRequested] = useState(false);
  useEffect(() => { if (peopleNeeded) setPeopleRequested(true); }, [peopleNeeded]);
  useEffect(() => {
    if (!peopleRequested) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    setRepresentatives(initialFeed); setCandidates(initialFeed);
    loadParliamentarians().then(items => { if (!cancelled) setRepresentatives({ loading: false, error: false, items }); })
      .catch(() => { if (!cancelled) setRepresentatives({ loading: false, error: true, items: [] }); });
    loadPoliticalCandidates(controller.signal).then(items => { if (!cancelled) setCandidates({ loading: false, error: false, items }); })
      .catch(() => { if (!cancelled) setCandidates({ loading: false, error: true, items: [] }); });
    return () => { cancelled = true; controller.abort(); };
  }, [peopleRequested, retry]);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') {
      setMapRequested(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setMapRequested(true);
        observer.disconnect();
      }
    }, { rootMargin: '250px' });
    observer.observe(mapFrame.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!mapRequested) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    setBoundaryError(false);
    fetch('/api/electoral-districts', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Boundaries unavailable');
      const body = await response.json();
      if (!Array.isArray(body.features) || !body.features.length) throw new Error('Boundaries unavailable');
      if (!cancelled) setGeojson(body);
    }).catch(() => { if (!cancelled) setBoundaryError(true); });
    return () => { cancelled = true; controller.abort(); };
  }, [mapRequested, retry]);

  const chooseDistrict = useCallback(value => {
    manualSelection.current = true; resolutionRequest.current += 1;
    setDistrictId(value); setQuery(''); setSuggestedDistricts([]); setAreaStatus('');
  }, []);

  const closePreview = () => {
    chooseDistrict('');
    districtSelect.current?.focus({ preventScroll: true });
  };

  const resolveArea = useCallback(async location => {
    const request = ++resolutionRequest.current;
    const direct = getElectoralDistrictId(location.slug);
    setSuggestedDistricts([]); setQuery(''); setDistrictId('');
    if (direct) { setDistrictId(direct); setQuery(''); setAreaStatus(''); return; }
    setAreaStatus('resolving');
    try {
      const matches = await loadMappedElectoralDistrictIds(location.id);
      if (request !== resolutionRequest.current) return;
      if (matches.length === 1) {
        setDistrictId(matches[0]); setQuery(''); setAreaStatus('');
      } else {
        setDistrictId(''); setSuggestedDistricts(matches);
        setAreaStatus(matches.length ? 'multipleDistricts' : 'chooseManually');
      }
    } catch { if (request === resolutionRequest.current) setAreaStatus('areaError'); }
  }, []);

  useEffect(() => {
    if (manualSelection.current) return;
    setSuggestedDistricts([]);
    setDistrictId(savedDistrictId || '');
    setAreaStatus('');
    if (!savedDistrictId && homeLocationId) resolveArea({ id: homeLocationId, slug: homeLocation?.slug });
    return () => { resolutionRequest.current += 1; };
  }, [savedDistrictId, homeLocationId, homeLocation?.slug, resolveArea]);
  useEffect(() => () => { resolutionRequest.current += 1; }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) { setAreaSearch({ loading: false, error: false, items: [] }); return; }
    let cancelled = false;
    setAreaSearch({ loading: true, error: false, items: [] });
    const timer = setTimeout(() => {
      locationAPI.getMapActivity({ search: term }).then(response => {
        if (!response?.success) throw new Error('Search unavailable');
        if (!cancelled) setAreaSearch({ loading: false, error: false, items: (response.locations || []).slice(0, 4) });
      }).catch(() => { if (!cancelled) setAreaSearch({ loading: false, error: true, items: [] }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);

  const districtMatches = query.trim().length >= 2 ? districts.filter(item => normalizeMapSearch(item.name).includes(normalizeMapSearch(query))).slice(0, 4) : [];
  const showSearchResults = query.trim().length >= 2;
  const mps = representatives.items.filter(person => getProfileDistrictId(person) === districtId);
  const campaigns = candidates.items.filter(item => item.districtId === districtId);
  const polygons = useMemo(() => geojson ? [{ id: 'political-widget-districts', geojson,
    style: { color: '#b5a598', weight: 1, fillColor: '#e9cbb9', fillOpacity: 0.35 },
    hoverStyle: { color: '#80462f', weight: 2, fillOpacity: 0.6 },
    styleFeature: (feature, style) => feature.properties?.id === districtId ? { ...style, color: '#80462f', weight: 2.5, fillColor: '#bc8868', fillOpacity: 0.65 } : style,
    // District names are bundled data, escaped before Leaflet inserts the tooltip.
    getTooltip: properties => String(properties.name || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]),
    fitBoundsOnClick: false,
    onFeatureClick: feature => chooseDistrict(feature.properties?.id || ''),
  }] : [], [geojson, districtId, chooseDistrict]);

  const renderPeople = (feed, people, isCandidate) => <section aria-label={t(isCandidate ? 'candidates' : 'representatives')} className="min-w-0">
    <div className="mb-2 flex items-center gap-2">
      <h4 className="text-sm font-semibold text-charcoal">{t(isCandidate ? 'candidates' : 'representatives')}</h4>
      {!feed.loading && !feed.error && <span className="ml-auto rounded-full bg-ivory px-2 py-1 text-xs font-semibold text-gray-600">{people.length}</span>}
    </div>
    {feed.loading ? <p role="status" className="text-xs text-gray-500">{t('loading')}</p> : feed.error ? <p role="alert" className="text-xs text-red-700">{t('peopleError')} <button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-9 underline">{mapText('retry')}</button></p>
      : people.length ? <ul className="space-y-2">{people.slice(0, 2).map(item => <PersonPreview key={item.id} person={isCandidate ? item.candidate : item} registration={isCandidate ? item : undefined} />)}</ul>
        : <p className="rounded-xl bg-ivory/50 p-3 text-xs leading-relaxed text-gray-500">{t(isCandidate ? 'emptyCandidates' : 'emptyRepresentatives')}</p>}
  </section>;

  return <div className="rounded-2xl border border-brand-border bg-white shadow-sm">
    <div className="relative z-10 rounded-t-2xl border-b border-brand-border bg-ivory/40 p-3 sm:p-4">
      <label htmlFor={`${id}-search`} className="mb-2 block text-sm font-semibold text-charcoal">{t('findDistrict')}</label>
      <div className="flex flex-wrap items-start gap-2">
        <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-auto" onKeyDown={event => {
          if (event.key === 'Escape' && showSearchResults) {
            searchInput.current?.focus();
            setQuery('');
          }
        }}>
          <div className="flex items-center gap-2 rounded-xl border border-brand-border bg-white px-3 focus-within:ring-2 focus-within:ring-copper">
            <MagnifyingGlassIcon className="h-5 w-5 shrink-0 text-copper" aria-hidden="true" />
            <input ref={searchInput} id={`${id}-search`} type="search" maxLength={100} value={query} onChange={event => { manualSelection.current = true; resolutionRequest.current += 1; setAreaStatus(''); setSuggestedDistricts([]); setQuery(event.target.value); }} placeholder={t('searchPlaceholder')} aria-controls={showSearchResults ? `${id}-matches` : undefined} className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm" />
          </div>
          {showSearchResults && <div id={`${id}-matches`} className="absolute inset-x-0 top-full mt-2 max-h-60 space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-brand-border bg-white p-2 shadow-lg" aria-live="polite">
            {districtMatches.map(item => <button key={item.id} type="button" onClick={() => { districtSelect.current?.focus(); chooseDistrict(item.id); }} className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-charcoal hover:bg-ivory focus-visible:bg-ivory">
              <span>{item.name}</span><span className="text-xs font-normal text-gray-600">{t('districtResult')}</span>
            </button>)}
            {areaSearch.items.map(location => <button key={location.id} type="button" onClick={() => { districtSelect.current?.focus(); resolveArea(location); }} className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-charcoal hover:bg-ivory focus-visible:bg-ivory">
              <span>{location.name_local || location.name}</span><span className="text-xs font-normal text-gray-600">{t(location.type === 'municipality' ? 'municipalityResult' : 'areaResult')}</span>
            </button>)}
            {areaSearch.loading && <p role="status" className="px-2.5 py-2 text-xs text-gray-600">{mapText('searching')}</p>}
            {areaSearch.error && <p className="px-2.5 py-2 text-xs text-gray-600">{t('areaError')}</p>}
            {!areaSearch.loading && !areaSearch.error && !areaSearch.items.length && !districtMatches.length && <p className="px-2.5 py-2 text-xs text-gray-600">{mapText('noAreas')}</p>}
          </div>}
        </div>
        <select ref={districtSelect} aria-label={t('districtSelect')} value={districtId} onChange={event => chooseDistrict(event.target.value)} className="min-h-11 min-w-0 max-w-full flex-1 truncate rounded-xl border border-brand-border bg-white px-3 text-sm text-charcoal sm:max-w-64">
          <option value="">{t('chooseDistrict')}</option>
          {districts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {(savedDistrictId || homeLocationId) && <button type="button" onClick={() => {
          if (savedDistrictId) chooseDistrict(savedDistrictId);
          else {
            manualSelection.current = true;
            resolveArea({ id: homeLocationId, slug: homeLocation?.slug });
          }
        }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 text-sm font-semibold text-copper hover:bg-ivory"><MapPinIcon aria-hidden="true" className="h-4 w-4" />{mapText('myArea')}</button>}
      </div>
      {areaStatus && <p role="status" className="mt-3 text-xs leading-relaxed text-gray-600">{t(areaStatus)}</p>}
      {suggestedDistricts.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{districts.filter(item => suggestedDistricts.includes(item.id)).map(item => <button key={item.id} type="button" onClick={() => { districtSelect.current?.focus(); chooseDistrict(item.id); }} className="min-h-11 rounded-xl border border-copper/30 bg-white px-3 text-xs font-semibold text-copper">{item.name}</button>)}</div>}
    </div>
    <div className="relative isolate overflow-hidden rounded-b-2xl">
      <div ref={mapFrame} className="relative isolate h-80 w-full bg-ivory sm:h-96 lg:h-[34rem]">
        {boundaryError ? <p role="alert" className="p-4 text-sm text-red-700">{t('mapError')} <button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-10 underline">{mapText('retry')}</button></p>
          : geojson ? <BaseMap center={[38.5, 23.8]} zoom={6} zoomAnimation={false} bounds={COUNTRY_BOUNDS} polygonLayers={polygons} className="h-full w-full" focusTarget={focusTarget} viewResetKey={selectedFeature ? 0 : 1} ariaLabel={t('mapLabel')} />
            : <p role="status" className="grid h-full place-items-center text-sm text-gray-600">{t('loadingMap')}</p>}
      </div>
      {district && <section aria-labelledby={`${id}-district`} onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) closePreview();
      }} className="relative flex min-w-0 flex-col border-t border-brand-border bg-white lg:absolute lg:right-4 lg:top-4 lg:max-h-[calc(100%_-_3.5rem)] lg:w-96 lg:rounded-2xl lg:border lg:shadow-xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-brand-border px-4 py-2">
          <h3 id={`${id}-district`} className="break-words text-xl font-semibold text-charcoal" aria-live="polite">{district.name}</h3>
          <button type="button" aria-label={t('closePreview')} onClick={closePreview} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-600 hover:bg-ivory hover:text-charcoal">
            <XMarkIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 px-4 py-3 lg:overflow-y-auto lg:overscroll-contain">
          {districtId === 'district-state' && <p className="mb-3 text-xs text-gray-600">{mapText('electoral.stateHint')}</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">{renderPeople(representatives, mps, false)}{renderPeople(candidates, campaigns, true)}</div>
          {campaigns.length > 0 && <p className="mt-3 text-xs leading-relaxed text-gray-600">{t('cycleNote')}</p>}
        </div>
        <div className="shrink-0 rounded-b-2xl border-t border-brand-border bg-ivory/40 p-3">
          <Link href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-charcoal px-3 text-sm font-semibold text-white hover:bg-copper">
            {t('exploreDistrict')}<ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
          </Link>
        </div>
      </section>}
    </div>
  </div>;
}
