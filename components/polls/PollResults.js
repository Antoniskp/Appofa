'use client';

import PollOptionLogo from './PollOptionLogo';
import PollVoteBreakdown, { PublicVoters } from './PollVoteBreakdown';
import { getPollOptionColor } from '@/lib/poll-chart-colors';
import { getPollVoteGroups, hasGuestPollResults } from '@/lib/poll-results';

import { useState, useRef, useEffect } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Bar, Pie, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { ArrowDownTrayIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import { pollAPI } from '@/lib/api';

// Register ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

/**
 * Convert a hex colour string to an rgba() CSS value.
 */
function hexToRgba(hex, alpha = 1) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Poll results visualization component with Chart.js
 * @param {Object} poll - Poll object with options and vote counts
 * @param {boolean} canView - Whether user can view results
 * @param {boolean} canEdit - Whether user has edit rights (can access auditable export)
 */
export default function PollResults({ poll, canView = true, canEdit = false }) {
  if (!canView) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 text-center">
        <p className="text-gray-600">
          Τα αποτελέσματα δεν είναι διαθέσιμα αυτή τη στιγμή.
        </p>
      </div>
    );
  }

  return <>
    {poll.participation && <ParticipationTotals counts={poll.participation} />}
    {hasGuestPollResults(poll)
      ? <SplitPollResults poll={poll} canEdit={canEdit} />
      : <PollChartResults poll={poll} canEdit={canEdit} />}
  </>;
}

