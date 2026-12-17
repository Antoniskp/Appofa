'use client';

/**
 * LocationPickerMap — an interactive coordinate picker built on BaseMap.
 *
 * Renders a Leaflet map where the user can:
 *   - click anywhere to place / move a marker
 *   - drag the existing marker to refine the point
 *
 * The map starts at the selected point or a supplied default center, falling back to Greece.
 *
 * Props:
 *   lat       {number|string}  – current latitude  (may be '' or null for no initial marker)
 *   lng       {number|string}  – current longitude (may be '' or null for no initial marker)
 *   onChange  {function}       – called with { lat: number, lng: number } on every coordinate change
 *   className {string}         – override the map container class (default: 'h-64 w-full rounded-lg overflow-hidden')
 *   defaultCenter {object}     – optional { lat, lng, zoom } for an unset point
 *   focusTarget {object}       – a new device fix to inspect at street level
 *   hint      {string}         – optional localized instructions
 *
 * Architecture note:
 *   This component manages its own Leaflet marker directly rather than going through BaseMap's
 *   static `markers` array, because it needs a draggable marker with live drag callbacks.
 *   It still reuses BaseMap for the tile layer, attribution, and map initialisation logic.
 */

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { STANDARD_MAP_TILES } from '@/lib/map-tiles';
import { validMapCoordinate } from '@/lib/map-utils';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIconRetina from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import 'leaflet/dist/leaflet.css';

// Bundled PNGs can be URL strings (Turbopack) or Next image objects.
const assetUrl = asset => typeof asset === 'string' ? asset : asset.src;

const PICKER_ICON = L.icon({
  iconUrl: assetUrl(markerIcon),
  iconRetinaUrl: assetUrl(markerIconRetina),
  shadowUrl: assetUrl(markerShadow),
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

// Default view: Greece centre
const GREECE_CENTER = [38.5, 23.8];
const GREECE_ZOOM = 6;

export default function LocationPickerMap({ lat, lng, onChange, className, defaultCenter, focusTarget, hint }) {
  const hasCoords =
    validMapCoordinate(lat, -90, 90) && validMapCoordinate(lng, -180, 180);
  const { lat: centerLat, lng: centerLng, zoom: centerZoom = 12 } = defaultCenter || {};
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const initialCoordinatesRef = useRef({ hasCoords, lat, lng });
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Initialise the Leaflet map exactly once on mount.
  // `lat`/`lng` are intentionally NOT in the dependency array: this effect must run only
  // once so the map is not torn down and re-created on every coordinate change.
  // The second useEffect below is responsible for syncing the marker after mount.
  // `hasCoords`/`lat`/`lng` captured here are only used to set the *initial* view and
  // place the *initial* marker — subsequent changes are handled by the sync effect.
  useEffect(() => {
    const initialCoordinates = initialCoordinatesRef.current;
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      scrollWheelZoom: false,
      zoomControl: true,
    });

    // Shared key-free provider, attribution and zoom limits.
    L.tileLayer(STANDARD_MAP_TILES.url, STANDARD_MAP_TILES).addTo(map);

    map.attributionControl?.setPrefix(false);

    // Set initial view
    if (initialCoordinates.hasCoords) {
      map.setView([Number(initialCoordinates.lat), Number(initialCoordinates.lng)], 13);
    } else {
      map.setView(GREECE_CENTER, GREECE_ZOOM);
    }

    // Place initial marker if coordinates exist
    if (initialCoordinates.hasCoords) {
      const marker = L.marker([Number(initialCoordinates.lat), Number(initialCoordinates.lng)], {
        icon: PICKER_ICON,
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng().wrap();
        onChangeRef.current({ lat: pos.lat, lng: pos.lng });
      });

      markerRef.current = marker;
    }

    // Click on map → place / move marker
    map.on('click', (e) => {
      const { lat: clickLat, lng: clickLng } = e.latlng.wrap();

      if (markerRef.current) {
        markerRef.current.setLatLng([clickLat, clickLng]);
      } else {
        const marker = L.marker([clickLat, clickLng], {
          icon: PICKER_ICON,
          draggable: true,
        }).addTo(map);

        marker.on('dragend', () => {
          const pos = marker.getLatLng().wrap();
          onChangeRef.current({ lat: pos.lat, lng: pos.lng });
        });

        markerRef.current = marker;
      }

      onChangeRef.current({ lat: clickLat, lng: clickLng });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Intentionally empty deps: Leaflet map must only be initialised once.
    // Coordinate prop changes are handled by the sync useEffect below.
  }, []);

  useEffect(() => {
    if (!markerRef.current && validMapCoordinate(centerLat, -90, 90) && validMapCoordinate(centerLng, -180, 180)) {
      mapRef.current?.setView([Number(centerLat), Number(centerLng)], centerZoom);
    }
  }, [centerLat, centerLng, centerZoom]);

  // Keep marker position in sync when parent lat/lng change externally
  // (e.g. when a user types into the number inputs directly)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (hasCoords) {
      const pos = [Number(lat), Number(lng)];
      if (markerRef.current) {
        markerRef.current.setLatLng(pos);
      } else {
        const marker = L.marker(pos, { icon: PICKER_ICON, draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng().wrap();
          onChangeRef.current({ lat: p.lat, lng: p.lng });
        });
        markerRef.current = marker;
      }
      const useStreetZoom = focusTarget?.lat === pos[0] && focusTarget?.lng === pos[1];
      map.setView(pos, useStreetZoom ? 17 : Math.max(map.getZoom(), 10));
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, [lat, lng, hasCoords, focusTarget]);

  return (
    <div>
      <div
        ref={containerRef}
        className={className || 'h-64 w-full rounded-lg overflow-hidden'}
      />
      <p className="mt-1 text-xs text-gray-400">
        {hint ?? 'Κάνε κλικ στον χάρτη για να ορίσεις συντεταγμένες, ή σύρε το pin για να το μετακινήσεις.'}
      </p>
    </div>
  );
}
