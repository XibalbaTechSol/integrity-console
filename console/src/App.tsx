import { lazy, Suspense } from 'react';
import { Navigate, Routes, Route } from 'react-router-dom';
import 'katex/dist/katex.min.css';
import LandingPage from './LandingPage';
import AuthPage from './pages/AuthPage';
import DocsPage from './pages/DocsPage';
import PrivacyPage from './pages/PrivacyPage';
import TermsPage from './pages/TermsPage';

import { DashboardProvider } from './context/DashboardContext';
import { FleetProvider } from './context/FleetContext';
import { SettingsProvider } from './context/SettingsContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import MainAppLayout from './layouts/MainAppLayout';
import PublicLayout from './layouts/PublicLayout';

// 7 Reimagined Canonical Surfaces (v0.7 Agent-First)
import ProtocolDashboardPage from './pages/ProtocolDashboardPage';
import { AgentIdentityHubPage } from './pages/AgentIdentityHubPage';
import { AisPage } from './pages/AisPage';
import { BccGatePage } from './pages/BccGatePage';
import { ProvenanceEvidencePage } from './pages/ProvenanceEvidencePage';
import { ShieldDefensePage } from './pages/ShieldDefensePage';
import { CortexMemoryPage } from './pages/CortexMemoryPage';
import { WalletsPage } from './pages/WalletsPage';
import { ContractsPage } from './pages/ContractsPage';
import SettingsPage from './pages/SettingsPage';

const WikiPage = lazy(() => import('./pages/WikiPage'));

function App() {
  return (
    <ErrorBoundary fallbackTitle="Integrity Console error">
      <SettingsProvider>
        <FleetProvider>
          <DashboardProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route element={<PublicLayout />}>
                <Route path="/docs" element={<DocsPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
              </Route>
              <Route element={<MainAppLayout />}>
                {/* 7 Primary Surfaces */}
                <Route path="/dashboard" element={<ProtocolDashboardPage />} />
                <Route path="/identity" element={<AgentIdentityHubPage />} />
                <Route path="/intelligence" element={<AisPage />} />
                <Route path="/gate" element={<BccGatePage />} />
                <Route path="/evidence" element={<ProvenanceEvidencePage />} />
                <Route path="/wallets" element={<WalletsPage />} />
                <Route path="/contracts" element={<ContractsPage />} />
                <Route path="/shield" element={<ShieldDefensePage />} />
                <Route path="/cortex" element={<CortexMemoryPage />} />

                {/* Auxiliary */}
                <Route path="/settings" element={<SettingsPage />} />
                <Route
                  path="/wiki"
                  element={
                    <Suspense fallback={<div style={{ minHeight: '60vh' }} />}>
                      <WikiPage />
                    </Suspense>
                  }
                />

                {/* Legacy Redirects */}
                <Route path="/ais" element={<Navigate to="/intelligence" replace />} />
                <Route path="/health" element={<Navigate to="/shield" replace />} />
                <Route path="/overview" element={<Navigate to="/dashboard" replace />} />
                <Route path="/agents" element={<Navigate to="/identity" replace />} />
                <Route path="/agent0" element={<Navigate to="/identity" replace />} />
                <Route path="/passport" element={<Navigate to="/identity" replace />} />
                <Route path="/erc8004" element={<Navigate to="/identity" replace />} />
                <Route path="/fleet" element={<Navigate to="/identity" replace />} />
                <Route path="/treasury" element={<Navigate to="/wallets" replace />} />
                <Route path="/transactions" element={<Navigate to="/evidence" replace />} />
                <Route path="/financials" element={<Navigate to="/wallets" replace />} />
                <Route path="/quant" element={<Navigate to="/identity" replace />} />
                <Route path="/prediction-markets" element={<Navigate to="/identity" replace />} />

                <Route path="/memory" element={<Navigate to="/cortex" replace />} />
                <Route path="/knowledge" element={<Navigate to="/cortex" replace />} />

                <Route path="/security" element={<Navigate to="/shield" replace />} />
                <Route path="/protection" element={<Navigate to="/shield" replace />} />
                <Route path="/kernel" element={<Navigate to="/gate" replace />} />
                <Route path="/kernel-intent" element={<Navigate to="/gate" replace />} />

                <Route path="/records" element={<Navigate to="/evidence" replace />} />
                <Route path="/proofs" element={<Navigate to="/evidence" replace />} />
                <Route path="/activity" element={<Navigate to="/evidence" replace />} />
                <Route path="/correlation" element={<Navigate to="/evidence" replace />} />

                <Route path="/system" element={<Navigate to="/dashboard" replace />} />
                <Route path="/licence" element={<Navigate to="/dashboard" replace />} />
                <Route path="/developer" element={<Navigate to="/settings" replace />} />
              </Route>
            </Routes>
          </DashboardProvider>
        </FleetProvider>
      </SettingsProvider>
    </ErrorBoundary>
  );
}

export default App;