function ParticipationTotals({ counts }) {
  const t = useTranslations('polls.vote_breakdown');
  if (!counts.recorded && !counts.unknown) return null;
  return <section className="mb-5 rounded-xl border border-brand-border p-4">
    <h3 className="font-semibold">{t('participation')}</h3>
    {counts.recorded > 0 && <>
      <dl className="my-3 grid gap-2 sm:grid-cols-3">
        {['residents', 'voters', 'confirmed'].map(key => (
          <div key={key} className="rounded-lg bg-gray-50 p-3">
            <dt className="text-sm">{t(key)}</dt>
            <dd className="text-xl font-semibold tabular-nums">{counts[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-gray-600">{t('overlap', { count: counts.recorded })}</p>
    </>}
    {counts.unknown > 0 && <p className="mt-1 text-sm text-gray-600">{t('unknown', { count: counts.unknown })}</p>}
  </section>;
}

function SplitPollResults({ poll, canEdit }) {
  const t = useTranslations('polls');
  const [chartGroup, setChartGroup] = useState('account');
  const groups = getPollVoteGroups(poll.options || []);
  const chartGroups = groups?.filter(group => group.totalVotes > 0) || [];
  const selectedGroup = chartGroups.find(group => group.key === chartGroup) || chartGroups[0];

  return (
    <div className="space-y-4">
      <PollVoteBreakdown poll={poll} groups={groups} showPublicVoters rankOptions />
      {selectedGroup && !(poll.type === 'binary' && poll.options.length === 2) && (
        <details className="rounded-lg border border-gray-200 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-gray-700">{t('vote_breakdown.charts')}</summary>
          <div className="mt-4 space-y-4">
            <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700">
              {t('vote_breakdown.chart_group')}
              <select value={selectedGroup.key} onChange={event => setChartGroup(event.target.value)} className="rounded-md border border-gray-300 bg-white px-2 py-1">
                {chartGroups.map(({ key }) => <option key={key} value={key}>{t(`vote_breakdown.${key}`)}</option>)}
              </select>
            </label>
            <PollChartResults
              poll={{ ...poll, options: selectedGroup.options }}
              canEdit={canEdit}
              group={selectedGroup.key}
              groupLabel={t(`vote_breakdown.${selectedGroup.key}`)}
            />
          </div>
        </details>
      )}
    </div>
  );
}

function PollChartResults({ poll, canEdit, group, groupLabel }) {
  const t = useTranslations('polls');
  const format = useFormatter();
  const showRankingFirst = !group;
  const [chartType, setChartType] = useState('doughnut'); // 'bar', 'pie', 'doughnut'
  const [highlightedId, setHighlightedId] = useState(null);
  const [sortByVotes, setSortByVotes] = useState(showRankingFirst);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [exportError, setExportError] = useState('');
  const chartRef = useRef(null);
  const exportMenuRef = useRef(null);

  // Close export dropdown when clicking outside
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (event) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [exportMenuOpen]);
  
  // Calculate vote counts and percentages
  const options = poll.options || [];
  const totalVotes = options.reduce((sum, opt) => sum + (opt.voteCount || 0), 0);
  
  if (totalVotes === 0) return <p className="text-sm text-gray-600">Δεν έχουν καταχωριστεί ακόμη ψήφοι. Τα αποτελέσματα θα εμφανιστούν μετά την πρώτη συμμετοχή.</p>;

  const optionsWithStats = options.map((option, index) => ({
    ...option,
    label: option.text || option.displayText || t('numbered_option', { number: index + 1 }),
    voteCount: option.voteCount || 0,
  }));
  
  // Sort by vote count descending only when sortByVotes is enabled
  if (sortByVotes) {
    optionsWithStats.sort((a, b) => b.voteCount - a.voteCount);
  }
  
  // Chart data
  const chartBorderColors = optionsWithStats.map(opt =>
    getPollOptionColor(poll, opt, options.findIndex(original => original.id === opt.id))
  );
  const chartBackgroundColors = poll.useCustomColors
    ? chartBorderColors.map(color => hexToRgba(color, 0.8))
    : chartBorderColors;

  const chartData = {
    labels: optionsWithStats.map(opt => opt.label.length > 30 ? opt.label.slice(0, 30) + '…' : opt.label),
    datasets: [
      {
        label: groupLabel || 'Ψήφοι',
        data: optionsWithStats.map(opt => opt.voteCount),
        backgroundColor: chartBackgroundColors,
        borderColor: chartBorderColors,
        borderWidth: 2,
      },
    ],
  };
  
  // Chart options
  const chartInteraction = {
    onHover: (_event, elements) => setHighlightedId(elements.length ? optionsWithStats[elements[0].index]?.id : null),
    onClick: (_event, elements) => setHighlightedId(elements.length ? optionsWithStats[elements[0].index]?.id : null),
  };
  const highlightOption = (option, index) => {
    setHighlightedId(option.id);
    const chart = chartRef.current;
    if (chart) { chart.setActiveElements([{ datasetIndex: 0, index }]); chart.update('none'); }
  };
  const barOptions = {
    ...chartInteraction,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      title: {
        display: Boolean(groupLabel),
        text: groupLabel || 'Αποτελέσματα Ψηφοφορίας',
        font: {
          size: 16,
          weight: 'bold',
        },
      },
      tooltip: {
        callbacks: {
          title: function(contexts) {
            const index = contexts[0]?.dataIndex;
            return optionsWithStats[index]?.label ?? contexts[0]?.label ?? '';
          },
          label: function(context) {
            const value = context.parsed.y;
            const total = context.dataset.data.reduce((a, b) => a + b, 0);
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
            return `${value} ψήφοι (${percentage}%)`;
          }
        }
      }
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          stepSize: 1,
        },
      },
      x: {
        ticks: {
          maxRotation: 45,
          minRotation: 0,
          font: {
            size: 11,
          },
        },
      },
    },
  };
  
  const pieOptions = {
    ...chartInteraction,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      title: {
        display: Boolean(groupLabel),
        text: groupLabel || 'Αποτελέσματα Ψηφοφορίας',
        font: {
          size: 16,
          weight: 'bold',
        },
      },
      tooltip: {
        callbacks: {
          label: function(context) {
            const label = context.label || '';
            const value = context.parsed;
            const total = context.dataset.data.reduce((a, b) => a + b, 0);
            const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
            return `${label}: ${value} ψήφοι (${percentage}%)`;
          }
        }
      }
    },
  };
  
  const handleExportChart = () => {
    const canvas = chartRef.current?.canvas;
    if (canvas) {
      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `poll-${poll.id}-results${group ? `-${group}` : ''}.png`;
      link.href = url;
      link.click();
    }
    setExportMenuOpen(false);
  };

  const handleExportJson = async () => {
    setIsExportingJson(true);
    setExportMenuOpen(false);
    setExportError('');
    try {
      const response = await pollAPI.exportData(poll.id);
      if (response.success) {
        const json = JSON.stringify(response.data, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `poll-${poll.id}-audit.json`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Failed to export poll data:', err);
      setExportError('Σφάλμα κατά την εξαγωγή δεδομένων. Δοκιμάστε ξανά.');
    } finally {
      setIsExportingJson(false);
    }
  };
  
  const isBinaryPoll = poll.type === 'binary' && options.length === 2;
  const hasAudienceTotals = poll.authenticatedVoteCount !== undefined && poll.unauthenticatedVoteCount !== undefined;
  const population = poll.location?.population_override ?? poll.location?.population;
  const populationShare = !group && population > 0 ? Math.round(totalVotes / population * 100) : null;

  if (isBinaryPoll) {
    return (
      <div className="space-y-4">
        <BinarySplitBar options={optionsWithStats} totalVotes={totalVotes} useCustomColors={poll.useCustomColors} />
        {hasAudienceTotals && (
          <div className="bg-white border border-gray-200 rounded-lg px-6 py-4">
            <div className="text-sm text-gray-600">
              <div className="flex justify-between">
                <span>Συνδεδεμένοι χρήστες:</span>
                <span className="font-medium">{poll.authenticatedVoteCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Ψήφοι επισκεπτών:</span>
                <span className="font-medium">{poll.unauthenticatedVoteCount}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const chartControls = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setChartType('bar')}
          aria-pressed={chartType === 'bar'}
          className={`px-4 py-2 rounded-md text-sm font-medium transition ${
            chartType === 'bar'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
          }`}
        >
          Ράβδοι
        </button>
        <button
          onClick={() => setChartType('pie')}
          aria-pressed={chartType === 'pie'}
          className={`px-4 py-2 rounded-md text-sm font-medium transition ${
            chartType === 'pie'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
          }`}
        >
          Πίτα
        </button>
        <button
          onClick={() => setChartType('doughnut')}
          aria-pressed={chartType === 'doughnut'}
          className={`px-4 py-2 rounded-md text-sm font-medium transition ${
            chartType === 'doughnut'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
          }`}
        >
          Ντόνατς
        </button>
      </div>

      {/* Export controls */}
      <div className="flex flex-col items-end gap-1">
        {exportError && (
          <p className="text-xs text-red-600">{exportError}</p>
        )}
        {canEdit ? (
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={() => setExportMenuOpen(prev => !prev)}
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition text-sm font-medium"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
              Εξαγωγή
              <ChevronDownIcon className="h-3 w-3" />
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1 w-48 bg-white border border-gray-200 rounded-md shadow-lg z-10">
                <button
                  onClick={handleExportChart}
                  className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-t-md"
                >
                  Εξαγωγή ως PNG
                </button>
                <button
                  onClick={handleExportJson}
                  disabled={isExportingJson}
                  className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 rounded-b-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isExportingJson ? 'Γίνεται λήψη...' : 'Εξαγωγή δεδομένων (JSON)'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={handleExportChart}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 transition text-sm font-medium"
          >
            <ArrowDownTrayIcon className="h-4 w-4" />
            Εξαγωγή
          </button>
        )}
      </div>
    </div>
  );
  const chart = (
    <div className="min-w-0 rounded-xl border border-brand-border bg-white p-3 sm:p-4">
      <div style={{ height: chartType === 'bar' ? '440px' : '320px' }}>
        {chartType === 'bar' && <Bar ref={chartRef} data={chartData} options={barOptions} />}
        {chartType === 'pie' && <Pie ref={chartRef} data={chartData} options={pieOptions} />}
        {chartType === 'doughnut' && <Doughnut ref={chartRef} data={chartData} options={pieOptions} />}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {!showRankingFirst && chartControls}
      <div className={showRankingFirst ? undefined : 'grid items-start gap-4 lg:grid-cols-2'}>
        {!showRankingFirst && chart}
        <div className="overflow-hidden rounded-xl border border-brand-border bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-ivory px-4 py-2.5">
            <h3 className="text-sm font-semibold text-charcoal">{t('vote_breakdown.count', { count: totalVotes })}</h3>
            <button
              type="button"
              onClick={() => setSortByVotes(prev => !prev)}
              aria-pressed={sortByVotes}
              aria-label="Εναλλαγή σειράς ταξινόμησης"
              className="min-h-9 rounded-lg px-2.5 text-sm font-medium text-blue-700 hover:bg-blue-100"
            >
              {sortByVotes ? 'Κατά ψήφους' : 'Αρχική σειρά'}
            </button>
          </div>

          <ul className="divide-y divide-brand-border">
            {optionsWithStats.map((option, index) => {
              const share = option.voteCount / totalVotes;
              const percentage = format.number(share, { style: 'percent', maximumFractionDigits: 1 });
              const voteCount = t('vote_breakdown.count', { count: option.voteCount });
              return (
                <li key={option.id} className={`px-4 py-3 transition ${highlightedId === option.id ? 'bg-blue-50 ring-2 ring-inset ring-blue-500' : ''}`}>
                  <button
                    type="button"
                    className="w-full text-left focus-visible:outline-blue-600"
                    onMouseEnter={() => highlightOption(option, index)}
                    onFocus={() => highlightOption(option, index)}
                    onClick={() => highlightOption(option, index)}
                    aria-label={`${option.label}: ${percentage}, ${voteCount}`}
                    aria-pressed={highlightedId === option.id}
                  >
                    <span className="flex items-start justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2 font-medium text-charcoal">
                        <PollOptionLogo poll={poll} option={option} />
                        <span className="[overflow-wrap:anywhere]">{option.label}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums text-gray-600">
                        <strong className="text-charcoal">{percentage}</strong>
                        {' · '}{voteCount}
                      </span>
                    </span>
                    <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-gray-100">
                      <span className="block h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: chartBorderColors[index] }} />
                    </span>
                  </button>
                  {!group && <PublicVoters voters={option.publicVoters} />}
                </li>
              );
            })}
          </ul>

          {(hasAudienceTotals || populationShare !== null) && (
            <div className="space-y-2 border-t border-brand-border bg-ivory px-4 py-3 text-sm text-gray-600">
              {hasAudienceTotals && (
                <dl>
                  <div className="flex justify-between gap-3">
                    <dt>Συνδεδεμένοι χρήστες</dt><dd className="tabular-nums">{poll.authenticatedVoteCount}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Ψήφοι επισκεπτών</dt><dd className="tabular-nums">{poll.unauthenticatedVoteCount}</dd>
                  </div>
                </dl>
              )}
              {populationShare !== null && (
                <p><strong className="text-charcoal">{populationShare}%</strong> του πληθυσμού της τοποθεσίας έχει ψηφίσει.</p>
              )}
            </div>
          )}
        </div>
      </div>
      {showRankingFirst && (
        <details className="rounded-xl border border-brand-border p-3 sm:p-4">
          <summary className="cursor-pointer text-sm font-semibold text-blue-800">{t('vote_breakdown.charts')}</summary>
          <div className="mt-4 space-y-3">{chartControls}{chart}</div>
        </details>
      )}
    </div>
  );
}

/**
 * Split-bar result view for binary polls.
 * Shows a full-width horizontal bar split proportionally between the two options.
 */
function BinarySplitBar({ options, totalVotes, useCustomColors }) {
  const t = useTranslations('polls');
  const format = useFormatter();
  const sides = [...options].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  return (
    <div className="space-y-3 rounded-xl border border-brand-border p-4">
      <h3 className="text-sm font-semibold text-charcoal">{t('vote_breakdown.count', { count: totalVotes })}</h3>
      <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-gray-100">
        {sides.map((option, index) => (
          <span
            key={option.id}
            style={{
              width: `${option.voteCount / totalVotes * 100}%`,
              backgroundColor: (useCustomColors && option.color) || (index === 0 ? '#15803d' : '#dc2626'),
            }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-3 text-sm">
        {sides.map(option => (
          <li key={option.id} className="min-w-0 last:text-right">
            <div className="font-semibold text-charcoal [overflow-wrap:anywhere]">{option.label}</div>
            <div className="tabular-nums text-gray-600">
              <strong className="text-charcoal">{format.number(option.voteCount / totalVotes, { style: 'percent', maximumFractionDigits: 1 })}</strong>
              {' · '}{t('vote_breakdown.count', { count: option.voteCount })}
            </div>
            <PublicVoters voters={option.publicVoters} />
          </li>
        ))}
      </ul>
    </div>
  );
}
