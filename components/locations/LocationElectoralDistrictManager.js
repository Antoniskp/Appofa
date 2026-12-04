'use client';

import { useId, useState } from 'react';
import LocationSelector from '@/components/ui/LocationSelector';
import { useAsyncData } from '@/hooks/useAsyncData';
import { electoralDistrictAPI } from '@/lib/api/locations';

const DISTRICT_TYPES = ['electoral_district'];

export default function LocationElectoralDistrictManager({ locationId }) {
  const selectorId = useId();
  const [selectedDistrictId, setSelectedDistrictId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const { data: districts, loading, error, refetch } = useAsyncData(async () => {
    const response = await electoralDistrictAPI.getMunicipalityDistricts(locationId);
    if (!response?.success) throw new Error('Failed to load electoral districts.');
    return response.districts;
  }, [locationId], { initialData: [] });

  const alreadyLinked = districts.some(district => district.id === selectedDistrictId);

  const updateLink = async (mappingId) => {
    setSaving(true);
    setNotice(null);
    try {
      const response = mappingId
        ? await electoralDistrictAPI.removeMapping(locationId, mappingId)
        : await electoralDistrictAPI.addMapping(locationId, selectedDistrictId);
      if (!response?.success) throw new Error('Failed to save the electoral district link.');
      if (!mappingId) setSelectedDistrictId(null);
      setNotice({ message: mappingId ? 'Electoral district unlinked.' : 'Electoral district linked.' });
    } catch (err) {
      setNotice({ message: err.message, error: true });
    } finally {
      await refetch();
      setSaving(false);
    }
  };

  return (
    <fieldset disabled={saving} className="mb-6 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <legend className="px-1 text-sm font-semibold text-gray-900">Electoral Districts</legend>
      {loading ? (
        <p role="status" className="text-sm text-gray-600">Loading electoral districts…</p>
      ) : error ? (
        <div className="flex items-center gap-3 text-sm">
          <p role="alert" className="text-red-700">{error}</p>
          <button type="button" className="font-medium text-blue-700" onClick={() => refetch()}>Retry</button>
        </div>
      ) : districts.length ? (
        <ul className="mb-3 divide-y divide-gray-200">
          {districts.map(district => {
            const name = district.name_local || district.name;
            return (
              <li key={district.mappingId} className="flex items-center justify-between gap-3 py-2 text-sm text-gray-900">
                {name}
                <button
                  type="button"
                  aria-label={`Unlink ${name}`}
                  className="font-medium text-red-700 hover:underline disabled:opacity-50"
                  onClick={() => updateLink(district.mappingId)}
                >
                  Unlink
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mb-3 text-sm text-gray-600">No electoral districts linked.</p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1">
          <label htmlFor={selectorId} className="mb-1 block text-sm font-medium text-gray-700">Link an electoral district</label>
          <LocationSelector
            id={selectorId}
            value={selectedDistrictId}
            onChange={setSelectedDistrictId}
            placeholder="Select an electoral district"
            filterType="electoral_district"
            allowedTypes={DISTRICT_TYPES}
            searchOnServer
            allowClear={false}
          />
        </div>
        <button
          type="button"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          disabled={!selectedDistrictId || alreadyLinked || loading || !!error}
          onClick={() => updateLink()}
        >
          Link district
        </button>
      </div>
      <p className="mt-2 text-sm text-gray-600">Link changes are saved immediately.</p>
      {alreadyLinked && <p className="mt-2 text-sm text-gray-600">This electoral district is already linked.</p>}
      {notice && (
        <p role={notice.error ? 'alert' : 'status'} className={`mt-2 text-sm ${notice.error ? 'text-red-700' : 'text-green-700'}`}>
          {notice.message}
        </p>
      )}
    </fieldset>
  );
}
