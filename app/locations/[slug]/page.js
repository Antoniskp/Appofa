'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { civicQuestionAPI, locationAPI, locationSectionAPI, suggestionAPI, geoAPI, candidateRegistrationAPI } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { usePermissions } from '@/hooks/usePermissions';
import LocationSections from '@/components/LocationSections';
import { splitMunicipalContacts } from '@/lib/utils/municipalContacts';
import LocationRoles, { isGreekMepSection, RepresentativeDirectories } from '@/components/LocationRoles';
import LocationBreadcrumb from '@/components/locations/LocationBreadcrumb';
import LocationNavigation, { splitLocationChildren } from '@/components/locations/LocationNavigation';
import LocationHeader from '@/components/locations/LocationHeader';
import MunicipalActivity from '@/components/locations/MunicipalActivity';
import MunicipalPeople, { PEOPLE_TABS } from '@/components/locations/LocationPeople';
import { MunicipalCandidates, MunicipalResources, useMunicipalOverview } from '@/components/locations/MunicipalOverview';
import MunicipalNav, { LocationOverview } from '@/components/locations/MunicipalNav';
import MunicipalProjects from '@/components/locations/MunicipalProjects';
import LocationContributionPrompt from '@/components/locations/LocationContributionPrompt';
import LocationEditForm from '@/components/locations/LocationEditForm';
import LocationTabs, { MunicipalUpdates } from '@/components/locations/LocationTabs';
import CalendarView from '@/components/calendar/CalendarView';
import CountryFundingBanner from '@/components/locations/CountryFundingBanner';
import LocationMapExplorer from '@/components/locations/LocationMapExplorer';
import LocationChildrenExplorer from '@/components/locations/LocationChildrenExplorer';
import CommentsThread from '@/components/comments/CommentsThread';
import LoginLink from '@/components/ui/LoginLink';
import SuggestionPhotos from '@/components/suggestions/SuggestionPhotos';
import NearbySuggestions from '@/components/suggestions/NearbySuggestions';
import { MAP_ISSUE_TYPES } from '@/lib/constants/mapIssues';

