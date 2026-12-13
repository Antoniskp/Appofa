'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { locationAPI, locationSectionAPI, suggestionAPI, geoAPI, candidateRegistrationAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { usePermissions } from '@/hooks/usePermissions';
import LocationSections from '@/components/LocationSections';
import LocationRoles from '@/components/LocationRoles';
import { currentLocationAnnouncements } from '@/lib/utils/locationActivity';
import LocationBreadcrumb from '@/components/locations/LocationBreadcrumb';
import LocationFinder from '@/components/locations/LocationFinder';
import LocationHeader, { LocationDetails } from '@/components/locations/LocationHeader';
import LocationReport from '@/components/locations/LocationReport';
import MunicipalActivity from '@/components/locations/MunicipalActivity';
import LocationContributionPrompt from '@/components/locations/LocationContributionPrompt';
import LocationEditForm from '@/components/locations/LocationEditForm';
import LocationTabs from '@/components/locations/LocationTabs';
import CountryFundingBanner from '@/components/locations/CountryFundingBanner';
import LocationMapExplorer from '@/components/locations/LocationMapExplorer';
import CommentsThread from '@/components/comments/CommentsThread';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import { VALID_TABS, DEFAULT_TAB } from '@/lib/constants/locations';

export async function buildLocationBreadcrumb(locationIdOrSlug) {
  const crumbs = [];
  const visitedKeys = new Set();

  let response = await locationAPI.getById(locationIdOrSlug);
  if (!response?.success || !response.location) {
    return [];
  }

  let current = response.location;
  while (current) {
    const currentKey = current.id ? `id:${current.id}` : current.slug ? `slug:${current.slug}` : null;
    if (currentKey && visitedKeys.has(currentKey)) break;
    if (currentKey) visitedKeys.add(currentKey);
    crumbs.unshift(current);

    if (current.parent) {
      current = current.parent;
      continue;
    }

    const parentId = current.parent_id ?? current.parentId;
    if (!parentId || visitedKeys.has(`id:${parentId}`)) break;

    response = await locationAPI.getById(parentId);
    if (!response?.success || !response.location) break;
    current = response.location;
  }

  return crumbs;
}

function hasMapGeometry(locationLike) {
  return Boolean(
    (locationLike?.lat && locationLike?.lng)
    || locationLike?.boundary_geojson
  );
}

export function shouldShowMainLocationMap({ location, children = [], secondaryLoading = false } = {}) {
  const hasOwnGeometry = hasMapGeometry(location);
  const hasChildGeometry = children.some(hasMapGeometry);

  if (secondaryLoading) return false;
  return hasOwnGeometry || hasChildGeometry;
}

