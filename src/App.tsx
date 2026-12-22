import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequireRole } from './components/RouteGuards';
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

function OrganiserRoute({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <RequireRole allowedRoles={['organiser']}>{children}</RequireRole>
    </RequireAuth>
  );
}

function VolunteerRoute({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <RequireRole allowedRoles={['volunteer']}>{children}</RequireRole>
    </RequireAuth>
  );
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/setup"
          element={
            <OrganiserRoute>
              <Navigate to="/setup/details" replace />
            </OrganiserRoute>
          }
        />
        <Route
          path="/setup/details"
          element={
            <OrganiserRoute>
              <FestDetailsPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/setup/blueprint"
          element={
            <OrganiserRoute>
              <CampusBlueprintPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/setup/review"
          element={
            <OrganiserRoute>
              <PrioritiesReviewPage />
            </OrganiserRoute>
          }
        />

        <Route
          path="/"
          element={
            <OrganiserRoute>
              <DashboardPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/budget"
          element={
            <OrganiserRoute>
              <BudgetPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/campus-map"
          element={
            <OrganiserRoute>
              <CampusMapPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/schedule"
          element={
            <OrganiserRoute>
              <SchedulePage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/vendors"
          element={
            <OrganiserRoute>
              <VendorsPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/volunteers"
          element={
            <OrganiserRoute>
              <VolunteersPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/risks"
          element={
            <OrganiserRoute>
              <RisksPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/what-if"
          element={
            <OrganiserRoute>
              <WhatIfPage />
            </OrganiserRoute>
          }
        />
        <Route
          path="/agent"
          element={
            <OrganiserRoute>
              <AgentLoopPage />
            </OrganiserRoute>
          }
        />

        <Route
          path="/volunteer"
          element={
            <VolunteerRoute>
              <VolunteerMobilePage />
            </VolunteerRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </>
  );
}