const DEFAULT_MAP_ISSUE_FORM = {
  photos: [],
  mapIssueType: 'pothole',
  title: '',
  body: '',
  hideCreator: false,
};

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
  const tCalendar = useTranslations('calendar');
  const tQuestions = useTranslations('civicQuestions');
  const tMunicipality = useTranslations('municipality');
  const tNav = useTranslations('nav');
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const mapPanel = searchParams.get('map');
  const municipalMapOpen = mapPanel !== 'list';
  const { error: toastError, success: toastSuccess } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { canManageLocations } = usePermissions();
  const isAuthenticated = !authLoading && !!user;
  const [entities, setEntities] = useState({ articles: [], users: [], polls: [], usersCount: 0, unclaimed: [], unclaimedCount: 0 });
  const [candidates, setCandidates] = useState([]);
  const [children, setChildren] = useState([]);
  const { areas, districts, mapChildren } = useMemo(() => splitLocationChildren(children), [children]);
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
  const [uploadingIssuePhoto, setUploadingIssuePhoto] = useState(false);
  const [mapIssuePin, setMapIssuePin] = useState(null);
  const [mapIssueForm, setMapIssueForm] = useState(DEFAULT_MAP_ISSUE_FORM);
  const [isSubmittingMapIssue, setIsSubmittingMapIssue] = useState(false);
  const [isReportingMapIssue, setIsReportingMapIssue] = useState(false);
  const [mapRefreshKey, setMapRefreshKey] = useState(0);
  const [issueCount, setIssueCount] = useState(null);
  const [proposalCount, setProposalCount] = useState(null);
  const [projectCount, setProjectCount] = useState(null);

  const locationRequest = useRef(0);
  const mapNavigationTarget = useRef(null);
  useEffect(() => () => { locationRequest.current += 1; }, [params.slug]);

  const handleMapPanelChange = useCallback(panel => {
    const url = new URL(window.location.href);
    url.searchParams.set('map', panel);
    url.hash = 'location-map';
    window.history.replaceState(null, '', url);
  }, []);

  const setMunicipalMap = (panel, returnTab) => {
    const url = new URL(window.location.href);
    if (panel) url.searchParams.set('map', panel);
    else {
      url.searchParams.set('map', 'list');
      url.searchParams.set('tab', returnTab || (mapPanel === 'proposals' ? 'proposals' : 'issues'));
      url.searchParams.delete('scope');
      setIsReportingMapIssue(false);
      setMapIssuePin(null);
    }
    url.hash = panel ? 'location-map' : 'location-content';
    const target = url.hash.slice(1);
    if (Boolean(panel) !== municipalMapOpen) mapNavigationTarget.current = target;
    else {
      document.getElementById(target)?.scrollIntoView();
      document.getElementById(target)?.focus({ preventScroll: true });
    }
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
  };

  // Derive active tab from URL query param
  const rawTab = searchParams.get('tab');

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
        setIssueCount(null);
        setProposalCount(null);
        setProjectCount(null);
        setEntities({ articles: [], users: [], polls: [], usersCount: 0, unclaimed: [], unclaimedCount: 0 });
        setCandidates([]);
        setChildren([]);
        setSiblings([]);
        setSections([]);
        setImageError(false);
        setIsEditing(false);
        setMapIssuePin(null);
        setIsReportingMapIssue(false);
        setMapIssueForm(DEFAULT_MAP_ISSUE_FORM);
        setFundingData(null);
        setFundingLoaded(false);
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
        const [entitiesRes, childrenRes, sectionsRes, siblingsRes, candidatesRes] =
          await Promise.allSettled([
            // 0: linked entities/content
            locationAPI.getLocationEntities(locId, { updates: 'preview' }),
            // 1: direct children (sort=mostUsers ensures userCount is included in the response)
            locationAPI.getAllPages({ parent_id: locId, sort: 'mostUsers' }),
            // 2: published location sections
            locationSectionAPI.getSections(locId),
            // 3: peer locations share both the parent and the location type.
            locationAPI.getAllPages({ parent_id: loc.parent?.id ?? loc.parent_id ?? 'null', type: loc.type, view: 'picker' }),
            // 4: registrations for this location's elections
            candidateRegistrationAPI.getAll({ locationId: locId, includeDescendants: false, limit: 50 }),
          ]);

        if (requestId !== locationRequest.current) return;

        if (entitiesRes.status === 'fulfilled' && entitiesRes.value.success) {
          setEntities({
            articles: entitiesRes.value.articles || [],
            updateCounts: entitiesRes.value.updateCounts,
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

  const currentLocationId = location?.id;
  const { data: ballot } = useAsyncData(async () => {
    if (!currentLocationId) return null;
    const response = await civicQuestionAPI.getAll({ locationId: currentLocationId, status: 'open', limit: 1 });
    return response.success ? { id: currentLocationId, total: response.pagination?.total } : null;
  }, [currentLocationId, user?.id, user?.role]);
  const overview = useMunicipalOverview(currentLocationId, mapRefreshKey);
  const organizationCount = overview.data?.organizationCount;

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

  const handleMapIssueTypeChange = (mapIssueType) => {
    setMapIssueForm((prev) => ({ ...prev, mapIssueType }));
    setMapIssuePin((prev) => (prev ? { ...prev, mapIssueType } : prev));
  };

  const handleMapIssueMapClick = (lat, lng) => {
    if (!isAuthenticated) return;
    setMapIssuePin({
      lat,
      lng,
      mapIssueType: mapIssueForm.mapIssueType || DEFAULT_MAP_ISSUE_FORM.mapIssueType,
    });
  };

  const handleSubmitMapIssue = async (event) => {
    event.preventDefault();
    if (!location) return;
    if (!isAuthenticated) {
      toastError('Please sign in to post a local issue.');
      return;
    }
    if (uploadingIssuePhoto) return;
    if (!mapIssuePin) {
      toastError('Select a point on the map first.');
      return;
    }

    const title = mapIssueForm.title.trim();
    const body = mapIssueForm.body.trim();
    if (title.length < 5) {
      toastError('Title must be at least 5 characters.');
      return;
    }
    if (body.length < 10) {
      toastError('Details must be at least 10 characters.');
      return;
    }

    setIsSubmittingMapIssue(true);
    try {
      const response = await suggestionAPI.create({
        photos: mapIssueForm.photos,
        title,
        body,
        type: 'problem',
        locationId: location.id,
        visibility: 'public',
        voteRestriction: 'locals_only',
        category: 'map_issue',
        mapLat: mapIssuePin.lat,
        mapLng: mapIssuePin.lng,
        mapIssueType: mapIssueForm.mapIssueType || 'other',
        hideCreator: mapIssueForm.hideCreator,
      });

      if (!response?.success) {
        throw new Error(response?.message || 'Failed to post local issue.');
      }

      if (response.pendingReview) {
        setIsReportingMapIssue(false);
        toastSuccess(response.message);
        return;
      }
      setIsReportingMapIssue(false);
      setMapRefreshKey(value => value + 1);
      setMapIssuePin(null);
      setMapIssueForm(DEFAULT_MAP_ISSUE_FORM);
      toastSuccess('Local issue posted.');
    } catch (err) {
      console.error('Failed to post local issue:', err);
      toastError(err.message || 'Failed to post local issue.');
    } finally {
      setIsSubmittingMapIssue(false);
    }
  };

  // Old bookmarks can point at content now inside a hidden participation panel.
  useEffect(() => {
    if (!currentLocationId) return;
    function openLinkedPanel() {
      const url = new URL(window.location.href);
      const tab = url.hash === '#location-questions' ? 'council' : url.hash === '#location-issues' ? 'issues' : null;
      if (!tab || url.searchParams.get('tab') === tab) return;
      url.searchParams.set('tab', tab);
      url.searchParams.delete('scope');
      url.hash = 'location-content';
      window.history.replaceState(null, '', url);
      document.getElementById('location-content')?.scrollIntoView();
    }
    openLinkedPanel();
    window.addEventListener('hashchange', openLinkedPanel);
    return () => window.removeEventListener('hashchange', openLinkedPanel);
  }, [currentLocationId]);

  const legacyCalendar = rawTab === 'events';
  const legacyUpdate = ['news', 'articles'].includes(rawTab) ? rawTab : null;
  const peopleTab = PEOPLE_TABS.includes(rawTab) ? rawTab : null;
  useEffect(() => {
    if (loading || secondaryLoading || !location) return;
    let section = window.location.hash.slice(1);
    if (section === 'municipal-overview') {
      section = 'location-content';
      window.history.replaceState(null, '', window.location.search + '#' + section);
    }
    if (legacyCalendar && (!section || section === 'location-content')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('tab');
      url.searchParams.delete('scope');
      section = 'location-calendar';
      url.hash = section;
      window.history.replaceState(null, '', url);
    }
    if (legacyUpdate && (!section || section === 'location-content')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('tab');
      url.searchParams.set('updates', legacyUpdate);
      if (url.searchParams.has('scope')) {
        url.searchParams.set('updateScope', url.searchParams.get('scope'));
        url.searchParams.delete('scope');
      }
      section = 'location-updates';
      url.hash = section;
      window.history.replaceState(null, '', url);
    }
    // Older links addressed the people lists as participation tabs.
    if (peopleTab && (!section || section === 'location-content')) {
      section = 'location-people';
      window.history.replaceState(null, '', window.location.search + '#' + section);
    }
    if (section === 'location-map' && !municipalMapOpen) {
      const url = new URL(window.location.href);
      url.searchParams.set('map', 'issues');
      window.history.replaceState(null, '', url);
      return;
    }
    if (section.startsWith('location-')) {
      const target = document.getElementById(section);
      target?.scrollIntoView?.({ behavior: 'instant' });
      if (mapNavigationTarget.current === section) {
        target?.focus({ preventScroll: true });
        mapNavigationTarget.current = null;
      }
      // Reload restoration and layout shifts both change scrollY without user input.
      // Keep the shared anchor aligned until the visitor takes over.
      if (target && typeof ResizeObserver !== 'undefined') {
        const controller = new AbortController();
        const observer = new ResizeObserver(align);
        function stop() {
          controller.abort();
          observer.disconnect();
        }
        let alignedTop = target.getBoundingClientRect().top;
        function align() {
          if (window.location.hash !== '#' + section || !target.isConnected) return stop();
          if (Math.abs(target.getBoundingClientRect().top - alignedTop) > 1) {
            target.scrollIntoView({ behavior: 'instant' });
            alignedTop = target.getBoundingClientRect().top;
          }
        }
        const options = { signal: controller.signal, passive: true };
        for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange']) {
          window.addEventListener(event, stop, options);
        }
        window.addEventListener('scrollend', align, options);
        observer.observe(document.body);
        return stop;
      }
    }
  }, [loading, secondaryLoading, location, municipalMapOpen, organizationCount, issueCount, proposalCount, peopleTab, legacyUpdate, legacyCalendar]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <p className="text-gray-600">Loading location...</p>
      </div>
    );
  }

  if (error || !location) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-red-600 mb-4">{error || 'Location not found'}</p>
        <Link href="/" className="inline-block mt-4 text-blue-600 hover:text-blue-800">
          ← Back to Home
        </Link>
      </div>
    );
  }

  // Filter out archived polls (single iteration)
  const activePolls = entities.polls.filter(poll => poll.status !== 'archived');
  const hasContent = entities.articles.length > 0 || entities.polls.length > 0 || issueCount > 0 || proposalCount > 0 || candidates.length > 0;
  const showMainLocationMap = shouldShowMainLocationMap({ location, children: mapChildren, secondaryLoading });
  const isMunicipality = location.type === 'municipality';
  const contactsLabel = tMunicipality(isMunicipality ? 'shortcuts.municipality' : 'representatives');
  const questionKey = {
    country: 'area.parliament', municipality: 'area.municipality', prefecture: 'area.region',
  }[location.type] || 'list.title';
  const labels = {
    issues: tMunicipality('issues'),
    proposals: tMunicipality('proposals'),
    polls: tMunicipality('communityPolls'),
    council: tQuestions(questionKey),
  };
  const counts = {
    projects: projectCount,
    issues: issueCount,
    proposals: proposalCount,
    polls: secondaryLoading ? null : activePolls.length,
    council: ballot?.id === location.id ? ballot.total : null,
  };
  const tabLabel = (label, count) => Number.isInteger(count) ? `${label} (${count})` : label;
  const TAB_LABELS = {
    issues: tabLabel(labels.issues, counts.issues),
    proposals: tabLabel(labels.proposals, counts.proposals),
    polls: tabLabel(labels.polls, counts.polls),
    council: tabLabel(labels.council, counts.council),
    elections: tCalendar('categories.elections'),
    candidates: tabLabel(tNav('candidates'), candidates.length),
  };
  const visibleTabs = ['issues', 'proposals', 'polls', 'council', 'elections'];
  const requestedTab = rawTab === 'candidates' ? 'elections' : rawTab === 'suggestions' ? 'proposals' : rawTab;
  const resolvedActiveTab = visibleTabs.includes(requestedTab) ? requestedTab : visibleTabs[0];

  const defaultMapPanel = resolvedActiveTab === 'proposals' ? 'proposals' : 'issues';

  const bodySections = sections.filter(s => s.isPublished && !isGreekMepSection(location, s));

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
  const { people, contacts, documents } = splitMunicipalContacts(mergedBodySections, { extractProfiles: isMunicipality });
  const announcements = mergedBodySections.filter(section => section.type === 'announcements');
  const localSections = mergedBodySections.filter(section => !['official_links', 'contacts', 'announcements'].includes(section.type));
  const cameras = localSections.filter(section => section.type === 'webcams');
  const otherSections = localSections.filter(section => section.type !== 'webcams');
  const wikipediaLink = location.wikipedia_url && <a href={location.wikipedia_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">Wikipedia ↗</a>;
  const areaFacts = (
    <div className="space-y-1 text-sm text-gray-600">
      {location.code && <p>Κωδικός: {location.code}</p>}
      {location.lat != null && location.lng != null && <p>Συντεταγμένες: {location.lat}, {location.lng}</p>}
      {location.wikipedia_data_updated_at && <p>Ενημέρωση στοιχείων: {new Date(location.wikipedia_data_updated_at).toLocaleDateString('el-GR')}</p>}
    </div>
  );
  const sectionCard = "mb-6 space-y-5 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6";
  const councilQuestions = (
    <section aria-labelledby="location-questions" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 sm:p-5">
      <div>
        <h2 id="location-questions" className="scroll-mt-24 text-lg font-semibold text-slate-950">
          {tQuestions(questionKey)}
        </h2>
        <p className="mt-1 max-w-xl text-sm text-slate-700">{tQuestions('area.explain')}</p>
      </div>
      <div className="flex flex-wrap gap-2 text-sm font-semibold">
        <Link href={`/civic-questions?locationId=${location.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 text-white hover:bg-blue-800">{tQuestions('area.ballot')}{ballot?.id === location.id && Number.isInteger(ballot.total) && ` (${ballot.total})`}</Link>
        <Link href={`/civic-questions?locationId=${location.id}&status=closed`} className="inline-flex min-h-11 items-center rounded-lg border border-blue-200 bg-white px-4 text-blue-800 hover:bg-blue-100">{tQuestions('area.results')}</Link>
      </div>
    </section>
  );
  const roleSection = (
    <div id="location-roles" className="space-y-3 scroll-mt-24">
      <h3 className="sr-only">{tMunicipality('representatives')}</h3>
      <LocationRoles profiles={people} key={location.id} locationId={location.id} municipalText={isMunicipality ? tMunicipality : null}
        showEmptyState canManageLocations={canManageLocations()} onEdit={handleEdit} />
      <RepresentativeDirectories location={location} />
      {!secondaryLoading && <MunicipalCandidates showEmpty={canManageLocations()} location={location} candidates={candidates} />}
    </div>
  );
  const actionClass = 'inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50';
  const reportClass = 'inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800';
  const reportAction = showMainLocationMap && isAuthenticated ? (
    <button type="button" className={reportClass} onClick={() => { setMunicipalMap('issues'); setIsReportingMapIssue(true); }}>
      {tMunicipality('report')}
    </button>
  ) : (
    <Link href={`/suggestions/new?locationId=${location.id}&type=problem`} className={reportClass}>{tMunicipality('report')}</Link>
  );
  const proposalAction = (
    <Link href={`/suggestions/new?locationId=${location.id}`} className={actionClass}>{tMunicipality('propose')}</Link>
  );
  const headerActions = (
    <div className="flex flex-wrap gap-2">
      {reportAction}
      {proposalAction}
      <a href="#location-services" className={actionClass}>{tMunicipality(isMunicipality ? 'contact' : 'contactDetails')}</a>
    </div>
  );
  const participation = (
    <div id="location-content" tabIndex={-1} className="mb-8 space-y-3 scroll-mt-36">
      <h2 className="text-lg font-semibold text-gray-900">{tMunicipality('participation')}</h2>
      <LocationTabs
        location={location}
        scope={searchParams.get('scope') || ''}
        onScopeChange={scope => {
          const url = new URL(window.location.href);
          if (scope) url.searchParams.set('scope', scope);
          else url.searchParams.delete('scope');
          url.hash = 'location-content';
          window.history.replaceState(null, '', url);
        }}
        activityPanel={view => (
          <MunicipalActivity
            view={view}
            key={`${location.id}:${user?.id ?? 'guest'}:${user?.role ?? ''}`}
            locationId={location.id}
            actions={view === 'issues' ? reportAction : proposalAction}
            onCount={view === 'issues' ? setIssueCount : setProposalCount}
            refreshKey={mapRefreshKey}
            mapAvailable={showMainLocationMap}
            mapOpen={municipalMapOpen}
            onShowMap={() => setMunicipalMap(view)}
            onHideMap={() => setMunicipalMap(null, view)}
          />
        )}
        councilPanel={councilQuestions}
        activeTab={resolvedActiveTab}
        onTabChange={handleTabChange}
        activePolls={activePolls}
        entities={entities}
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
  );

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <LocationBreadcrumb breadcrumb={breadcrumb} homeBreadcrumb={homeBreadcrumb} />

        {/* Compact Location Header */}
        <div id="location-overview" className="rounded-3xl border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50 mb-6 scroll-mt-36 p-4 sm:p-6">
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
              actions={headerActions}
            />
          )}
          {!isEditing && <LocationNavigation key={location.id} parent={location.parent}
            siblings={siblings} areas={areas} districts={districts} hasMap={showMainLocationMap}
            onOpenMap={() => setMunicipalMap(municipalMapOpen && mapPanel ? mapPanel : defaultMapPanel)} />}
          {!isEditing && <LocationOverview isMunicipality={isMunicipality} labels={labels} counts={counts} />}
        </div>

        {/* Location overview, participation, representatives and information. */}
        {!isEditing && (
          <>
            <MunicipalNav key={`nav-${location.id}`} contactsLabel={contactsLabel} activeTab={resolvedActiveTab}
              labels={Object.fromEntries(visibleTabs.map(tab => [tab, TAB_LABELS[tab]]))}
              counts={{ updates: secondaryLoading ? null : entities.updateCounts?.all ?? entities.articles.length }}
              hasMap={showMainLocationMap} mapOpen={municipalMapOpen} onOpenMap={() => setMunicipalMap(defaultMapPanel)} />

            {participation}
            <MunicipalUpdates items={entities.articles} counts={entities.updateCounts} location={location} loading={secondaryLoading}
              filter={searchParams.get('updates') || legacyUpdate}
              scope={searchParams.get('updateScope') || (legacyUpdate ? searchParams.get('scope') : '')}
              onChange={(filter, scope) => {
                const url = new URL(window.location.href);
                if (filter === 'all') url.searchParams.delete('updates');
                else url.searchParams.set('updates', filter);
                if (scope) url.searchParams.set('updateScope', scope);
                else url.searchParams.delete('updateScope');
                url.hash = 'location-updates';
                window.history.replaceState(null, '', url);
              }} />
            <MunicipalProjects locationId={location.id} onCount={setProjectCount} />
            <section id="location-contacts" aria-labelledby="municipal-contacts-title" className={sectionCard}>
              <h2 id="municipal-contacts-title" className="text-xl font-semibold text-slate-950">{contactsLabel}</h2>
              {roleSection}
              <MunicipalPeople key={location.id} entities={entities} isAuthenticated={isAuthenticated}
                activeTab={peopleTab} loading={secondaryLoading} />
            </section>
            <MunicipalResources key={location.id} overview={overview} isMunicipality={isMunicipality} contacts={contacts} documents={documents}
              cameras={cameras} loading={secondaryLoading}
              cameraMapHref={showMainLocationMap ? `/locations/${location.slug || location.id}?map=cameras#location-map` : null}>
              {wikipediaLink}
              {areaFacts}
              <LocationSections sections={otherSections} />
            </MunicipalResources>

            {/* One explorer for local activity and the area's hierarchy. */}
            {showMainLocationMap && (
              <div id="location-map" tabIndex={-1} className="mb-8 scroll-mt-24" hidden={!municipalMapOpen}>
                {municipalMapOpen && (
                  <button type="button" className="mb-2 min-h-11 px-2 text-sm font-semibold text-blue-700 hover:underline" onClick={() => setMunicipalMap(null)}>
                    {tMunicipality('backToList')}
                  </button>
                )}
                {municipalMapOpen && <LocationMapExplorer
                    key={location.id}
                    panel={mapPanel || defaultMapPanel}
                    onPanelChange={handleMapPanelChange}
                    location={location}
                    childLocations={mapChildren}
                    breadcrumb={breadcrumb}
                    summaryCounts={counts}
                    summaryLabels={labels}
                    pendingIssuePin={mapIssuePin}
                    onMapClick={isAuthenticated ? handleMapIssueMapClick : undefined}
                    isAuthenticated={isAuthenticated}
                    reporting={isReportingMapIssue}
                    submitting={isSubmittingMapIssue}
                    refreshKey={mapRefreshKey}
                    onReportingChange={(value) => { setIsReportingMapIssue(value); if (!value) setMapIssuePin(null); }}
                    reportForm={
                  <form
                    onSubmit={handleSubmitMapIssue}
                    className="space-y-4"
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Τοπικό πρόβλημα</p>
                      <h3 className="mt-1 text-base font-semibold text-gray-900">
                        {mapIssuePin ? 'Το σημείο επιλέχθηκε' : 'Επίλεξε σημείο στον χάρτη'}
                      </h3>
                    </div>

                    <label className="block">
                      <span className="text-sm font-medium text-gray-700">Τύπος</span>
                      <select
                        value={mapIssueForm.mapIssueType}
                        onChange={(event) => handleMapIssueTypeChange(event.target.value)}
                        className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={!isAuthenticated || isSubmittingMapIssue}
                      >
                        {MAP_ISSUE_TYPES.map((issueType) => (
                          <option key={issueType.value} value={issueType.value}>
                            {({ pothole: 'Λακκούβα', neglected_building: 'Εγκαταλελειμμένο κτίριο', broken_lighting: 'Βλάβη φωτισμού', sidewalk_access: 'Πρόσβαση πεζοδρομίου', trash: 'Απορρίμματα', unsafe_crossing: 'Επικίνδυνη διάβαση', flooding: 'Πλημμύρα', illegal_dumping: 'Παράνομη απόρριψη', graffiti_vandalism: 'Βανδαλισμός', abandoned_vehicle: 'Εγκαταλελειμμένο όχημα', noise: 'Θόρυβος', other: 'Άλλο' })[issueType.value] || issueType.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-gray-700">Τίτλος</span>
                      <input
                        type="text"
                        value={mapIssueForm.title}
                        onChange={(event) => setMapIssueForm((prev) => ({ ...prev, title: event.target.value }))}
                        placeholder="Σπασμένο πεζοδρόμιο στον κεντρικό δρόμο"
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={!isAuthenticated || isSubmittingMapIssue}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium text-gray-700">Περιγραφή</span>
                      <textarea
                        value={mapIssueForm.body}
                        onChange={(event) => setMapIssueForm((prev) => ({ ...prev, body: event.target.value }))}
                        rows={4}
                        placeholder="Πρόσθεσε όσα χρειάζεται να γνωρίζει η περιοχή."
                        className="mt-1 block w-full resize-none rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        disabled={!isAuthenticated || isSubmittingMapIssue}
                      />
                    </label>

                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={mapIssueForm.hideCreator}
                        onChange={(event) => setMapIssueForm((prev) => ({ ...prev, hideCreator: event.target.checked }))}
                        className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        disabled={!isAuthenticated || isSubmittingMapIssue}
                      />
                      Ανώνυμη δημοσίευση
                    </label>

                    {isAuthenticated && <SuggestionPhotos photos={mapIssueForm.photos} onChange={photos => setMapIssueForm(prev => ({ ...prev, photos }))} onBusyChange={setUploadingIssuePhoto} disabled={isSubmittingMapIssue} />}
                    <NearbySuggestions lat={mapIssuePin?.lat} lng={mapIssuePin?.lng} />
                    {mapIssuePin && (
                      <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
                        {Number(mapIssuePin.lat).toFixed(5)}, {Number(mapIssuePin.lng).toFixed(5)}
                      </p>
                    )}

                    {isAuthenticated ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={isSubmittingMapIssue || uploadingIssuePhoto || !mapIssuePin}
                          className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                        >
                          {isSubmittingMapIssue ? 'Δημοσίευση…' : 'Δημοσίευση προβλήματος'}
                        </button>
                        {mapIssuePin && (
                          <button
                            type="button"
                            onClick={() => setMapIssuePin(null)}
                            className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50"
                            disabled={isSubmittingMapIssue}
                          >
                            Καθαρισμός
                          </button>
                        )}
                      </div>
                    ) : (
                      <LoginLink className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700">
                        Συνδέσου για δημοσίευση
                      </LoginLink>
                    )}
                  </form>
                    }
                />}
              </div>
            )}

            <div id="location-calendar" className="mb-8 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <CalendarView key={location.id} locationId={location.id} municipal intro={tCalendar('municipalIntro')} />
            </div>

            {announcements.length > 0 && (
              <div id="location-announcements" className="mb-6 scroll-mt-24">
                <LocationSections sections={announcements} />
              </div>
            )}

            <div id="location-wall" className={sectionCard}>
              <CommentsThread
                entityType="location"
                entityId={location.id}
                title={tMunicipality('discussion')}
                composerPlaceholder={`Γράψε για ${location.name_local || location.name}…`}
                emptyMessage="Ξεκίνα μια συζήτηση για την περιοχή."
              />
            </div>

            <div id="location-contributions" className={sectionCard}>
              <LocationContributionPrompt location={location} />
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-600">
                {!location.hasModerator && <Link href="/become-moderator" className="text-blue-700 hover:underline">Γίνε συντονιστής</Link>}
                {location.hasModerator && <span>Συντονιστής: {location.moderatorPreview?.username || 'Διαθέσιμος'}</span>}
              </div>
            </div>

            {location?.type === 'country' && fundingLoaded && (
              <div className="mb-6">
                <CountryFundingBanner
                  funding={fundingData}
                  locationName={location.name_local || location.name}
                  hasContent={hasContent}
                />
              </div>
            )}

            {!showMainLocationMap && <LocationChildrenExplorer
              location={location}
              parent={location.parent}
              siblings={siblings}
              children={mapChildren}
              loading={secondaryLoading}
              hideChildrenList
            />}

          </>
        )}
      </div>
    </div>
  );
}
