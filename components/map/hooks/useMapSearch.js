'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { geoAPI } from '@/lib/api/geo';
import { locationAPI } from '@/lib/api/locations';
import { ALL_PIN_BOUNDS } from '@/lib/map-layers';
import { hasMapPoint } from '@/lib/map-utils';

const EMPTY = [];

export default function useMapSearch(locationId, isPolitical, kinds, filters, scope) {
  const filterKey = JSON.stringify(filters);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState({ query: '', locations: EMPTY, loading: false, error: false });
  const [retry, setRetry] = useState(0);
  const addressRequest = useRef(0);
  const [address, setAddress] = useState(null);

  useEffect(() => {
    if (isPolitical || !searchOpen) return;
    const term = query.trim();
    if (term.length < 2) { setSearch({ query: term, locations: EMPTY, loading: false, error: false }); return; }
    let cancelled = false;
    setSearch({ query: term, locations: EMPTY, loading: true, error: false });
    const timer = setTimeout(() => {
      locationAPI.getMapActivity({ search: term, locationId: scope || undefined, layer: kinds, ...JSON.parse(filterKey),
        detail: 'true', ...ALL_PIN_BOUNDS }).then(response => {
        if (!response.success) throw new Error('Search unavailable');
        if (!cancelled) setSearch({ query: term, locations: response.locations || EMPTY, items: response.items || EMPTY, loading: false, error: false });
      }).catch(() => { if (!cancelled) setSearch({ query: term, locations: EMPTY, loading: false, error: true }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, retry, isPolitical, searchOpen, kinds, filterKey, scope]);

  const clearAddress = useCallback(() => {
    addressRequest.current++;
    setAddress(null);
  }, []);
  const searchAddress = async () => {
    if (!locationId || query.trim().length < 3 || address?.loading) return;
    const request = ++addressRequest.current;
    setAddress({ loading: true });
    try {
      const response = await geoAPI.searchAddress(query.trim(), locationId);
      if (!response.success) throw new Error();
      if (request === addressRequest.current) setAddress({ results: response.data.filter(point => hasMapPoint(point)) });
    } catch {
      if (request === addressRequest.current) setAddress({ error: true });
    }
  };
  return { query, setQuery, searchOpen, setSearchOpen, search, retrySearch: () => setRetry(value => value + 1),
    address, clearAddress, searchAddress };
}
