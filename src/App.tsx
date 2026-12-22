import { Navigate, Route, Routes } from 'react-router-dom';
import { Toast } from './components/Toast';
import { AgentLoopPage } from './pages/AgentLoopPage';
import { BudgetPage } from './pages/BudgetPage';
import { CampusBlueprintPage } from './pages/CampusBlueprintPage';
import { CampusMapPage } from './pages/CampusMapPage';
import { DashboardPage } from './pages/DashboardPage';
import { FestDetailsPage } from './pages/FestDetailsPage';
import { LoginPage } from './pages/LoginPage';
import { PrioritiesReviewPage } from './pages/PrioritiesReviewPage';
import { RisksPage } from './pages/RisksPage';
import { SchedulePage } from './pages/SchedulePage';
import { VendorsPage } from './pages/VendorsPage';
import { VolunteerMobilePage } from './pages/VolunteerMobilePage';
import { VolunteersPage } from './pages/VolunteersPage';
import { WhatIfPage } from './pages/WhatIfPage';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<Navigate to="/setup/details" replace />} />
        <Route path="/setup/details" element={<FestDetailsPage />} />
        <Route path="/setup/blueprint" element={<CampusBlueprintPage />} />
        <Route path="/setup/review" element={<PrioritiesReviewPage />} />

        <Route path="/" element={<DashboardPage />} />
        <Route path="/budget" element={<BudgetPage />} />
        <Route path="/campus-map" element={<CampusMapPage />} />
        <Route path="/schedule" element={<SchedulePage />} />
        <Route path="/vendors" element={<VendorsPage />} />
        <Route path="/volunteers" element={<VolunteersPage />} />
        <Route path="/risks" element={<RisksPage />} />
        <Route path="/what-if" element={<WhatIfPage />} />
        <Route path="/agent" element={<AgentLoopPage />} />

        <Route path="/volunteer" element={<VolunteerMobilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </>
  );
}