export default function LocationDetailPage() {
  const t = useTranslations('placePage');
  const tCalendar = useTranslations('calendar');
  const tMunicipality = useTranslations('municipality');
  const tNav = useTranslations('nav');
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const mapPanel = searchParams.get('map');
  const mapRequested = mapPanel !== null;
  const reporting = mapPanel === 'report';
  const { error: toastError, success: toastSuccess } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { canManageLocations } = usePermissions();
  const isAuthenticated = !authLoading && !!user;
  const [entities, setEntities] = useState({ articles: [], users: [], polls: [], usersCount: 0, unclaimed: [], unclaimedCount: 0 });
  const [suggestions, setSuggestions] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [children, setChildren] = useState([]);
  const [siblings, setSiblings] = useState([]);
  const [breadcrumb, setBreadcrumb] = useState([]);
  const [homeBreadcrumb, setHomeBreadcrumb] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editedData, setEditedData] = useState({});
  const [boundaryValidation, setBoundaryValidation] = useState({ isValid: true });
  const [imageError, setImageError] = useState(false);
  const [sections, setSections] = useState([]);
  const [secondaryLoading, setSecondaryLoading] = useState(false);
  const [fundingData, setFundingData] = useState(null);
  const [fundingLoaded, setFundingLoaded] = useState(false);
  const [mapRefreshKey, setMapRefreshKey] = useState(0);
  const previousMap = useRef(null);

  const locationRequest = useRef(0);
  const mapNavigationTarget = useRef(null);
  useEffect(() => () => { locationRequest.current += 1; }, [params.slug]);

  const handleMapPanelChange = useCallback(panel => {
    const url = new URL(window.location.href);
    url.searchParams.set('map', panel);
    url.hash = 'location-map';
    window.history.replaceState(null, '', url);
  }, []);

  const setMap = (panel, replace = false) => {
    if (panel === 'report' && !reporting) previousMap.current = mapPanel;
    const url = new URL(window.location.href);
    if (panel) url.searchParams.set('map', panel);
    else url.searchParams.delete('map');
    url.hash = panel ? 'location-map' : 'location-content';
    mapNavigationTarget.current = url.hash.slice(1);
    if (url.href === window.location.href) document.getElementById(mapNavigationTarget.current)?.scrollIntoView();
    else if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  };

  // Derive active tab from URL query param
  const rawTab = searchParams.get('tab');
  const activeTab = VALID_TABS.includes(rawTab) ? rawTab : DEFAULT_TAB;

  const handleTabChange = (tab) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('tab', tab);
    next.delete('scope');
    window.history.replaceState(null, '', `${pathname}?${next.toString()}#location-content`);
  };

  const { data: location, loading, error, refetch } = useAsyncData(
    async () => {
      const locationResponse = await locationAPI.getById(params.slug);
      if (!locationResponse.success) {
        throw new Error('Location not found');
      }
      return locationResponse.location;
    },
    [params.slug],
    {
      onSuccess: async (loc) => {
        const requestId = ++locationRequest.current;
        // Reset secondary state to prevent stale data from previous location
        setEntities({ articles: [], users: [], polls: [], usersCount: 0, unclaimed: [], unclaimedCount: 0 });
        setSuggestions([]);
        setCandidates([]);
        setChildren([]);
        setSiblings([]);
        setSections([]);
        setImageError(false);
        setIsEditing(false);
        setFundingData(null);
        setFundingLoaded(false);
        previousMap.current = null;
        setSecondaryLoading(true);

        // Build breadcrumb
        const crumbs = [];
        let current = loc;
        while (current) {
          crumbs.unshift(current);
          current = current.parent;
        }
        setBreadcrumb(crumbs);

        // Initialize edited data
        setEditedData({
          name: loc.name,
          name_local: loc.name_local || '',
          code: loc.code || '',
          lat: loc.lat || '',
          lng: loc.lng || '',
          wikipedia_url: loc.wikipedia_url || '',
          population_override: loc.population_override != null ? String(loc.population_override) : '',
          boundary_geojson: loc.boundary_geojson || null,
          boundary_color: loc.boundary_color || '',
          map_default_center_lat: loc.map_default_center_lat != null ? String(loc.map_default_center_lat) : '',
          map_default_center_lng: loc.map_default_center_lng != null ? String(loc.map_default_center_lng) : '',
          map_default_zoom: loc.map_default_zoom != null ? String(loc.map_default_zoom) : '',
        });
        setBoundaryValidation({ isValid: true });

        // Use the resolved numeric ID for subsequent queries
        const locId = loc.id;
        // Fetch all secondary data in parallel
        const [entitiesRes, childrenRes, sectionsRes, suggestionsRes, siblingsRes, candidatesRes, descendantSuggestions] =
          await Promise.allSettled([
            // 0: linked entities/content
            locationAPI.getLocationEntities(locId),
            // 1: direct children (sort=mostUsers ensures userCount is included in the response)
            locationAPI.getAll({ parent_id: locId, sort: 'mostUsers' }),
            // 2: published location sections
            locationSectionAPI.getSections(locId),
            // 3: suggestions feed
            suggestionAPI.getAll({ locationId: locId, limit: 50 }),
            // 4: sibling locations (same parent)
            loc.parent?.id ? locationAPI.getAll({ view: 'directory', parent_id: loc.parent.id, limit: 500 }) : Promise.resolve({ success: true, locations: [] }),
            // 5: candidate registrations scoped to this location tree
            candidateRegistrationAPI.getAll({ locationId: locId, limit: 50 }),
            loc.children?.length
              ? suggestionAPI.getAll({ locationId: locId, locationScope: 'descendants', limit: 50 })
              : Promise.resolve({ success: true, data: [] }),
          ]);

        if (requestId !== locationRequest.current) return;

        if (entitiesRes.status === 'fulfilled' && entitiesRes.value.success) {
          setEntities({
            articles: entitiesRes.value.articles || [],
            users: entitiesRes.value.users || [],
            polls: entitiesRes.value.polls || [],
            usersCount: entitiesRes.value.usersCount || 0,
            unclaimed: entitiesRes.value.unclaimed || [],
            unclaimedCount: entitiesRes.value.unclaimedCount || 0,
          });
        } else if (entitiesRes.status === 'rejected') {
          console.error('Failed to load entities:', entitiesRes.reason);
        }

        if (childrenRes.status === 'fulfilled' && childrenRes.value.success) {
          setChildren(childrenRes.value.locations || []);
        } else if (childrenRes.status === 'rejected') {
          console.error('Failed to load child locations:', childrenRes.reason);
        }

        if (sectionsRes.status === 'fulfilled' && sectionsRes.value.success) {
          setSections(sectionsRes.value.sections || []);
        } else if (sectionsRes.status === 'rejected') {
          console.error('Failed to load sections:', sectionsRes.reason);
        }

        const proposalRows = [suggestionsRes, descendantSuggestions].flatMap(result =>
          result.status === 'fulfilled' && result.value?.success ? result.value.data || [] : []
        );
        const uniqueProposals = new Map(proposalRows.map(proposal => [proposal.id, proposal]));
        setSuggestions([...uniqueProposals.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));

        if (siblingsRes.status === 'fulfilled' && siblingsRes.value.success) {
          setSiblings((siblingsRes.value.locations || []).filter((item) => item.id !== locId));
        } else if (siblingsRes.status === 'rejected') {
          console.error('Failed to load sibling locations:', siblingsRes.reason);
        }

        if (candidatesRes.status === 'fulfilled' && candidatesRes.value.success) {
          setCandidates(candidatesRes.value.data?.registrations || []);
        } else if (candidatesRes.status === 'rejected') {
          console.error('Failed to load candidate registrations:', candidatesRes.reason);
        }

        setSecondaryLoading(false);
        if (loc.type === 'country') {
          geoAPI.getCountryFunding(loc.id)
            .then((res) => { if (requestId === locationRequest.current && res?.success) setFundingData(res.data); })
            .catch(() => {})
            .finally(() => { if (requestId === locationRequest.current) setFundingLoaded(true); });
        } else {
          setFundingLoaded(true);
        }
      },
      onError: (err) => {
        console.error('Failed to load location:', err);
        toastError(err || 'Location not found');
      }
    }
  );

  // Redirect numeric-ID URLs to canonical slug URLs
  useEffect(() => {
    if (!location?.slug) return;
    if (/^\d+$/.test(params.slug) && location.slug !== params.slug) {
      router.replace(`/locations/${location.slug}${window.location.search}${window.location.hash}`);
    }
  }, [location, params.slug, router]);

  // Build home breadcrumb from user's homeLocation (full parent chain)
  const homeLocationKey = user?.homeLocation?.id ?? user?.homeLocation?.slug;
  useEffect(() => {
    if (authLoading) return;
    if (!homeLocationKey) {
      setHomeBreadcrumb([]);
      return;
    }

    let cancelled = false;
    buildLocationBreadcrumb(homeLocationKey).then((crumbs) => {
      if (!cancelled) {
        setHomeBreadcrumb(crumbs);
      }
    }).catch(() => {
      if (!cancelled) {
        setHomeBreadcrumb([]);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authLoading, homeLocationKey]);

  const handleEdit = () => {
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    // Reset edited data to original values
    if (location) {
      setEditedData({
        name: location.name,
        name_local: location.name_local || '',
        code: location.code || '',
        lat: location.lat || '',
        lng: location.lng || '',
        wikipedia_url: location.wikipedia_url || '',
        population_override: location.population_override != null ? String(location.population_override) : '',
        boundary_geojson: location.boundary_geojson || null,
        boundary_color: location.boundary_color || '',
        map_default_center_lat: location.map_default_center_lat != null ? String(location.map_default_center_lat) : '',
        map_default_center_lng: location.map_default_center_lng != null ? String(location.map_default_center_lng) : '',
        map_default_zoom: location.map_default_zoom != null ? String(location.map_default_zoom) : '',
      });
      setBoundaryValidation({ isValid: true });
    }
  };

  const handleInputChange = (field, value) => {
    setEditedData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleSave = async () => {
    if (!location) return;

    // Validate required field
    if (!editedData.name || !editedData.name.trim()) {
      toastError('Location name is required');
      return;
    }

    // Validate coordinates
    const lat = editedData.lat !== '' ? parseFloat(editedData.lat) : null;
    const lng = editedData.lng !== '' ? parseFloat(editedData.lng) : null;

    if (editedData.lat !== '' && (isNaN(lat) || lat < -90 || lat > 90)) {
      toastError('Latitude must be a number between -90 and 90');
      return;
    }

    if (editedData.lng !== '' && (isNaN(lng) || lng < -180 || lng > 180)) {
      toastError('Longitude must be a number between -180 and 180');
      return;
    }

    const mapDefaultCenterLat = editedData.map_default_center_lat !== '' ? parseFloat(editedData.map_default_center_lat) : null;
    const mapDefaultCenterLng = editedData.map_default_center_lng !== '' ? parseFloat(editedData.map_default_center_lng) : null;
    const mapDefaultZoom = editedData.map_default_zoom !== '' ? parseInt(editedData.map_default_zoom, 10) : null;

    if (editedData.map_default_center_lat !== '' && (isNaN(mapDefaultCenterLat) || mapDefaultCenterLat < -90 || mapDefaultCenterLat > 90)) {
      toastError('Default map center latitude must be between -90 and 90');
      return;
    }
    if (editedData.map_default_center_lng !== '' && (isNaN(mapDefaultCenterLng) || mapDefaultCenterLng < -180 || mapDefaultCenterLng > 180)) {
      toastError('Default map center longitude must be between -180 and 180');
      return;
    }
    if (editedData.map_default_zoom !== '' && (isNaN(mapDefaultZoom) || mapDefaultZoom < 1 || mapDefaultZoom > 18)) {
      toastError('Default map zoom must be an integer between 1 and 18');
      return;
    }
    const hasDefaultLat = mapDefaultCenterLat != null;
    const hasDefaultLng = mapDefaultCenterLng != null;
    if (hasDefaultLat !== hasDefaultLng) {
      toastError('Default map center requires both latitude and longitude');
      return;
    }
    if ((hasDefaultLat || hasDefaultLng) && mapDefaultZoom == null) {
      toastError('Default map zoom is required when default center is set');
      return;
    }
    if (!hasDefaultLat && !hasDefaultLng && mapDefaultZoom != null) {
      toastError('Default map zoom requires default center latitude and longitude');
      return;
    }

    if (!boundaryValidation.isValid) {
      toastError('Please fix Boundary / GeoJSON validation errors before saving.');
      return;
    }

    if (editedData.boundary_color && !/^#[0-9A-Fa-f]{6}$/.test(editedData.boundary_color.trim())) {
      toastError('Boundary color must be a HEX value like #3b82f6');
      return;
    }

    // Validate Wikipedia URL if provided
    if (editedData.wikipedia_url && editedData.wikipedia_url.trim()) {
      try {
        const url = new URL(editedData.wikipedia_url);
        if (!url.hostname.endsWith('.wikipedia.org')) {
          toastError('Wikipedia URL must be from a Wikipedia domain (e.g., en.wikipedia.org)');
          return;
        }
      } catch {
        toastError('Please enter a valid Wikipedia URL');
        return;
      }
    }

    setIsSaving(true);
    try {
      const updateData = {
        name: editedData.name.trim(),
        name_local: editedData.name_local.trim() || null,
        code: editedData.code.trim() || null,
        lat,
        lng,
        wikipedia_url: editedData.wikipedia_url.trim() || null,
        boundary_geojson: editedData.boundary_geojson || null,
        boundary_color: editedData.boundary_color.trim() || null,
        map_default_center_lat: mapDefaultCenterLat,
        map_default_center_lng: mapDefaultCenterLng,
        map_default_zoom: mapDefaultZoom,
        population_override: (() => {
          if (editedData.population_override === '') return null;
          const v = parseInt(editedData.population_override, 10);
          return isNaN(v) ? null : v;
        })(),
      };

      const response = await locationAPI.update(location.id, updateData);
      
      if (response.success) {
        toastSuccess('Location updated successfully');
        setIsEditing(false);
        // Refetch the location data
        await refetch();
      } else {
        toastError(response.message || 'Failed to update location');
      }
    } catch (err) {
      console.error('Failed to update location:', err);
      toastError(err.message || 'Failed to update location');
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (loading || secondaryLoading || !location) return;
    const reveal = () => {
      const section = window.location.hash.slice(1);
      if (section === 'location-map' && !mapRequested) {
        const url = new URL(window.location.href);
        url.searchParams.set('map', 'issues');
        window.history.replaceState(null, '', url);
        return;
      }
      if (!section.startsWith('location-')) return;
      const target = document.getElementById(section);
      if (!target) return;
      const details = target.closest('details');
      if (details) details.open = true;
      target.scrollIntoView?.();
      if (mapNavigationTarget.current === section) {
        target.focus({ preventScroll: true });
        mapNavigationTarget.current = null;
      }
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [loading, secondaryLoading, location, mapRequested, reporting, activeTab]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <p className="text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  if (error || !location) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-red-600 mb-4">{error || 'Location not found'}</p>
        <Link href="/" className="inline-block mt-4 text-blue-600 hover:text-blue-800">
          ← {t('backHome')}
        </Link>
      </div>
    );
  }

  // Separate articles into news and regular articles (single iteration)
  const { newsArticles, regularArticles } = entities.articles.reduce(
    (acc, article) => {
      if (article.type === 'news') {
        acc.newsArticles.push(article);
      } else {
        acc.regularArticles.push(article);
      }
      return acc;
    },
    { newsArticles: [], regularArticles: [] }
  );

  // Filter out archived polls (single iteration)
  const activePolls = entities.polls.filter(poll => poll.status !== 'archived');
  const mapSummaryCounts = {
    polls: activePolls.length,
    suggestions: suggestions.length,
    users: entities.usersCount,
    candidates: candidates.length,
  };
  const hasContent = entities.articles.length > 0 || entities.polls.length > 0 || suggestions.length > 0 || candidates.length > 0;
  const showMainLocationMap = shouldShowMainLocationMap({ location, children, secondaryLoading });
  const isMunicipality = location.type === 'municipality';
  const tabLabel = (label, count) => count ? `${label} (${count})` : label;

  const TAB_LABELS = {
    recent: t('all'),
    events: tCalendar('events'),
    polls: tabLabel(tNav('polls'), activePolls.length),
    news: tabLabel(tNav('news'), newsArticles.length),
    articles: tabLabel(tNav('articles'), regularArticles.length),
    users: tabLabel(tNav('users'), entities.usersCount),
    unclaimed: tabLabel(t('profiles'), entities.unclaimedCount),
    candidates: tabLabel(tNav('candidates'), candidates.length),
    suggestions: tabLabel(t('problems'), suggestions.length),
    elections: t('elections'),
  };
  const visibleTabs = VALID_TABS.filter(tab => {
    if (activeTab === tab) return true;
    if (tab === 'unclaimed') return canManageLocations() && entities.unclaimedCount > 0;
    if (tab === 'candidates') return candidates.length > 0;
    return true;
  });

  const bodySections = sections.filter(s => s.isPublished);

  // Merge all news_sources sections into a single one to prevent duplicate boxes
  const mergedBodySections = (() => {
    const { newsSections, otherSections } = bodySections.reduce(
      (acc, s) => {
        if (s.type === 'news_sources') acc.newsSections.push(s);
        else acc.otherSections.push(s);
        return acc;
      },
      { newsSections: [], otherSections: [] }
    );
    if (newsSections.length <= 1) return bodySections;
    const merged = {
      ...newsSections[0],
      content: {
        sources: newsSections.flatMap(s => s.content?.sources || [])
      }
    };
    return [...otherSections, merged];
  })();
  const municipalContacts = isMunicipality ? mergedBodySections.filter(section =>
    (section.type === 'official_links' && section.content?.links?.length)
    || (section.type === 'contacts' && (section.content?.phones?.length || section.content?.emails?.length))
  ) : [];
  const announcements = mergedBodySections.filter(section => section.type === 'announcements' && currentLocationAnnouncements(section.content?.items || []).length);
  const localSections = isMunicipality
    ? mergedBodySections.filter(section => !['official_links', 'contacts', 'announcements'].includes(section.type))
    : mergedBodySections.filter(section => section.type !== 'announcements');
  const districts = children.filter(child => child.type === 'electoral_district');
  const actionClass = 'inline-flex min-h-11 items-center justify-center px-2 text-sm font-semibold text-copper hover:underline';
  const reportClass = 'inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-copper px-4 font-semibold text-white hover:bg-copper/90 sm:w-auto';
  const summaryClass = 'cursor-pointer py-3 font-semibold text-charcoal';
  const panelClass = 'rounded-2xl border border-brand-border bg-white px-4 py-1 sm:px-6';
  const municipalityActions = isMunicipality && (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <button type="button" className={reportClass} onClick={() => setMap('report')}>{tMunicipality('report')}</button>
      <Link href={`/suggestions/new?locationId=${location.id}`} className={actionClass}>{tMunicipality('propose')}</Link>
      {municipalContacts.length > 0 && <a href="#location-contacts" className={actionClass}>{tMunicipality('contact')}</a>}
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 py-3 sm:py-6">
      <div key={location.id} className="mx-auto max-w-5xl space-y-4 px-3 sm:px-6">
        <div id="location-overview" className="scroll-mt-24 rounded-2xl border border-brand-border bg-white px-4 pb-4 sm:px-6 sm:pb-6">
          {!isEditing && <LocationFinder location={location} childrenPlaces={children} home={homeBreadcrumb.at(-1)} siblings={siblings}
            mapAction={showMainLocationMap && !mapRequested && (
              <button type="button" className={actionClass} onClick={() => setMap('issues')}>{tMunicipality('showMap')}</button>
            )} />}
          {isEditing ? (
            <LocationEditForm
              location={location}
              editedData={editedData}
              isSaving={isSaving}
              onSave={handleSave}
              onCancel={handleCancelEdit}
              onInputChange={handleInputChange}
              onBoundaryValidationChange={setBoundaryValidation}
              onImageUploaded={() => {
                setImageError(false);
                refetch();
              }}
            />
          ) : (
            <LocationHeader
              location={location}
              imageError={imageError}
              setImageError={setImageError}
              canManageLocations={canManageLocations}
              onEdit={handleEdit}
              municipalityActions={municipalityActions}
            />
          )}
        </div>

        {!isEditing && <>
          {mapRequested && !secondaryLoading && (
            <div id="location-map" tabIndex={-1} className="scroll-mt-24">
              {reporting ? (
                <LocationReport key={location.id} location={location} childLocations={children} hasMap={showMainLocationMap}
                  isAuthenticated={isAuthenticated} onCancel={() => setMap(previousMap.current, true)}
                  onCreated={proposal => {
                    setSuggestions(prev => [proposal, ...prev]);
                    setMapRefreshKey(value => value + 1);
                    toastSuccess(t('published'));
                    setMap(showMainLocationMap ? 'issues' : null, true);
                  }} />
              ) : showMainLocationMap && <>
                <button type="button" className={actionClass} onClick={() => setMap(null)}>← {tMunicipality('backToList')}</button>
                <LocationMapExplorer key={location.id} panel={mapPanel || 'issues'} onPanelChange={handleMapPanelChange}
                  location={location} childLocations={children} breadcrumb={breadcrumb} summaryCounts={mapSummaryCounts}
                  refreshKey={mapRefreshKey} onReport={() => setMap('report')} />
              </>}
            </div>
          )}

          <div id="location-content" tabIndex={-1} className="scroll-mt-24">
            <LocationTabs key={location.id} sections={bodySections}
              location={location}
              scope={searchParams.get('scope') || ''}
              onScopeChange={scope => {
                const url = new URL(window.location.href);
                if (scope) url.searchParams.set('scope', scope);
                else url.searchParams.delete('scope');
                url.hash = 'location-content';
                window.history.replaceState(null, '', url);
              }}
              activeTab={activeTab}
              onTabChange={handleTabChange}
              activePolls={activePolls}
              newsArticles={newsArticles}
              regularArticles={regularArticles}
              entities={entities}
              suggestions={suggestions}
              candidates={candidates}
              isAuthenticated={isAuthenticated}
              locationIdentifier={location.slug || location.id}
              locationId={location.id}
              canManageLocations={canManageLocations()}
              TAB_LABELS={TAB_LABELS}
              visibleTabs={visibleTabs}
              loading={secondaryLoading}
              electionData={{
                locationId: location.id,
                locationType: location.type,
                isAuthenticated,
                currentUserId: user?.id ?? null,
              }}
            />
          </div>

          {isMunicipality && <details className={panelClass} key={`activity-${location.id}`}>
            <summary className={summaryClass}>{t('track')}</summary>
            <MunicipalActivity key={`${location.id}:${user?.id ?? 'guest'}:${user?.role ?? ''}`}
              locationId={location.id} refreshKey={mapRefreshKey} />
          </details>}

          {municipalContacts.length > 0 && <details className={panelClass}>
            <summary className={summaryClass}>{tMunicipality('services')}</summary>
            <section id="location-contacts" aria-label={tMunicipality('services')} className="scroll-mt-36 pb-4">
              <LocationSections sections={municipalContacts} compact />
            </section>
          </details>}
          {announcements.length > 0 &&
            <details className={panelClass}>
              <summary className={summaryClass}>{t('announcements')}</summary>
              <div id="location-announcements" className="scroll-mt-36"><LocationSections sections={announcements} /></div>
            </details>}
          <details className={panelClass}>
            <summary className={summaryClass}>{tMunicipality('discussion')}</summary>
            <div id="location-wall" className="scroll-mt-36 pb-4">
              <CommentsThread entityType="location" entityId={location.id} title={tMunicipality('discussion')}
                composerPlaceholder={t('write', { name: location.name_local || location.name })} emptyMessage={t('discuss')} />
            </div>
          </details>

          <details className={panelClass}>
            <summary className={summaryClass}>{t('about')}</summary>
            <div id="location-local-info" className="scroll-mt-36 space-y-4 pb-4">
              <LocationBreadcrumb breadcrumb={breadcrumb} homeBreadcrumb={homeBreadcrumb} />
              <LocationDetails location={location} />
              <div id="location-roles" className="scroll-mt-24 space-y-3">
                <LocationRoles key={location.id} locationId={location.id} heading={t('representatives')}
                  showEmptyState={canManageLocations()} canManageLocations={canManageLocations()} onEdit={handleEdit} />
              </div>
              <div className="flex flex-wrap gap-x-4">
                <Link className={actionClass} href={`/locations/${location.slug || location.id}?tab=elections#location-content`}>{t('elections')}</Link>
                {entities.unclaimedCount > 0 && <Link className={actionClass} href={`/locations/${location.slug || location.id}?tab=unclaimed#location-content`}>{t('profiles')}</Link>}
                <Link className={actionClass} href={`/events/new?locationId=${location.id}`}>{t('newEvent')}</Link>
              </div>
              {districts.length > 0 && <div>
                <h3 className="font-semibold">{t('districts')}</h3>
                {districts.map(place => <Link className={actionClass} key={place.id} href={`/locations/${place.slug || place.id}`}>{place.name_local || place.name}</Link>)}
              </div>}
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-600">
                {location.wikipedia_url && <a href={location.wikipedia_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">Wikipedia ↗</a>}
                {showMainLocationMap && (
                  <Link href={`/locations/${location.slug || location.id}?map=cameras#location-map`} className="text-blue-700 hover:underline">{tMunicipality('localCameras')}</Link>
                )}
                {!showMainLocationMap && <Link href={localSections.some(s => s.type === 'webcams') ? '#location-cameras' : '/cameras'} className="text-copper">{tMunicipality('localCameras')}</Link>}
                {!location.hasModerator && <Link href="/become-moderator" className="text-blue-700 hover:underline">Γίνε συντονιστής</Link>}
                {location.hasModerator && <span>Συντονιστής: {location.moderatorPreview?.username || 'Διαθέσιμος'}</span>}
              </div>
              <details className="text-sm text-gray-500">
                <summary className="cursor-pointer py-2">Στοιχεία περιοχής</summary>
                {location.code && <p>Κωδικός: {location.code}</p>}
                {location.lat != null && location.lng != null && <p>Συντεταγμένες: {location.lat}, {location.lng}</p>}
                {location.wikipedia_data_updated_at && <p>Ενημέρωση στοιχείων: {new Date(location.wikipedia_data_updated_at).toLocaleDateString('el-GR')}</p>}
              </details>
              {secondaryLoading ? (
                <SkeletonLoader type="card" count={2} />
              ) : (
                <>
                  {localSections.some(section => section.type === 'webcams') && (
                    <div id="location-cameras" className="scroll-mt-36">
                      <LocationSections sections={localSections.filter(section => section.type === 'webcams')} />
                    </div>
                  )}
                  <LocationSections sections={localSections.filter(section => section.type !== 'webcams')} />
                </>
              )}
              <LocationContributionPrompt location={location} />
            </div>
          </details>

          {location?.type === 'country' && fundingLoaded && (
            <div className="mb-6">
              <CountryFundingBanner
                funding={fundingData}
                locationName={location.name_local || location.name}
                hasContent={hasContent}
              />
            </div>
          )}
        </>}
      </div>
    </div>
  );
}
