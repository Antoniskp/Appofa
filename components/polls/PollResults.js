'use client';

import PollOptionLogo from './PollOptionLogo';
import PollVoteBreakdown, { PublicVoters } from './PollVoteBreakdown';
import { getPollOptionColor } from '@/lib/poll-chart-colors';
import { getPollVoteGroups, hasGuestPollResults } from '@/lib/poll-results';

import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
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

  if (hasGuestPollResults(poll)) return <SplitPollResults poll={poll} canEdit={canEdit} />;

  return <PollChartResults poll={poll} canEdit={canEdit} />;
}

function SplitPollResults({ poll, canEdit }) {
  const t = useTranslations('polls');
  const [chartGroup, setChartGroup] = useState('account');
  const groups = getPollVoteGroups(poll.options || []);
  const chartGroups = groups?.filter(group => group.totalVotes > 0) || [];
  const selectedGroup = chartGroups.find(group => group.key === chartGroup) || chartGroups[0];

  return (
    <div className="space-y-4">
      <PollVoteBreakdown poll={poll} groups={groups} showPublicVoters />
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
  const [chartType, setChartType] = useState('doughnut'); // 'bar', 'pie', 'doughnut'
  const [highlightedId, setHighlightedId] = useState(null);
  const [sortByVotes, setSortByVotes] = useState(false);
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

  const optionsWithStats = options.map(option => ({
    ...option,
    voteCount: option.voteCount || 0,
    percentage: totalVotes > 0 ? ((option.voteCount || 0) / totalVotes * 100).toFixed(1) : 0,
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
    labels: optionsWithStats.map(opt => opt.text.length > 30 ? opt.text.slice(0, 30) + '…' : opt.text),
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
            return optionsWithStats[index]?.text ?? contexts[0]?.label ?? '';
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

  return (
    <div className="space-y-6">
      {/* Binary poll — special split-bar view */}
      {isBinaryPoll && (
        <>
          <BinarySplitBar options={optionsWithStats} totalVotes={totalVotes} useCustomColors={poll.useCustomColors} />
          {poll.authenticatedVoteCount !== undefined && poll.unauthenticatedVoteCount !== undefined && (
            <div className="bg-white border border-gray-200 rounded-lg px-6 py-4">
              <div className="text-sm text-gray-600">
                <div className="flex justify-between">
                  <span>Συνδεδεμένοι χρήστες:</span>
                  <span className="font-medium">{poll.authenticatedVoteCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Ανώνυμες ψήφοι:</span>
                  <span className="font-medium">{poll.unauthenticatedVoteCount}</span>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Chart Type Toggle, Chart Display, and Detailed Results — only for non-binary polls */}
      {!isBinaryPoll && (
        <>
      {/* Chart Type Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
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
      
      <p className="text-sm font-semibold text-gray-600">{totalVotes.toLocaleString('el-GR')} ψήφοι συνολικά</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
      {/* Chart Display */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 lg:sticky lg:top-24">
        <div style={{ height: chartType === 'bar' ? '440px' : '320px' }}>
          {totalVotes === 0 && <p className="text-center text-sm text-gray-500">Δεν έχουν καταχωριστεί ακόμη ψήφοι.</p>}
          {chartType === 'bar' && <Bar ref={chartRef} data={chartData} options={barOptions} />}
          {chartType === 'pie' && <Pie ref={chartRef} data={chartData} options={pieOptions} />}
          {chartType === 'doughnut' && <Doughnut ref={chartRef} data={chartData} options={pieOptions} />}
        </div>
      </div>
      
      {/* Detailed Results Table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex flex-wrap gap-2 items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">Ανάλυση αποτελεσμάτων</h3>
          <button
            onClick={() => setSortByVotes(prev => !prev)}
            aria-pressed={sortByVotes}
            aria-label="Εναλλαγή σειράς ταξινόμησης"
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition ${
              sortByVotes
                ? 'bg-blue-600 text-white'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            {sortByVotes ? 'Κατά ψήφους' : 'Αρχική σειρά'}
          </button>
        </div>
        
        <div className="divide-y divide-gray-200">
          {optionsWithStats.map((option, index) => {
            return (
              <div key={option.id} className={`px-3 py-2 transition ${highlightedId === option.id ? 'bg-blue-50 ring-2 ring-inset ring-blue-500' : ''}`}>
                <button type="button" className="w-full text-left focus-visible:outline-blue-600" onMouseEnter={() => highlightOption(option, index)} onFocus={() => highlightOption(option, index)} onClick={() => highlightOption(option, index)} aria-label={`${option.text}: ${option.percentage}%, ${option.voteCount} ψήφοι`} aria-pressed={highlightedId === option.id}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: chartBackgroundColors[index] }} />
                    <PollOptionLogo poll={poll} option={option} />
                    <span className="font-medium text-gray-900">{option.text}</span>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-lg font-bold text-gray-900">{option.voteCount}</div>
                    <div className="text-sm text-gray-500">{option.percentage}%</div>
                  </div>
                </div>
                </button>
                {!group && <PublicVoters voters={option.publicVoters || []} />}
              </div>
            );
          })}
        </div>
        
        {/* Total Votes Summary */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-gray-700">Σύνολο Ψήφων:</span>
            <span className="text-xl font-bold text-blue-600">{totalVotes}</span>
          </div>
          
          {poll.authenticatedVoteCount !== undefined && poll.unauthenticatedVoteCount !== undefined && (
            <div className="mt-2 text-sm text-gray-600">
              <div className="flex justify-between">
                <span>Συνδεδεμένοι χρήστες:</span>
                <span className="font-medium">{poll.authenticatedVoteCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Ανώνυμες ψήφοι:</span>
                <span className="font-medium">{poll.unauthenticatedVoteCount}</span>
              </div>
            </div>
          )}

          {!group && (() => {
            const effectivePopulation = poll.location?.population_override ?? poll.location?.population;
            if (!effectivePopulation || effectivePopulation <= 0 || totalVotes === 0) return null;
            const pct = Math.round(totalVotes / effectivePopulation * 100);
            return (
              <p className="mt-3 text-sm text-gray-600 border-t border-gray-200 pt-2">
                <span className="font-semibold text-gray-800">{pct}%</span> του πληθυσμού της τοποθεσίας έχει ψηφίσει.
              </p>
            );
          })()}
        </div>
      </div>
      </div>
        </>
      )}
    </div>
  );
}

/**
 * Split-bar result view for binary polls.
 * Shows a full-width horizontal bar split proportionally between the two options.
 */
function BinarySplitBar({ options, totalVotes, useCustomColors }) {
  // Display in original order (order 0 = yes/agree, order 1 = no/disagree)
  const sorted = [...options].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const [opt1, opt2] = sorted;

  const pct1 = totalVotes > 0 ? parseFloat(opt1.percentage) : 50;
  const pct2 = totalVotes > 0 ? parseFloat(opt2.percentage) : 50;

  const color1 = (useCustomColors && opt1.color) ? opt1.color : null;
  const color2 = (useCustomColors && opt2.color) ? opt2.color : null;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 lg:sticky lg:top-24">
      <h3 className="text-base font-semibold text-gray-700 mb-4 text-center">Αποτέλεσμα</h3>

      {/* Labels */}
      <div className="flex justify-between text-sm font-medium mb-2">
        <span
          className={color1 ? undefined : 'text-green-600'}
          style={color1 ? { color: color1 } : undefined}
        >
          {opt1.text}
        </span>
        <span
          className={color2 ? undefined : 'text-red-600'}
          style={color2 ? { color: color2 } : undefined}
        >
          {opt2.text}
        </span>
      </div>

      {/* Split bar */}
      <div className="flex w-full h-8 rounded-full overflow-hidden">
        <div
          className={color1
            ? 'flex items-center justify-center text-white text-xs font-bold transition-all duration-500'
            : 'bg-green-500 flex items-center justify-center text-white text-xs font-bold transition-all duration-500'}
          style={{ width: `${pct1}%`, ...(color1 ? { backgroundColor: color1 } : {}) }}
        >
          {pct1 > 8 && `${pct1}%`}
        </div>
        <div
          className={color2
            ? 'flex items-center justify-center text-white text-xs font-bold transition-all duration-500'
            : 'bg-red-500 flex items-center justify-center text-white text-xs font-bold transition-all duration-500'}
          style={{ width: `${pct2}%`, ...(color2 ? { backgroundColor: color2 } : {}) }}
        >
          {pct2 > 8 && `${pct2}%`}
        </div>
      </div>

      {/* Percentages below */}
      <div className="flex justify-between text-sm mt-2">
        <span
          className={color1 ? 'font-bold' : 'font-bold text-green-600'}
          style={color1 ? { color: color1 } : undefined}
        >
          {pct1}%
        </span>
        <span
          className={color2 ? 'font-bold' : 'font-bold text-red-600'}
          style={color2 ? { color: color2 } : undefined}
        >
          {pct2}%
        </span>
      </div>

      {(opt1.publicVoters?.length > 0 || opt2.publicVoters?.length > 0) && (
        <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
          <div>
            <div className="text-xs font-semibold text-gray-500 mb-1">{opt1.text}</div>
            <PublicVoters voters={opt1.publicVoters || []} />
          </div>
          <div>
            <div className="text-xs font-semibold text-gray-500 mb-1">{opt2.text}</div>
            <PublicVoters voters={opt2.publicVoters || []} />
          </div>
        </div>
      )}

      {/* Total votes */}
      <div className="text-center text-sm text-gray-500 mt-3">
        {totalVotes} {totalVotes === 1 ? 'ψήφος' : 'ψήφοι'} συνολικά
      </div>
    </div>
  );
}
