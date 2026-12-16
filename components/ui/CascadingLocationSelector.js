'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { locationAPI } from '@/lib/api';
import CurrentLocation from './CurrentLocation';

// Helper function to format location name with local name
const formatLocationName = (location) => {
  if (!location) return '';
  let name = location.name;
  if (location.name_local) {
    name += ` (${location.name_local})`;
  }
  return name;
};

export default function CascadingLocationSelector({ 
  value, 
  onChange, 
  placeholder,
  className = '',
  allowClear = true,
  suggestNearby = false,
  disabled = false
}) {
  const t = useTranslations('common');
  const id = useId();
  const [countries, setCountries] = useState([]);
  const [prefectures, setPrefectures] = useState([]);
  const [municipalities, setMunicipalities] = useState([]);
  
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [selectedPrefecture, setSelectedPrefecture] = useState(null);
  const [selectedMunicipality, setSelectedMunicipality] = useState(null);
  
  const [fetching, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resolving, setResolving] = useState(false);
  const loading = fetching || resolving;

  // Load countries on mount
  useEffect(() => {
    fetchCountries();
  }, []);

  // Restore an external selection (saved home, nearby choice or linked area).
  // The detail endpoint already includes its parents. Fetch both option lists together.
  useEffect(() => {
    if (!value) {
      setResolving(false);
      setSelectedCountry(null);
      setSelectedPrefecture(null);
      setSelectedMunicipality(null);
      setPrefectures([]);
      setMunicipalities([]);
      return;
    }
    if (value === selectedMunicipality?.id || value === selectedPrefecture?.id || value === selectedCountry?.id) return;
    let active = true;
    async function restore() {
      setResolving(true);
      setError('');
      try {
        const { location } = await locationAPI.getById(value);
        if (!active || !location) return;
        const town = location.type === 'municipality' ? location : null;
        const region = town?.parent || (location.type === 'prefecture' ? location : null);
        const country = region?.parent || (['country', 'international'].includes(location.type) ? location : null);
        const [regions, towns] = await Promise.all([
          country?.type === 'country' && locationAPI.getAll({ type: 'prefecture', parent_id: country.id }),
          region && locationAPI.getAll({ type: 'municipality', parent_id: region.id }),
        ]);
        if (!active) return;
        setSelectedMunicipality(town);
        setSelectedPrefecture(region);
        setSelectedCountry(country);
        setPrefectures(regions?.locations || []);
        setMunicipalities(towns?.locations || []);
      } catch (err) {
        if (active) setError(err.message || 'Failed to load selected location');
      } finally {
        if (active) setResolving(false);
      }
    }
    restore();
    return () => { active = false; };
  }, [value, selectedMunicipality?.id, selectedPrefecture?.id, selectedCountry?.id]);

  const fetchCountries = async () => {
    setLoading(true);
    setError('');
    try {
      // Fetch both international and country type locations
      const [internationalResponse, countriesResponse] = await Promise.all([
        locationAPI.getAll({ type: 'international' }),
        locationAPI.getAll({ type: 'country' })
      ]);
      
      const internationalLocations = internationalResponse.success ? (internationalResponse.locations || []) : [];
      const allCountries = countriesResponse.success ? (countriesResponse.locations || []) : [];
      
      // Combine international locations with countries
      setCountries([...internationalLocations, ...allCountries]);
    } catch (err) {
      setError(err.message || 'Failed to load countries');
    } finally {
      setLoading(false);
    }
  };

  const fetchPrefectures = async (countryId) => {
    setLoading(true);
    setError('');
    try {
      const response = await locationAPI.getAll({ type: 'prefecture', parent_id: countryId });
      if (response.success) {
        setPrefectures(response.locations || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load prefectures');
    } finally {
      setLoading(false);
    }
  };

  const fetchMunicipalities = async (prefectureId) => {
    setLoading(true);
    setError('');
    try {
      const response = await locationAPI.getAll({ type: 'municipality', parent_id: prefectureId });
      if (response.success) {
        setMunicipalities(response.locations || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load municipalities');
    } finally {
      setLoading(false);
    }
  };

  const handleCountryChange = (e) => {
    const countryValue = e.target.value;
    
    if (!countryValue) {
      setSelectedCountry(null);
      setSelectedPrefecture(null);
      setSelectedMunicipality(null);
      setPrefectures([]);
      setMunicipalities([]);
      onChange(null);
      return;
    }
    
    const country = countries.find(c => c.id === parseInt(countryValue));
    setSelectedCountry(country);
    setSelectedPrefecture(null);
    setSelectedMunicipality(null);
    setMunicipalities([]);
    setPrefectures([]);
    
    // If it's an international location, don't try to load prefectures
    if (country?.type === 'international') {
      onChange(country.id);
      return;
    }
    
    // Load prefectures for Greece or other countries
    fetchPrefectures(country.id);
    
    // If country is selected but no prefecture/municipality, return country id
    onChange(country.id);
  };

  const handlePrefectureChange = (e) => {
    const prefectureValue = e.target.value;
    
    if (!prefectureValue) {
      setSelectedPrefecture(null);
      setSelectedMunicipality(null);
      setMunicipalities([]);
      // Return to country level
      onChange(selectedCountry?.id || null);
      return;
    }
    
    const prefecture = prefectures.find(p => p.id === parseInt(prefectureValue));
    setSelectedPrefecture(prefecture);
    setSelectedMunicipality(null);
    
    // Load municipalities
    fetchMunicipalities(prefecture.id);
    
    // Return prefecture id
    onChange(prefecture.id);
  };

  const handleMunicipalityChange = (e) => {
    const municipalityValue = e.target.value;
    
    if (!municipalityValue) {
      setSelectedMunicipality(null);
      // Return to prefecture level
      onChange(selectedPrefecture?.id || null);
      return;
    }
    
    const municipality = municipalities.find(m => m.id === parseInt(municipalityValue));
    setSelectedMunicipality(municipality);
    
    // Return municipality id
    onChange(municipality.id);
  };

  const handleClear = () => {
    setSelectedCountry(null);
    setSelectedPrefecture(null);
    setSelectedMunicipality(null);
    setPrefectures([]);
    setMunicipalities([]);
    onChange(null);
  };

  const isInternational = selectedCountry?.type === 'international';

  return (
    <div className={`space-y-3 ${className}`}>
      {suggestNearby && <CurrentLocation locationId={value} mode="area" disabled={disabled || loading}
        onSelect={({ locationId }) => onChange(locationId)} />}
      {error && (
        <div role="alert" className="text-sm text-red-600">{error}</div>
      )}
      
      {/* Country Dropdown */}
      <div>
        <label htmlFor={`${id}-country`} className="block text-sm font-medium text-gray-700 mb-1">
          {t('location_selector.label_country')}
        </label>
        <div className="flex gap-2">
          <select
            id={`${id}-country`}
            value={selectedCountry?.id || ''}
            onChange={handleCountryChange}
            className="min-w-0 flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
            disabled={disabled || loading}
          >
            <option value="">{placeholder || t('location_selector.select_country')}</option>
            {countries.map((country) => (
              <option key={country.id} value={country.id}>
                {formatLocationName(country)}
              </option>
            ))}
          </select>
          {allowClear && selectedCountry && (
            <button
              type="button"
              onClick={handleClear}
              disabled={disabled || loading}
              className="px-3 py-2 text-gray-400 hover:text-gray-600 border border-gray-300 rounded-md"
              aria-label="Clear selection"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Prefecture Dropdown - Only show if country is selected and not international */}
      {selectedCountry && !isInternational && (
        <div>
          <label htmlFor={`${id}-prefecture`} className="block text-sm font-medium text-gray-700 mb-1">
            {t('location_selector.label_prefecture')}
          </label>
          <select
            id={`${id}-prefecture`}
            value={selectedPrefecture?.id || ''}
            onChange={handlePrefectureChange}
            className="w-full px-4 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
            disabled={disabled || loading || prefectures.length === 0}
          >
            <option value="">{t('location_selector.select_prefecture')}</option>
            {prefectures.map((prefecture) => (
              <option key={prefecture.id} value={prefecture.id}>
                {formatLocationName(prefecture)}
              </option>
            ))}
          </select>
          {prefectures.length === 0 && !loading && (
            <p className="mt-1 text-xs text-gray-500">{t('location_selector.no_prefectures')}</p>
          )}
        </div>
      )}

      {/* Municipality Dropdown - Only show if prefecture is selected */}
      {selectedPrefecture && !isInternational && (
        <div>
          <label htmlFor={`${id}-city`} className="block text-sm font-medium text-gray-700 mb-1">
            {t('location_selector.label_city')}
          </label>
          <select
            id={`${id}-city`}
            value={selectedMunicipality?.id || ''}
            onChange={handleMunicipalityChange}
            className="w-full px-4 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
            disabled={disabled || loading || municipalities.length === 0}
          >
            <option value="">{t('location_selector.select_city')}</option>
            {municipalities.map((municipality) => (
              <option key={municipality.id} value={municipality.id}>
                {formatLocationName(municipality)}
              </option>
            ))}
          </select>
          {municipalities.length === 0 && !loading && (
            <p className="mt-1 text-xs text-gray-500">{t('location_selector.no_municipalities')}</p>
          )}
        </div>
      )}

      {loading && (
        <div className="text-sm text-gray-500">{t('loading')}</div>
      )}

      {/* Display selected location summary */}
      {selectedCountry && (
        <div className="text-sm text-gray-600">
          <strong>{t('location_selector.selected_label')}:</strong>{' '}
          {selectedMunicipality ? (
            <>
              {formatLocationName(selectedMunicipality)}
              {' → '}
              {selectedPrefecture?.name}
              {' → '}
              {selectedCountry.name}
            </>
          ) : selectedPrefecture ? (
            <>
              {formatLocationName(selectedPrefecture)}
              {' → '}
              {selectedCountry.name}
            </>
          ) : (
            selectedCountry.name
          )}
        </div>
      )}
    </div>
  );
}
