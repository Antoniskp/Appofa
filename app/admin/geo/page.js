'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminHeader from '@/components/admin/AdminHeader';
import ProductAnalyticsPanel from '@/components/admin/ProductAnalyticsPanel';
import SkeletonLoader from '@/components/ui/SkeletonLoader';
import Modal, { ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/components/ToastProvider';
import { usePermissions } from '@/hooks/usePermissions';
import { useAsyncData } from '@/hooks/useAsyncData';
import { addIpRule, geoAdminAPI, listIpRules } from '@/lib/api';
import { addCountryRule, getSettings, listCountryRules, removeCountryRule, updateSetting } from '@/lib/api/geoAccess';

const PERIODS = [
  { key: '7d', label: '7 ημέρες' },
  { key: '30d', label: '30 ημέρες' },
  { key: 'all', label: 'Όλο το ιστορικό' },
];
const LOG_RETENTION_OPTIONS = [1, 30, 90, 180];
const TRAFFIC_FILTERS = [
  { key: 'human', label: 'Άνθρωποι / άγνωστο' },
  { key: 'crawler', label: 'Ρομπότ' },
  { key: 'suspected', label: 'Ύποπτος αυτοματισμός' },
  { key: 'all', label: 'Όλα' },
];

const STATUS_META = {
  unlocked: { label: 'Ξεκλείδωτη', className: 'bg-emerald-100 text-emerald-700' },
  funding: { label: 'Χρηματοδότηση', className: 'bg-amber-100 text-amber-700' },
  locked: { label: 'Κλειδωμένη', className: 'bg-gray-200 text-gray-700' },
  none: { label: 'Χωρίς εγγραφή', className: 'bg-blue-100 text-blue-700' },
};

const ISO2_RE = /^[A-Z]{2}$/;
const INVALID_FLAG_CODES = new Set(['XX', 'T1']);

const isValidCountryCode = (code) => {
  if (!code) return false;
  const upper = String(code).toUpperCase();
  return ISO2_RE.test(upper) && !INVALID_FLAG_CODES.has(upper);
};

const UnknownFlag = () => <span title="Άγνωστη χώρα" aria-label="Άγνωστη χώρα">🌍</span>;

function CountryFlag({ code }) {
  const [failed, setFailed] = useState(false);
  if (!isValidCountryCode(code) || failed) {
    return <UnknownFlag />;
  }
  const upper = String(code).toUpperCase();
  return (
    <Image
      src={`https://flagcdn.com/16x12/${upper.toLowerCase()}.png`}
      width={16}
      height={12}
      sizes="16px"
      alt={`Σημαία ${upper}`}
      title={upper}
      aria-label={`Σημαία ${upper}`}
      style={{ display: 'inline', verticalAlign: 'middle' }}
      onError={() => setFailed(true)}
    />
  );
}

const euro = (value) => Number(value || 0).toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ACCESS_ACTION_OPTIONS = [
  { value: 'allow', label: 'Επιτρέπεται' },
  { value: 'block', label: 'Αποκλεισμός' },
  { value: 'redirect', label: 'Ανακατεύθυνση' },
];
// Countries that must never be blocked from this page (the platform's core audience).
const PROTECTED_COUNTRY_CODES = new Set(['GR']);

let regionNames = null;
try {
  regionNames = new Intl.DisplayNames(['el'], { type: 'region' });
} catch {
  regionNames = null;
}

const getCountryName = (code) => {
  if (!isValidCountryCode(code) || !regionNames) return null;
  try {
    return regionNames.of(String(code).toUpperCase()) || null;
  } catch {
    return null;
  }
};

const resolveCountryLabel = (code, name) =>
  (code ? getCountryName(String(code).toUpperCase()) : null) || name || code || 'Άγνωστη χώρα';

function GeoAdminContent() {
  const router = useRouter();
  const { isAdmin } = usePermissions();
  const { addToast } = useToast();
  const [activeTab, setActiveTab] = useState('traffic');
  const [period, setPeriod] = useState('7d');
  const [trafficFilter, setTrafficFilter] = useState('human');
  const [hideMine, setHideMine] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [detailPage, setDetailPage] = useState(0);
  const [groupVisits, setGroupVisits] = useState(true);
  const [isFundingModalOpen, setIsFundingModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isBlockingIp, setIsBlockingIp] = useState(null);
  const [isAddingCountryRule, setIsAddingCountryRule] = useState(false);
  const [isRemovingCountryRule, setIsRemovingCountryRule] = useState(null);
  const [countryRuleForm, setCountryRuleForm] = useState({ countryCode: '', reason: '', redirectPath: '' });
  const [isSavingAccessSettings, setIsSavingAccessSettings] = useState(false);
  const [accessSettingsForm, setAccessSettingsForm] = useState({
    unknownCountryAction: 'allow',
    unknownCountryRedirectPath: '/unknown-country',
    noIpAction: 'allow',
    noIpRedirectPath: '/unknown-country',
  });
  const [countryFilter, setCountryFilter] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [clearOlderThanDays, setClearOlderThanDays] = useState('90');
  const [isClearingLogs, setIsClearingLogs] = useState(false);
  const [isClearingAllLogs, setIsClearingAllLogs] = useState(false);
  const [fundingForm, setFundingForm] = useState({
    id: null,
    locationId: '',
    goalAmount: '500',
    donationUrl: '',
    status: 'locked',
    notes: '',
  });

  useEffect(() => {
    if (!isAdmin) {
      router.replace('/');
    }
  }, [isAdmin, router]);

  const { data: visits, loading: visitsLoading, refetch: refetchVisits } = useAsyncData(
    async () => {
      const res = await geoAdminAPI.getVisits({ period, hideMine, trafficType: trafficFilter,
        ...(countryFilter ? { countryCode: countryFilter } : {}),
        ...(groupVisits && expanded ? { expanded, detailPage } : {}) });
      if (!res?.success) throw new Error(res?.message || 'Αποτυχία φόρτωσης επισκεψιμότητας.');
      return res.data || {
        totalVisits: 0, byCountry: [], topPaths: [], recentVisits: [], trafficSummary: {}, crawlerGroups: [], ipGroups: [],
      };
    },
    // In ungrouped mode the row details are already loaded, so expanding must not refetch.
    [period, hideMine, trafficFilter, groupVisits, groupVisits ? expanded : null, groupVisits ? detailPage : 0, countryFilter],
    {
      initialData: {
        totalVisits: 0, byCountry: [], topPaths: [], recentVisits: [], trafficSummary: {}, crawlerGroups: [], ipGroups: [],
      },
      onError: (message) => addToast(message || 'Αποτυχία φόρτωσης επισκεψιμότητας.', { type: 'error' }),
    }
  );

  const { data: countries, loading: countriesLoading, refetch: refetchCountries } = useAsyncData(
    async () => {
      const res = await geoAdminAPI.getCountries();
      if (!res?.success) throw new Error(res?.message || 'Αποτυχία φόρτωσης χωρών.');
      return res.data || [];
    },
    [],
    {
      initialData: [],
      onError: (message) => addToast(message || 'Αποτυχία φόρτωσης χωρών.', { type: 'error' }),
    }
  );

  const { data: fundingRecords, loading: fundingLoading, refetch: refetchFunding } = useAsyncData(
    async () => {
      const res = await geoAdminAPI.listFunding();
      if (!res?.success) throw new Error(res?.message || 'Αποτυχία φόρτωσης χρηματοδοτήσεων.');
      return res.data || [];
    },
    [],
    {
      initialData: [],
      onError: (message) => addToast(message || 'Αποτυχία φόρτωσης χρηματοδοτήσεων.', { type: 'error' }),
    }
  );

  const { data: countryRules, loading: countryRulesLoading, refetch: refetchCountryRules } = useAsyncData(
    async () => {
      const res = await listCountryRules();
      if (!res?.success) throw new Error(res?.message || 'Αποτυχία φόρτωσης κανόνων χωρών.');
      return res.data || [];
    },
    [],
    {
      initialData: [],
      onError: (message) => addToast(message || 'Αποτυχία φόρτωσης κανόνων χωρών.', { type: 'error' }),
    }
  );

  const { data: ipRules, refetch: refetchIpRules } = useAsyncData(
    () => listIpRules(),
    [],
    {
      initialData: [],
      transform: (res) => res?.data || [],
    }
  );

  const { data: accessSettings, loading: accessSettingsLoading, refetch: refetchAccessSettings } = useAsyncData(
    async () => {
      const res = await getSettings();
      if (!res?.success) throw new Error(res?.message || 'Αποτυχία φόρτωσης ρυθμίσεων πρόσβασης.');
      return res.data || [];
    },
    [],
    {
      initialData: [],
      onError: (message) => addToast(message || 'Αποτυχία φόρτωσης ρυθμίσεων πρόσβασης.', { type: 'error' }),
    }
  );

  const summary = useMemo(() => {
    const byCountry = visits?.byCountry || [];
    return {
      totalVisits: visits?.totalVisits || 0,
      uniqueCountries: byCountry.length,
      authenticated: byCountry.reduce((sum, row) => sum + Number(row.authenticated || 0), 0),
      diaspora: byCountry.reduce((sum, row) => sum + Number(row.diaspora || 0), 0),
      realTraffic: Number(visits?.trafficSummary?.human || 0),
      crawlerTraffic: Number(visits?.trafficSummary?.crawler || 0),
      suspectedTraffic: Number(visits?.trafficSummary?.suspected || 0),
    };
  }, [visits]);

  const filteredRecentVisits = useMemo(() => {
    const rows = visits?.recentVisits || [];
    if (trafficFilter === 'all') return rows;
    return rows.filter((row) => (row.trafficType || 'human') === trafficFilter);
  }, [trafficFilter, visits]);

  // Keep showing the previous data while refetching (filters, expand, pagination);
  // only show skeletons before the first successful load.
  const visitsReady = Boolean(visits?.period);
  const showVisitsSkeleton = visitsLoading && !visitsReady;

  const askConfirm = (action) => setConfirmAction(action);

  function changeActivityFilter(setter, value) {
    setExpanded(null);
    setDetailPage(0);
    setter(value);
  }

  const recentRows = groupVisits ? (visits?.activityGroups || []) : filteredRecentVisits;

  const accessRuleRows = useMemo(
    () => (countryRules || []).map((rule) => {
      const code = String(rule.countryCode || '').toUpperCase();
      return {
        ...rule,
        countryCode: code,
        countryName: getCountryName(code),
      };
    }),
    [countryRules]
  );

  const availableCreateCountries = useMemo(
    () => (countries || []).filter((row) => row.locationId && !row.funding),
    [countries]
  );

  const blockedIps = useMemo(
    () => new Set((ipRules || []).filter((rule) => rule.type === 'blacklist').map((rule) => rule.ip)),
    [ipRules]
  );

  useEffect(() => {
    const map = new Map((accessSettings || []).map((item) => [item.key, item.value]));
    setAccessSettingsForm({
      unknownCountryAction: map.get('unknown_country_action') || 'allow',
      unknownCountryRedirectPath: map.get('unknown_country_redirect_path') || '/unknown-country',
      noIpAction: map.get('no_ip_action') || 'allow',
      noIpRedirectPath: map.get('no_ip_redirect_path') || '/unknown-country',
    });
  }, [accessSettings]);

  const closeFundingModal = () => {
    setIsFundingModalOpen(false);
    setFundingForm({
      id: null,
      locationId: '',
      goalAmount: '500',
      donationUrl: '',
      status: 'locked',
      notes: '',
    });
  };

  const openCreateModal = (locationId = '') => {
    setFundingForm({
      id: null,
      locationId: locationId ? String(locationId) : '',
      goalAmount: '500',
      donationUrl: '',
      status: 'locked',
      notes: '',
    });
    setIsFundingModalOpen(true);
  };

  const openEditModal = (record) => {
    setFundingForm({
      id: record.id,
      locationId: String(record.locationId || ''),
      goalAmount: String(record.goalAmount ?? 500),
      donationUrl: record.donationUrl || '',
      status: record.status || 'locked',
      notes: record.notes || '',
    });
    setIsFundingModalOpen(true);
  };

  const refreshCountryData = async () => {
    await Promise.all([refetchCountries(), refetchFunding(), refetchVisits()]);
  };

  const handleSaveFunding = async () => {
    const goalAmount = Number(fundingForm.goalAmount);
    if (!fundingForm.id && !fundingForm.locationId) {
      addToast('Επιλέξτε χώρα.', { type: 'error' });
      return;
    }
    if (!Number.isFinite(goalAmount) || goalAmount <= 0) {
      addToast('Ο στόχος πρέπει να είναι θετικός αριθμός.', { type: 'error' });
      return;
    }

    setIsSaving(true);
    try {
      if (fundingForm.id) {
        await geoAdminAPI.updateFunding(fundingForm.id, {
          goalAmount,
          donationUrl: fundingForm.donationUrl || null,
          status: fundingForm.status,
          notes: fundingForm.notes || null,
        });
      } else {
        const created = await geoAdminAPI.createFunding({
          locationId: Number(fundingForm.locationId),
          goalAmount,
          donationUrl: fundingForm.donationUrl || null,
          notes: fundingForm.notes || null,
        });
        if (fundingForm.status !== 'locked' && created?.data?.id) {
          await geoAdminAPI.updateFunding(created.data.id, { status: fundingForm.status });
        }
      }

      await refreshCountryData();
      closeFundingModal();
      addToast('Η εγγραφή χρηματοδότησης αποθηκεύτηκε.', { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία αποθήκευσης.', { type: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteFunding = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    try {
      await geoAdminAPI.deleteFunding(deleteTarget.id);
      await refreshCountryData();
      addToast('Η εγγραφή χρηματοδότησης διαγράφηκε.', { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία διαγραφής.', { type: 'error' });
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleBlockIp = async (ipAddress) => {
    if (!ipAddress) {
      addToast('Δεν υπάρχει IP για αποκλεισμό.', { type: 'error' });
      return;
    }

    setIsBlockingIp(ipAddress);
    try {
      const res = await addIpRule(ipAddress, 'blacklist', 'Blocked from geo admin');
      if (res?.success === false) {
        throw new Error(res.message || 'Αποτυχία αποκλεισμού IP.');
      }
      await refetchIpRules();
      addToast(`Η IP ${ipAddress} μπήκε στη blacklist.`, { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία αποκλεισμού IP.', { type: 'error' });
    } finally {
      setIsBlockingIp(null);
    }
  };

  const requestBlockIp = (ipAddress) => askConfirm({
    title: 'Αποκλεισμός IP',
    message: `Η IP ${ipAddress} θα μπει στη blacklist και δεν θα έχει πρόσβαση στον ιστότοπο. Μπορείτε να την αφαιρέσετε από τους Κανόνες IP. Συνέχεια;`,
    confirmText: 'Αποκλεισμός',
    onConfirm: () => handleBlockIp(ipAddress),
  });

  const requestClearOldLogs = () => {
    const days = Number(clearOlderThanDays);
    askConfirm({
      title: 'Καθαρισμός παλιών logs',
      message: `Θα διαγραφούν οριστικά όλες οι εγγραφές επισκεψιμότητας παλαιότερες από ${days} ${days === 1 ? 'ημέρα' : 'ημέρες'}. Η ενέργεια δεν αναιρείται.`,
      confirmText: 'Διαγραφή',
      onConfirm: handleClearOldLogs,
    });
  };

  const requestClearAllLogs = () => askConfirm({
    title: 'Διαγραφή όλων των logs',
    message: 'Θα διαγραφούν οριστικά ΟΛΕΣ οι εγγραφές επισκεψιμότητας. Η ενέργεια δεν αναιρείται.',
    confirmText: 'Διαγραφή όλων',
    onConfirm: handleClearAllLogs,
  });

  const handleClearOldLogs = async () => {
    const days = Number(clearOlderThanDays);

    setIsClearingLogs(true);
    try {
      const res = await geoAdminAPI.clearVisitsOlderThan(days);
      await Promise.all([refetchVisits(), refetchCountries()]);
      addToast(res?.message || `Διαγράφηκαν logs παλαιότερα από ${days} ημέρες.`, { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία διαγραφής logs.', { type: 'error' });
    } finally {
      setIsClearingLogs(false);
    }
  };

  const handleClearAllLogs = async () => {
    setIsClearingAllLogs(true);
    try {
      const res = await geoAdminAPI.clearVisitsOlderThan(0);
      await Promise.all([refetchVisits(), refetchCountries()]);
      addToast(res?.message || 'Διαγράφηκαν όλες οι εγγραφές επισκεψιμότητας.', { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία διαγραφής logs.', { type: 'error' });
    } finally {
      setIsClearingAllLogs(false);
    }
  };

  const requestAddCountryAccessRule = () => {
    const countryCode = String(countryRuleForm.countryCode || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      addToast('Ο κωδικός χώρας πρέπει να έχει 2 κεφαλαία γράμματα.', { type: 'error' });
      return;
    }
    if (INVALID_FLAG_CODES.has(countryCode)) {
      addToast('Μη έγκυρος κωδικός χώρας (XX/T1 δεν επιτρέπονται).', { type: 'error' });
      return;
    }
    if (PROTECTED_COUNTRY_CODES.has(countryCode)) {
      addToast(`Η χώρα ${resolveCountryLabel(countryCode)} δεν μπορεί να αποκλειστεί από εδώ.`, { type: 'error' });
      return;
    }

    const redirectPath = String(countryRuleForm.redirectPath || '').trim();
    if (redirectPath && !redirectPath.startsWith('/')) {
      addToast('Το redirect path πρέπει να ξεκινά με "/".', { type: 'error' });
      return;
    }

    const label = resolveCountryLabel(countryCode);
    askConfirm({
      title: 'Αποκλεισμός χώρας',
      message: redirectPath
        ? `Όλοι οι επισκέπτες από ${label} (${countryCode}) θα ανακατευθύνονται στο ${redirectPath}. Συνέχεια;`
        : `Όλοι οι επισκέπτες από ${label} (${countryCode}) θα αποκλείονται από τον ιστότοπο. Συνέχεια;`,
      confirmText: 'Αποκλεισμός',
      onConfirm: () => handleAddCountryAccessRule(countryCode, redirectPath),
    });
  };

  const requestRemoveCountryAccessRule = (code) => askConfirm({
    title: 'Άρση αποκλεισμού',
    message: `Να αφαιρεθεί ο αποκλεισμός για ${resolveCountryLabel(code)} (${code}); Οι επισκέπτες από αυτή τη χώρα θα έχουν ξανά πρόσβαση.`,
    confirmText: 'Άρση αποκλεισμού',
    variant: 'warning',
    onConfirm: () => handleRemoveCountryAccessRule(code),
  });

  const handleAddCountryAccessRule = async (countryCode, redirectPath) => {
    setIsAddingCountryRule(true);
    try {
      await addCountryRule(countryCode, countryRuleForm.reason || null, redirectPath || null);
      setCountryRuleForm({ countryCode: '', reason: '', redirectPath: '' });
      await refetchCountryRules();
      addToast(`Η χώρα ${countryCode} αποκλείστηκε.`, { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία προσθήκης κανόνα.', { type: 'error' });
    } finally {
      setIsAddingCountryRule(false);
    }
  };

  const handleRemoveCountryAccessRule = async (code) => {
    if (!code) return;
    setIsRemovingCountryRule(code);
    try {
      await removeCountryRule(code);
      await refetchCountryRules();
      addToast(`Ο αποκλεισμός για ${code} αφαιρέθηκε.`, { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία άρσης αποκλεισμού.', { type: 'error' });
    } finally {
      setIsRemovingCountryRule(null);
    }
  };

  const requestSaveAccessSettings = () => {
    const blocking = [
      accessSettingsForm.unknownCountryAction === 'block' && 'επισκέπτες από άγνωστη χώρα',
      accessSettingsForm.noIpAction === 'block' && 'επισκέπτες χωρίς IP',
    ].filter(Boolean);
    if (blocking.length === 0) {
      handleSaveAccessSettings();
      return;
    }
    askConfirm({
      title: 'Επιβεβαίωση αποκλεισμού',
      message: `Θα αποκλείονται ${blocking.join(' και ')}. Αυτό μπορεί να κόψει πραγματικούς χρήστες (π.χ. μέσω VPN ή ορισμένων παρόχων κινητής). Συνέχεια;`,
      confirmText: 'Αποθήκευση',
      variant: 'warning',
      onConfirm: handleSaveAccessSettings,
    });
  };

  const handleSaveAccessSettings = async () => {
    const updates = [
      { key: 'unknown_country_action', value: accessSettingsForm.unknownCountryAction },
      { key: 'unknown_country_redirect_path', value: accessSettingsForm.unknownCountryRedirectPath.trim() || '/unknown-country' },
      { key: 'no_ip_action', value: accessSettingsForm.noIpAction },
      { key: 'no_ip_redirect_path', value: accessSettingsForm.noIpRedirectPath.trim() || '/unknown-country' },
    ];

    const invalidPath = updates
      .filter((item) => item.key.endsWith('_redirect_path'))
      .find((item) => !item.value.startsWith('/'));
    if (invalidPath) {
      addToast('Τα redirect paths πρέπει να ξεκινούν με "/".', { type: 'error' });
      return;
    }

    setIsSavingAccessSettings(true);
    try {
      await Promise.all(updates.map((item) => updateSetting(item.key, item.value)));
      await refetchAccessSettings();
      addToast('Οι ρυθμίσεις πρόσβασης αποθηκεύτηκαν.', { type: 'success' });
    } catch (error) {
      addToast(error.message || 'Αποτυχία αποθήκευσης ρυθμίσεων.', { type: 'error' });
    } finally {
      setIsSavingAccessSettings(false);
    }
  };

  if (!isAdmin) return null;

  return (
    <div className="bg-gray-50 min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <AdminHeader title="Γεωγραφικά & Χώρες" subtitle="Επισκεψιμότητα ανά χώρα, διασπορά και χρηματοδότηση." />

        <div className="flex gap-2 mb-6 border-b border-gray-200">
          <button
            onClick={() => setActiveTab('traffic')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'traffic'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            Επισκεψιμότητα
          </button>
          <button
            onClick={() => setActiveTab('countries')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'countries'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            Διαχείριση Χωρών
          </button>
          <button
            onClick={() => setActiveTab('access-rules')}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              activeTab === 'access-rules'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            Κανόνες Πρόσβασης
          </button>
        </div>

        {activeTab === 'traffic' ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-2">
                {PERIODS.map((item) => (
                  <button
                    key={item.key}
                    onClick={() => changeActivityFilter(setPeriod, item.key)}
                    aria-pressed={period === item.key}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      period === item.key
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={refetchVisits}
                disabled={visitsLoading}
                className="px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 bg-white disabled:opacity-50"
              >
                {visitsLoading ? 'Φόρτωση...' : 'Ανανέωση'}
              </button>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={hideMine} onChange={(event) => changeActivityFilter(setHideMine, event.target.checked)} />
                Απόκρυψη της συνδεδεμένης δραστηριότητάς μου
              </label>
              {countryFilter && (
                <span className="inline-flex items-center gap-2 rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-800">
                  <CountryFlag code={countryFilter} /> Χώρα: {resolveCountryLabel(countryFilter)}
                  <button
                    type="button"
                    onClick={() => changeActivityFilter(setCountryFilter, null)}
                    className="font-bold hover:text-blue-950"
                    aria-label="Αφαίρεση φίλτρου χώρας"
                    title="Αφαίρεση φίλτρου χώρας"
                  >
                    ✕
                  </button>
                </span>
              )}
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950 space-y-2">
              <p className="font-semibold">Τι μετρά αυτή η σελίδα</p>
              <p>Καταγεγραμμένες προβολές σελίδων, όχι μοναδικούς επισκέπτες ή συνεδρίες. Η περίοδος εφαρμόζεται στα σύνολα των αρχείων Geo.</p>
              {visits?.cleanupOnHold && <p role="status" className="font-semibold text-red-900">Η διαγραφή αρχείων ασφάλειας έχει ανασταλεί. Ελέγξτε την ημερομηνία λήξης της αναστολής.</p>}
              <p>Στο ιστορικό εμφανίζονται έως 30 ημέρες. Μετά από 7 ημέρες αφαιρούνται η IP και η σύνδεση με λογαριασμό. Η ομαδοποίηση ανά χρήστη ή IP και η απόκρυψη δικών μου επισκέψεων αφορούν μόνο το διάστημα με διαθέσιμα αναγνωριστικά.</p>
              <p>Η λειτουργική καταγραφή Geo για ασφάλεια είναι ξεχωριστή από τα προαιρετικά analytics. Επισκέψεις χωρίς JavaScript ή με αποτυχημένη αποστολή δεν εμφανίζονται εδώ.</p>
              <p>Η κατηγορία «Άνθρωποι / άγνωστο» δεν επιβεβαιώνει ανθρώπινη επίσκεψη. Τα αναγνωρισμένα ρομπότ ταξινομούνται από το user agent. Ο ύποπτος αυτοματισμός επισημαίνεται από επαναλαμβανόμενα μοτίβα ανώνυμων IP στο ίδιο /24 ή από το τεκμηριωμένο δίκτυο 222.141.5.0/24. Είναι ένδειξη, όχι απόδειξη ούτε αυτόματος αποκλεισμός. Διαγραμμένα logs δεν περιλαμβάνονται στο ιστορικό.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Τύπος επισκεψιμότητας">
              <span className="text-sm font-medium">Φίλτρο προβολών και πινάκων</span>
              {TRAFFIC_FILTERS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => changeActivityFilter(setTrafficFilter, option.key)}
                  aria-pressed={trafficFilter === option.key}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                    trafficFilter === option.key
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: 'Καταγεγραμμένες προβολές με φίλτρο', value: summary.totalVisits },
                { label: 'Άνθρωποι / άγνωστο συνολικά', value: summary.realTraffic },
                { label: 'Αναγνωρισμένα ρομπότ συνολικά', value: summary.crawlerTraffic },
                { label: 'Ύποπτος αυτοματισμός συνολικά', value: summary.suspectedTraffic },
                { label: 'Μοναδικές Χώρες', value: summary.uniqueCountries },
              ].map((card) => (
                <div key={card.label} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                  <p className="text-sm text-gray-500">{card.label}</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{showVisitsSkeleton ? '…' : card.value.toLocaleString('el-GR')}</p>
                </div>
              ))}
            </div>

            {!showVisitsSkeleton && <ProductAnalyticsPanel data={visits?.productAnalytics} />}

            {!showVisitsSkeleton && (
              <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-3">
                <h2 className="font-semibold">Σύνδεση και εγγραφή</h2>
                {visits?.loginViews && (
                  <p className="text-sm text-gray-700">
                    Προβολές /login · Άνθρωποι / άγνωστο <strong>{visits.loginViews.human}</strong>
                    {' · '}Ρομπότ <strong>{visits.loginViews.crawler}</strong>
                    {' · '}Ύποπτος αυτοματισμός <strong>{visits.loginViews.suspected || 0}</strong>
                  </p>
                )}
                <p className="text-sm text-gray-600">
                  Προσπάθειες σε όλη την πλατφόρμα που ξεκίνησαν στην επιλεγμένη περίοδο από την έναρξη καταγραφής.
                  Τα φίλτρα επισκέψεων δεν εφαρμόζονται. Κάθε νέα αποστολή μετρά ξεχωριστά.
                </p>
                {visits?.signInStats ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {['email', 'google'].map((method) => {
                      const stats = visits.signInStats[method];
                      const email = method === 'email';
                      return (
                        <div className="rounded-lg bg-gray-50 p-4" key={method}>
                          <h3 className="font-semibold">{email ? 'Κωδικός μέσω email' : 'Google'}</h3>
                          <dl className="mt-2 space-y-1 text-sm">
                            {[
                              [email ? 'Αιτήματα αποστολής' : 'Έναρξη σύνδεσης', stats.started],
                              [email ? 'Επιτυχείς επαληθεύσεις' : 'Επιτυχείς συνδέσεις', stats.completed],
                              ['Από αυτές, νέοι λογαριασμοί', stats.newAccounts],
                              [email ? 'Αποτυχίες αποστολής' : 'Αποτυχίες επιστροφής', stats.failed],
                              ['Έληξαν χωρίς ολοκλήρωση', stats.expired],
                              ['Σε εξέλιξη', stats.pending],
                            ].map(([label, count]) => (
                              <div className="flex justify-between gap-2" key={label}>
                                <dt>{label}</dt><dd className="font-semibold tabular-nums">{count}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      );
                    })}
                  </div>
                ) : <p role="status">Τα στατιστικά σύνδεσης δεν είναι διαθέσιμα.</p>}
                <p className="text-xs text-gray-500">Μια ληγμένη προσπάθεια μπορεί να οφείλεται σε εγκατάλειψη, νέα αποστολή ή καθυστέρηση του email. Δεν επιβεβαιώνει παράδοση στα εισερχόμενα.</p>
              </section>
            )}

            {showVisitsSkeleton ? (
              <div className="bg-white border border-gray-200 rounded-xl p-6">
                <SkeletonLoader count={3} />
              </div>
            ) : (
              <div className={`space-y-6 transition-opacity ${visitsLoading ? 'opacity-60' : ''}`} aria-busy={visitsLoading}>
                <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold">Δραστηριότητα επισκεπτών</div>
                      <p className="text-xs text-gray-500 mt-1">
                        {groupVisits
                          ? `Εμφανίζονται ${recentRows.length} από ${visits?.activityGroupCount || 0} ομάδες της περιόδου (έως 100). Οι προβολές μετρώνται για ολόκληρη την περίοδο.`
                          : `Εμφανίζονται ${filteredRecentVisits.length} από τις ${visits?.recentVisits?.length || 0} πιο πρόσφατες εγγραφές (έως 100).`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2" aria-label="Ομαδοποίηση">
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={groupVisits} onChange={(event) => changeActivityFilter(setGroupVisits, event.target.checked)} />
                        Ομαδοποίηση ανά λογαριασμό ή ανώνυμη IP
                      </label>

                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χρήστης</th>
                          {groupVisits && <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Προβολές</th>}
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">{groupVisits ? 'Τελευταία διαδρομή' : 'Διαδρομή'}</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">IP</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Τύπος</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ημερομηνία</th>
                          <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ενέργεια</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {recentRows.map((row, index) => (
                          <Fragment key={row.key ?? index}>
                          <tr key={`${row.createdAt || 'no-date'}-${row.ipAddress || 'no-ip'}-${index}`} className="hover:bg-gray-50">
                            <td className="px-4 py-3 text-sm text-gray-900">
                              <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">
                              {row.username ? (
                                <span className="font-medium text-blue-700">{row.username}</span>
                              ) : row.isAuthenticated ? (
                                <span className="text-gray-500">(συνδεδεμένος)</span>
                              ) : (
                                <span className="text-gray-400 italic">Ανώνυμος</span>
                              )}
                            </td>
                            {groupVisits && <td className="px-4 py-3 text-sm tabular-nums">{row.viewCount}</td>}
                            <td className="px-4 py-3 text-sm text-gray-700">
                              <span className="block max-w-[420px] truncate whitespace-nowrap" title={row.path || '—'}>
                                {row.path || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-xs text-gray-700 font-mono tracking-tight whitespace-nowrap">{row.ipAddress || '—'}</td>
                            <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                              {['crawler', 'suspected'].includes(row.trafficType) ? (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">{row.crawlerLabel}</span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">Άνθρωποι / άγνωστο</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                              {row.createdAt ? new Date(row.createdAt).toLocaleString('el-GR') : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <button type="button" aria-expanded={expanded === (row.key ?? index)}
                                className="text-sm text-blue-700" onClick={() => {
                                  setDetailPage(0);
                                  setExpanded(expanded === (row.key ?? index) ? null : (row.key ?? index));
                                }}>
                                Λεπτομέρειες
                              </button>
                            </td>
                          </tr>
                          {expanded === (row.key ?? index) && (
                            <tr><td colSpan={groupVisits ? 8 : 7} className="bg-gray-50 p-4">
                              {groupVisits && !row.details && visitsLoading && (
                                <p className="text-sm text-gray-500">Φόρτωση λεπτομερειών...</p>
                              )}
                              <ul className="space-y-2">
                                {(groupVisits ? (row.details || []) : [row]).map((visit, visitIndex) => (
                                  <li key={visitIndex} className="flex flex-wrap items-center gap-3 text-sm">
                                    <time>{new Date(visit.createdAt).toLocaleString('el-GR')}</time>
                                    <span className="break-all">{visit.path || '—'}</span>
                                    <span className="font-mono">{visit.ipAddress || '—'}</span>
                                    <button type="button" className="text-red-700" disabled={!visit.ipAddress || isBlockingIp === visit.ipAddress || blockedIps.has(visit.ipAddress)}
                                      onClick={() => requestBlockIp(visit.ipAddress)}>
                                      {blockedIps.has(visit.ipAddress) ? 'Αποκλεισμένο' : isBlockingIp === visit.ipAddress ? 'Αποκλεισμός...' : 'Αποκλεισμός IP'}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                              {groupVisits && row.viewCount > 50 && (
                                <div className="mt-3 flex items-center gap-3 text-sm">
                                  <button type="button" disabled={!detailPage || visitsLoading} onClick={() => setDetailPage(detailPage - 1)}
                                    className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50">
                                    ← Προηγούμενες
                                  </button>
                                  <span className="tabular-nums text-gray-600">{detailPage + 1} / {Math.ceil(row.viewCount / 50)}</span>
                                  <button type="button" disabled={(detailPage + 1) * 50 >= row.viewCount || visitsLoading} onClick={() => setDetailPage(detailPage + 1)}
                                    className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50">
                                    Επόμενες →
                                  </button>
                                </div>
                              )}
                            </td></tr>
                          )}
                          </Fragment>
                        ))}
                        {recentRows.length === 0 && (
                          <tr>
                            <td colSpan={groupVisits ? 8 : 7} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν επισκέψεις για αυτό το φίλτρο.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100">
                    <div className="font-semibold">Χώρες</div>
                    <p className="text-xs text-gray-500 mt-1">Πατήστε μια χώρα για να φιλτράρετε όλη την καρτέλα.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Επισκέψεις</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Συνδεδεμένοι</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">% του Συνόλου</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(visits?.byCountry || []).map((row) => {
                          const pct = summary.totalVisits > 0 ? ((Number(row.visits || 0) / summary.totalVisits) * 100) : 0;
                          return (
                            <tr key={row.countryCode || row.countryName} className="hover:bg-gray-50">
                              <td className="px-4 py-3 text-sm text-gray-900">
                                {row.countryCode && row.countryCode !== countryFilter ? (
                                  <button
                                    type="button"
                                    onClick={() => changeActivityFilter(setCountryFilter, row.countryCode)}
                                    className="text-left hover:text-blue-700 hover:underline"
                                    title="Φιλτράρισμα σε αυτή τη χώρα"
                                  >
                                    <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                                  </button>
                                ) : (
                                  <>
                                    <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                                  </>
                                )}
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-700">{row.visits || 0}</td>
                              <td className="px-4 py-3 text-sm text-gray-700">{row.authenticated || 0}</td>
                              <td className="px-4 py-3 text-sm text-gray-700">{pct.toFixed(1)}%</td>
                            </tr>
                          );
                        })}
                        {(visits?.byCountry || []).length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν δεδομένα.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                  <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 font-semibold">Κορυφαίες Διαδρομές</div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Διαδρομή</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Επισκέψεις</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(visits?.topPaths || []).map((row) => (
                          <tr key={row.path} className="hover:bg-gray-50">
                            <td className="px-4 py-3 text-sm text-gray-900">
                              <span className="block max-w-[420px] truncate whitespace-nowrap" title={row.path}>
                                {row.path}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.visits || 0}</td>
                          </tr>
                        ))}
                        {(visits?.topPaths || []).length === 0 && (
                          <tr>
                            <td colSpan={2} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν δεδομένα.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <details className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <summary className="px-4 py-3 border-b border-gray-100 font-semibold">Ομάδες αυτοματοποιημένης κίνησης</summary>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ομάδα</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Προβολές</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Τελευταία εμφάνιση</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {(visits?.crawlerGroups || []).map((row) => (
                            <tr key={row.key} className="hover:bg-gray-50">
                              <td className="px-4 py-3 text-sm text-gray-900">
                                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                                  ['crawler', 'suspected'].includes(row.trafficType) ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                                }`}>
                                  {row.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-700">{row.visits || 0}</td>
                              <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                                {row.lastSeen ? new Date(row.lastSeen).toLocaleString('el-GR') : '—'}
                              </td>
                            </tr>
                          ))}
                          {(visits?.crawlerGroups || []).length === 0 && (
                            <tr>
                              <td colSpan={3} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν ομάδες κίνησης.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </details>

                  <details className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                    <summary className="px-4 py-3 border-b border-gray-100 font-semibold">Διευθύνσεις IP με τις περισσότερες προβολές</summary>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">IP</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Τύπος</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Προβολές</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {(visits?.ipGroups || []).map((row) => (
                            <tr key={row.ipAddress || 'no-ip'} className="hover:bg-gray-50">
                              <td className="px-4 py-3 text-xs text-gray-700 font-mono tracking-tight whitespace-nowrap">{row.ipAddress || '—'}</td>
                              <td className="px-4 py-3 text-sm text-gray-700">
                                {['crawler', 'suspected'].includes(row.trafficType) ? row.crawlerLabel : 'Άνθρωποι / άγνωστο'}
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-700">{row.visits || 0}</td>
                              <td className="px-4 py-3 text-sm text-gray-900 whitespace-nowrap">
                                <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                              </td>
                            </tr>
                          ))}
                          {(visits?.ipGroups || []).length === 0 && (
                            <tr>
                              <td colSpan={4} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν διευθύνσεις IP.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </div>
              </div>
            )}
            <details className="rounded-xl border bg-white p-4">
              <summary className="cursor-pointer font-semibold">Συντήρηση αρχείων καταγραφής</summary>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor="clear-old-logs-days" className="text-sm text-gray-600">Καθαρισμός logs:</label>
                <select
                  id="clear-old-logs-days"
                  value={clearOlderThanDays}
                  onChange={(e) => setClearOlderThanDays(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-700 bg-white"
                >
                  {LOG_RETENTION_OPTIONS.map((days) => (
                    <option key={days} value={days}>
                      {days} ημέρες
                    </option>
                  ))}
                </select>
                <button
                  onClick={requestClearOldLogs}
                  disabled={isClearingLogs}
                  className="px-3 py-2 rounded-lg text-sm font-medium border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {isClearingLogs ? 'Διαγραφή...' : 'Καθαρισμός παλιών logs'}
                </button>
                <button
                  onClick={requestClearAllLogs}
                  disabled={isClearingAllLogs}
                  className="px-3 py-2 rounded-lg text-sm font-medium border border-red-500 text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50"
                >
                  {isClearingAllLogs ? 'Διαγραφή...' : 'Διαγραφή Όλων'}
                </button>
              </div>
            </details>
          </div>
        ) : activeTab === 'access-rules' ? (
          <div className="space-y-6">
            <section className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Αποκλεισμένες Χώρες</h2>
                <button
                  onClick={requestAddCountryAccessRule}
                  disabled={isAddingCountryRule}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                >
                  {isAddingCountryRule ? 'Προσθήκη...' : '➕ Προσθήκη'}
                </button>
              </div>
              <div className="p-4 border-b border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  maxLength={2}
                  value={countryRuleForm.countryCode}
                  onChange={(e) => setCountryRuleForm((prev) => ({ ...prev, countryCode: e.target.value.toUpperCase() }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') requestAddCountryAccessRule(); }}
                  aria-label="Κωδικός χώρας"
                  placeholder="Κωδικός χώρας (π.χ. RU)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm uppercase"
                />
                <input
                  type="text"
                  value={countryRuleForm.reason}
                  onChange={(e) => setCountryRuleForm((prev) => ({ ...prev, reason: e.target.value }))}
                  placeholder="Λόγος αποκλεισμού (προαιρετικό)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={countryRuleForm.redirectPath}
                  onChange={(e) => setCountryRuleForm((prev) => ({ ...prev, redirectPath: e.target.value }))}
                  placeholder="Διαδρομή ανακατεύθυνσης (προαιρετική, π.χ. /donate/russia)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              {countryRulesLoading ? (
                <div className="p-6">
                  <SkeletonLoader count={2} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Λόγος</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Redirect</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Προστέθηκε από</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ημερομηνία</th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ενέργεια</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(accessRuleRows || []).map((row) => (
                        <tr key={row.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 text-sm text-gray-900">
                            <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                          </td>
                           <td className="px-4 py-3 text-sm text-gray-700">{row.reason || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 font-mono">
                            <span className="block max-w-[320px] truncate whitespace-nowrap" title={row.redirectPath || '—'}>
                              {row.redirectPath || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-sm text-gray-700">{row.createdBy?.username || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                            {row.createdAt ? new Date(row.createdAt).toLocaleString('el-GR') : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => requestRemoveCountryAccessRule(row.countryCode)}
                              disabled={isRemovingCountryRule === row.countryCode}
                              className="px-2.5 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs disabled:opacity-50"
                              title="Άρση αποκλεισμού"
                            >
                              {isRemovingCountryRule === row.countryCode ? '...' : '🗑️'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {(accessRuleRows || []).length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν αποκλεισμένες χώρες.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Ρυθμίσεις Άγνωστης Χώρας</h2>
                <button
                  onClick={requestSaveAccessSettings}
                  disabled={isSavingAccessSettings || accessSettingsLoading}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                >
                  {isSavingAccessSettings ? 'Αποθήκευση...' : 'Αποθήκευση'}
                </button>
              </div>
              {accessSettingsLoading ? (
                <div className="p-6">
                  <SkeletonLoader count={2} />
                </div>
              ) : (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                    <label className="text-sm font-medium text-gray-700">Ενέργεια για Άγνωστη Χώρα</label>
                    <select
                      value={accessSettingsForm.unknownCountryAction}
                      onChange={(e) => setAccessSettingsForm((prev) => ({ ...prev, unknownCountryAction: e.target.value }))}
                      className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    >
                      {ACCESS_ACTION_OPTIONS.map((action) => (
                        <option key={action.value} value={action.value}>{action.label}</option>
                      ))}
                    </select>
                    {accessSettingsForm.unknownCountryAction === 'redirect' ? (
                      <input
                        type="text"
                        value={accessSettingsForm.unknownCountryRedirectPath}
                        onChange={(e) => setAccessSettingsForm((prev) => ({ ...prev, unknownCountryRedirectPath: e.target.value }))}
                        className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                        placeholder="/unknown-country"
                      />
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                    <label className="text-sm font-medium text-gray-700">Ενέργεια όταν δεν υπάρχει IP</label>
                    <select
                      value={accessSettingsForm.noIpAction}
                      onChange={(e) => setAccessSettingsForm((prev) => ({ ...prev, noIpAction: e.target.value }))}
                      className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                    >
                      {ACCESS_ACTION_OPTIONS.map((action) => (
                        <option key={action.value} value={action.value}>{action.label}</option>
                      ))}
                    </select>
                    {accessSettingsForm.noIpAction === 'redirect' ? (
                      <input
                        type="text"
                        value={accessSettingsForm.noIpRedirectPath}
                        onChange={(e) => setAccessSettingsForm((prev) => ({ ...prev, noIpRedirectPath: e.target.value }))}
                        className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
                        placeholder="/unknown-country"
                      />
                    ) : null}
                  </div>

                  {(accessSettingsForm.unknownCountryAction === 'block' || accessSettingsForm.noIpAction === 'block') && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      ⚠️ Ο αποκλεισμός άγνωστης χώρας ή επισκεπτών χωρίς IP μπορεί να κόψει πραγματικούς χρήστες
                      (π.χ. μέσω VPN, Tor ή ορισμένων παρόχων κινητής). Προτιμήστε την ανακατεύθυνση αν δεν είστε σίγουροι.
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            <section className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <h2 className="font-semibold">Χώρες (Σύνοψη)</h2>
              </div>
              {countriesLoading ? (
                <div className="p-6">
                  <SkeletonLoader count={2} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Επισκέψεις</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Έχει Περιεχόμενο</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Κατάσταση χρηματοδότησης</th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ενέργειες</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(countries || []).map((row) => {
                        const statusKey = row.funding?.status || 'none';
                        const statusMeta = STATUS_META[statusKey] || STATUS_META.none;
                        return (
                          <tr key={`${row.countryCode}-${row.countryName}`} className="hover:bg-gray-50">
                            <td className="px-4 py-3 text-sm text-gray-900">
                              <CountryFlag code={row.countryCode} /> {resolveCountryLabel(row.countryCode, row.countryName)}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.totalVisits || 0}</td>
                            <td className="px-4 py-3 text-sm text-gray-700">{row.hasContent ? '✅' : '❌'}</td>
                            <td className="px-4 py-3 text-sm">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${statusMeta.className}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {row.locationId ? (
                                row.funding ? (
                                  <button
                                    onClick={() => {
                                      const record = (fundingRecords || []).find((item) => item.locationId === row.locationId);
                                      if (record) openEditModal(record);
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100"
                                  >
                                    ✏️ Επεξεργασία
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => openCreateModal(row.locationId)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50"
                                  >
                                    ➕ Δημιουργία
                                  </button>
                                )
                              ) : (
                                <span className="text-xs text-gray-400">Χωρίς location</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {(countries || []).length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν δεδομένα.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h2 className="font-semibold">Εγγραφές Χρηματοδότησης</h2>
                <button
                  onClick={() => openCreateModal('')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50"
                >
                  ➕ Νέα εγγραφή
                </button>
              </div>
              {fundingLoading ? (
                <div className="p-6">
                  <SkeletonLoader count={2} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Χώρα</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Στόχος (€)</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Συγκεντρώθηκαν (€)</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Δωρητές</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Κατάσταση</th>
                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ξεκλειδώθηκε</th>
                        <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ενέργειες</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(fundingRecords || []).map((record) => {
                        const goal = Number(record.goalAmount || 0);
                        const current = Number(record.currentAmount || 0);
                        const pct = Math.min(100, goal > 0 ? (current / goal) * 100 : 0);
                        const statusMeta = STATUS_META[record.status] || STATUS_META.locked;
                        return (
                          <tr key={record.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3 text-sm text-gray-900">
                              <CountryFlag code={record.location?.code} /> {record.location?.name || '—'}
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">{euro(goal)}</td>
                            <td className="px-4 py-3 text-sm text-gray-700 min-w-[220px]">
                              <div className="font-medium">{euro(current)}</div>
                              <div className="w-full bg-blue-200 rounded-full h-2 mt-1">
                                <div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${pct}%` }} />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">{record.donorCount || 0}</td>
                            <td className="px-4 py-3 text-sm">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${statusMeta.className}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-700">
                              {record.unlockedAt ? new Date(record.unlockedAt).toLocaleDateString('el-GR') : '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  onClick={() => openEditModal(record)}
                                  className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 text-xs"
                                  title="Επεξεργασία"
                                >
                                  ✏️
                                </button>
                                <button
                                  onClick={() => setDeleteTarget(record)}
                                  className="px-2.5 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 text-xs"
                                  title="Διαγραφή"
                                >
                                  🗑️
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {(fundingRecords || []).length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-6 text-center text-sm text-gray-500">Δεν υπάρχουν εγγραφές.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <Modal
        isOpen={isFundingModalOpen}
        onClose={closeFundingModal}
        title={fundingForm.id ? 'Επεξεργασία χρηματοδότησης' : 'Δημιουργία χρηματοδότησης'}
        size="md"
        footer={(
          <>
            <button
              type="button"
              onClick={closeFundingModal}
              className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 text-sm"
            >
              Ακύρωση
            </button>
            <button
              type="button"
              onClick={handleSaveFunding}
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm"
            >
              {isSaving ? 'Αποθήκευση...' : 'Αποθήκευση'}
            </button>
          </>
        )}
      >
        <div className="space-y-4">
          {!fundingForm.id && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Χώρα</label>
              <select
                value={fundingForm.locationId}
                onChange={(e) => setFundingForm((prev) => ({ ...prev, locationId: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Επιλέξτε χώρα</option>
                {availableCreateCountries.map((row) => (
                  <option key={row.locationId} value={row.locationId}>
                    {resolveCountryLabel(row.countryCode, row.countryName)} ({row.countryCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Στόχος (€)</label>
            <input
              type="number"
              min="1"
              value={fundingForm.goalAmount}
              onChange={(e) => setFundingForm((prev) => ({ ...prev, goalAmount: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Συνδρομή URL</label>
            <input
              type="text"
              value={fundingForm.donationUrl}
              onChange={(e) => setFundingForm((prev) => ({ ...prev, donationUrl: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              placeholder="https://..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
            <select
              value={fundingForm.status}
              onChange={(e) => setFundingForm((prev) => ({ ...prev, status: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="locked">Κλειδωμένη</option>
              <option value="funding">Χρηματοδότηση</option>
              <option value="unlocked">Ξεκλείδωτη</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Σημειώσεις</label>
            <textarea
              rows={4}
              value={fundingForm.notes}
              onChange={(e) => setFundingForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteFunding}
        title="Διαγραφή χρηματοδότησης"
        message={`Να διαγραφεί η εγγραφή για ${deleteTarget?.location?.name || 'αυτή τη χώρα'};`}
        confirmText={isDeleting ? 'Διαγραφή...' : 'Διαγραφή'}
        cancelText="Ακύρωση"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction?.onConfirm?.()}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmText={confirmAction?.confirmText || 'Επιβεβαίωση'}
        cancelText="Ακύρωση"
        variant={confirmAction?.variant || 'danger'}
      />
    </div>
  );
}

export default function AdminGeoPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AdminLayout>
        <GeoAdminContent />
      </AdminLayout>
    </ProtectedRoute>
  );
}
