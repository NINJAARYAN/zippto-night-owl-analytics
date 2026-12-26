/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  BarChart3,
  Brain,
  Database,
  Download,
  FileText,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  Menu,
  MessageSquare,
  TrendingUp,
  X,
} from 'lucide-react';
import analyticsJson from './data/analytics.json';
import type { AnalyticsData, SectionId } from './types';
import { OverviewView } from './components/OverviewView';
import { CfoMemoView } from './components/CfoMemoView';
import { UnitEconomicsView } from './components/UnitEconomicsView';
import { ExperimentView } from './components/ExperimentView';
import { QuestionsView } from './components/QuestionsView';
import { DataQualityView } from './components/DataQualityView';
import { ForecastView } from './components/ForecastView';
import { AiJudgmentView } from './components/AiJudgmentView';
import { AskDataView } from './components/AskDataView';

const data = analyticsJson as AnalyticsData;

interface NavItem {
  id: SectionId;
  label: string;
  breadcrumb: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', breadcrumb: 'Executive Dashboard', icon: LayoutDashboard },
  { id: 'cfo-memo', label: 'CFO Memo', breadcrumb: '1-Page Decision Memo', icon: FileText },
  { id: 'unit-economics', label: 'Unit Economics', breadcrumb: 'Margin & Breakeven', icon: BarChart3 },
  { id: 'experiment', label: 'Experiment', breadcrumb: 'Free Delivery A/B Test', icon: FlaskConical },
  { id: 'questions', label: '12 Questions', breadcrumb: 'Answer Table & SQL', icon: HelpCircle },
  { id: 'data-quality', label: 'Data Quality', breadcrumb: 'Audit & Cleaning Pipeline', icon: Database },
  { id: 'forecast', label: 'Forecast & Halo', breadcrumb: 'Demand Forecast & Simulator', icon: TrendingUp },
  { id: 'ai-judgment', label: 'AI Judgment', breadcrumb: 'Verification & Catches', icon: Brain },
  { id: 'ask-data', label: 'Ask the Data', breadcrumb: 'Interactive Q&A', icon: MessageSquare },
];

export default function App() {
  const [active, setActive] = useState<SectionId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === active) ?? NAV_ITEMS[0];

  const handleSelect = (id: SectionId) => {
    setActive(id);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar (248px) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[248px] shrink-0 bg-surface border-r border-border flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-border flex items-center justify-between">
          <button
            onClick={() => handleSelect('overview')}
            className="text-left font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap cursor-pointer"
          >
            Zippto Night Owl
          </button>
          <button
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-ink-muted hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border text-xs text-ink-subtle space-y-1">
          <p className="font-medium text-ink">Dataset zippto_night_owl_v1.1</p>
          <p className="tabular-nums">316,981 delivered orders · 4 cities</p>
          <p className="tabular-nums">3 Aug – 22 Nov 2026 (16 weeks)</p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Contextual Breadcrumb + 1 Primary Action) */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-surface/95 backdrop-blur-xs border-b border-border flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-ink-muted hover:bg-surface-subtle cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-ink-subtle hidden sm:inline">Night Owl</span>
              <span className="text-border-strong hidden sm:inline">/</span>
              <span className="font-semibold text-ink truncate">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <a
            href="/api/sql"
            download="zippto_night_owl_queries.sql"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download SQL
          </a>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {active === 'overview' && <OverviewView data={data} />}
          {active === 'cfo-memo' && <CfoMemoView data={data} />}
          {active === 'unit-economics' && <UnitEconomicsView data={data} />}
          {active === 'experiment' && <ExperimentView data={data} />}
          {active === 'questions' && <QuestionsView data={data} />}
          {active === 'data-quality' && <DataQualityView data={data} />}
          {active === 'forecast' && <ForecastView data={data} />}
          {active === 'ai-judgment' && <AiJudgmentView />}
          {active === 'ask-data' && <AskDataView />}
        </main>
      </div>
    </div>
  );
}
