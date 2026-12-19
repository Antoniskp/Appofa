'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { locationSectionAPI } from '@/lib/api';

export default function CameraStatusControl({ camera, canToggle = true, onToggle }) {
  const t = useTranslations('cameras');
  const [isUpdating, setUpdating] = useState(false);
  const [error, setError] = useState(null);
  const cameraWorking = camera.isWorking !== false;

  async function toggle() {
    setUpdating(true);
    setError(null);
    try {
      const result = await locationSectionAPI.updateCameraStatus(camera.sectionId, camera.index, !cameraWorking);
      if (!result?.success) throw new Error(result?.message || t('status_update_error'));
      onToggle(camera, result.camera?.isWorking ?? !cameraWorking);
    } catch (err) {
      setError(err?.message || t('status_update_error'));
    } finally {
      setUpdating(false);
    }
  }

  const statusLabel = cameraWorking ? t('status_available') : t('status_unavailable');
  const statusClass = cameraWorking
    ? 'bg-green-50 text-green-700 ring-green-600/20'
    : 'bg-red-50 text-red-700 ring-red-600/20';
  const dotClass = cameraWorking ? 'bg-green-500' : 'bg-red-500';

  if (!canToggle) {
    return (
      <span
        aria-label={statusLabel}
        title={statusLabel}
        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold ring-1 ring-inset ${statusClass}`}
      >
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
        {statusLabel}
      </span>
    );
  }

  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={cameraWorking}
        aria-busy={isUpdating}
        aria-label={t('toggle_status_aria', { label: camera.label || camera.title, status: statusLabel })}
        title={t('toggle_status_title', { status: statusLabel })}
        disabled={isUpdating}
        onClick={toggle}
        className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset hover:opacity-80 focus-visible:ring-2 disabled:cursor-wait disabled:opacity-60 ${statusClass}`}
      >
        <span aria-hidden="true" className={`flex h-4 w-7 rounded-full p-0.5 ${dotClass} ${cameraWorking ? 'justify-end' : 'justify-start'}`}>
          <span className="h-3 w-3 rounded-full bg-white" />
        </span>
        {statusLabel}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
