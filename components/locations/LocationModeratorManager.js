'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import {
  UserCircleIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  PlusIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { locationPlatformRoleAPI, authAPI } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function formatName(user) {
  if (!user) return '—';
  const native = [user.firstNameNative, user.lastNameNative].filter(Boolean).join(' ');
  const en = [user.firstNameEn, user.lastNameEn].filter(Boolean).join(' ');
  return native || en || user.username || `#${user.id}`;
}

// ---------------------------------------------------------------------------
// User search picker (re-used from LocationRoleManager pattern)
// ---------------------------------------------------------------------------
function UserSearchPicker({ onSelect, onClose, regional, delegateId }) {
  const t = useTranslations('regionalAdmin');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, []);

  useEffect(() => {
    if (!query.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = delegateId
          ? await authAPI.searchUsers({ search: query.trim(), limit: 20 })
          : await authAPI.getAdminUsers({ search: query, limit: regional ? 25 : 8, placeholder: 'false' });
        const items = res.data?.users || [];
        if (active) {
          setResults(items.filter(user => delegateId
            ? user.id !== delegateId
            : regional
              ? ['viewer', 'regional_admin'].includes(user.role)
              : ['viewer', 'moderator', 'admin'].includes(user.role)));
        }
      } catch {
        if (active) setSearchError(true);
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, regional, delegateId]);

  return (
    <div className="border border-gray-200 rounded-lg bg-white shadow-sm p-3 mt-2">
      <div className="flex items-center gap-2 mb-2">
        <div className="relative flex-1">
          <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setResults([]);
              setSearchError(false);
              setSearching(Boolean(e.target.value.trim()));
              setQuery(e.target.value);
            }}
            placeholder={t('searchAccounts')}
            aria-label={t('searchAccounts')}
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-gray-400 hover:text-gray-600 rounded"
          aria-label={t('close')}
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      </div>

      {searching && (
        <p className="text-xs text-gray-600 px-1 py-1" role="status">{t('searching')}</p>
      )}

      {searchError && <p className="text-xs text-red-700 px-1 py-1" role="alert">{t('loadError')}</p>}
      {!searching && !searchError && query.trim() && results.length === 0 && (
        <p className="text-xs text-gray-600 px-1 py-1">{t('noAccounts')}</p>
      )}

      {results.length > 0 && (
        <ul className="divide-y divide-gray-100 max-h-48 overflow-y-auto">
          {results.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => onSelect(u)}
                className="w-full text-left px-2 py-2 hover:bg-blue-50 flex items-center gap-2 text-sm transition-colors"
              >
                {u.avatar ? (
                  <Image src={u.avatar} alt="" width={48} height={48} className="h-6 w-6 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <UserCircleIcon className="h-6 w-6 text-gray-300 flex-shrink-0" />
                )}
                <span className="flex-1 min-w-0 truncate">
                  <span className="font-medium text-gray-900">{formatName(u)}</span>
                  {u.username && (
                    <span className="text-gray-400 ml-1.5">@{u.username}</span>
                  )}
                </span>
                {u.homeLocation && (
                  <span className="text-xs text-gray-400 flex-shrink-0">
                    {u.homeLocation.name}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function LocationModeratorManager({ locationId, roleKey = 'moderator', delegateId }) {
  const t = useTranslations('regionalAdmin');
  const regional = roleKey === 'regional_admin';
  const { success: toastSuccess, error: toastError } = useToast();
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPicker, setShowPicker] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    if (!locationId) return;
    setLoading(true);
    setLoadError(false);
    try {
      const res = await locationPlatformRoleAPI.listAssignments(locationId);
      if (res.success) {
        setAssignments(res.assignments.filter((a) => a.roleKey === roleKey));
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [locationId, roleKey]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (user) => {
    setShowPicker(false);
    setAdding(true);
    try {
      const res = await locationPlatformRoleAPI.addAssignment(locationId, user.id, roleKey);
      if (res.success) {
        toastSuccess(t('assigned'));
        setAssignments((prev) => [...prev, res.assignment]);
      }
    } catch (err) {
      toastError(err.message || t('assignmentError'));
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (assignment) => {
    setRemovingId(assignment.id);
    try {
      const res = await locationPlatformRoleAPI.removeAssignment(locationId, assignment.id);
      if (res.success) {
        toastSuccess(t('revoked'));
        setAssignments((prev) => prev.filter((a) => a.id !== assignment.id));
      }
    } catch (err) {
      toastError(err.message || t('assignmentError'));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div>
      {/* Header row */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
          <ShieldCheckIcon className="h-4 w-4 text-blue-500" />
          {t(regional ? 'regionalAdmins' : 'moderators')}
        </div>
        <button
          type="button"
          disabled={loading || loadError || adding}
          onClick={() => setShowPicker((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1 rounded-md hover:bg-blue-50 transition-colors"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {t('add')}
        </button>
      </div>

      {!regional && showPicker && <p className="mb-2 text-sm text-gray-600">
        Ο νέος συντονιστής χρειάζεται επιβεβαιωμένη δήλωση κατοικίας στην περιοχή ή σε δήμο της.
      </p>}
      {/* Search picker */}
      {showPicker && (
        <UserSearchPicker regional={regional} delegateId={delegateId} onSelect={handleAdd} onClose={() => setShowPicker(false)} />
      )}

      {/* List */}
      {loading ? (
        <p className="text-xs text-gray-600">{t('loading')}</p>
      ) : loadError ? (
        <p className="text-sm text-red-700" role="alert">{t('loadError')} <button type="button" className="underline" onClick={load}>{t('retry')}</button></p>
      ) : assignments.length === 0 ? (
        <p className="text-xs text-gray-400 italic">
          {t('noAssignments')}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2 mt-1">
          {assignments.map((a) => (
            <li
              key={a.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-sm font-medium bg-blue-50 text-blue-800 border border-blue-200"
            >
              {a.user?.avatar ? (
                <Image
                  src={a.user.avatar}
                  alt=""
                  width={40}
                  height={40}
                  className="h-5 w-5 rounded-full object-cover flex-shrink-0"
                />
              ) : (
                <UserCircleIcon className="h-4 w-4 text-blue-400 flex-shrink-0" />
              )}
              <span className="max-w-[140px] truncate">
                {formatName(a.user)}
                {a.user?.username && (
                  <span className="text-blue-500 font-normal ml-1">@{a.user.username}</span>
                )}
              </span>
              {a.userId !== delegateId && <button
                type="button"
                disabled={removingId !== null}
                onClick={() => handleRemove(a)}
                className="ml-0.5 text-blue-400 hover:text-red-500 rounded-full p-0.5 disabled:opacity-40 transition-colors"
                aria-label={t('removeAccount', { name: formatName(a.user) })}
              >
                <XMarkIcon className="h-3.5 w-3.5" />
              </button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
