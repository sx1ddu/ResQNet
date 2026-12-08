import React, { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import { RequireRole } from './RequireRole.jsx';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.jsx';

const Landing = lazy(() => import('../pages/Landing.jsx'));
const Login = lazy(() => import('../pages/Login.jsx'));
const Register = lazy(() => import('../pages/Register.jsx'));
const AlertsPage = lazy(() => import('../features/alerts/AlertsPage.jsx'));
const PreparednessPage = lazy(() => import('../pages/PreparednessPage.jsx'));
const AccessibilityPage = lazy(() => import('../pages/AccessibilityPage.jsx'));
const PrivacyPage = lazy(() => import('../features/public/PrivacyPage.jsx'));
const NotFound = lazy(() => import('../pages/NotFound.jsx'));

const CitizenDashboardPage = lazy(() => import('../features/citizen/CitizenDashboardPage.jsx'));
const ReportIncidentPage = lazy(() => import('../features/reporting/ReportIncidentPage.jsx'));
const CitizenFacilitiesPage = lazy(() => import('../features/facilities/CitizenFacilitiesPage.jsx'));
const ProfilePage = lazy(() => import('../features/citizen/ProfilePage.jsx'));

const EOCDashboardPage = lazy(() => import('../features/dashboard/EOCDashboardPage.jsx'));
const EOCIncidentDetailPage = lazy(() => import('../features/dashboard/EOCIncidentDetailPage.jsx'));
const VerificationQueuePage = lazy(() => import('../features/verification/VerificationQueuePage.jsx'));
const DirectoryPage = lazy(() => import('../features/verification/DirectoryPage.jsx'));
const BroadcastsPage = lazy(() => import('../features/alerts/BroadcastsPage.jsx'));

const RescueDashboardPage = lazy(() => import('../features/rescue/RescueDashboardPage.jsx'));
const RescueIncidentDetailPage = lazy(() => import('../features/rescue/RescueIncidentDetailPage.jsx'));
const FacilityDashboardPage = lazy(() => import('../features/facilities/FacilityDashboardPage.jsx'));

function PageFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center text-xs font-mono text-slate-500">
      Loading workspace…
    </div>
  );
}

export function AppRoutes() {
  return (
    <ErrorBoundary title="Workspace Error">
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/preparedness" element={<PreparednessPage />} />
          <Route path="/help/preparedness" element={<PreparednessPage />} />
          <Route path="/accessibility" element={<AccessibilityPage />} />
          <Route path="/help/accessibility" element={<AccessibilityPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />

          <Route
            path="/citizen"
            element={
              <RequireRole allowedRoles={['citizen', 'volunteer', 'ngo']}>
                <CitizenDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/citizen/report"
            element={
              <RequireRole allowedRoles={['citizen', 'volunteer', 'ngo']}>
                <ReportIncidentPage />
              </RequireRole>
            }
          />
          <Route
            path="/citizen/facilities"
            element={
              <RequireRole allowedRoles={['citizen', 'volunteer', 'ngo']}>
                <CitizenFacilitiesPage />
              </RequireRole>
            }
          />

          <Route
            path="/eoc"
            element={
              <RequireRole allowedRoles={['eoc', 'admin']}>
                <EOCDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/eoc/incidents/:id"
            element={
              <RequireRole allowedRoles={['eoc', 'admin']}>
                <EOCIncidentDetailPage />
              </RequireRole>
            }
          />
          <Route
            path="/eoc/verification"
            element={
              <RequireRole allowedRoles={['eoc', 'admin']}>
                <VerificationQueuePage />
              </RequireRole>
            }
          />
          <Route
            path="/eoc/directory"
            element={
              <RequireRole allowedRoles={['eoc', 'admin']}>
                <DirectoryPage />
              </RequireRole>
            }
          />
          <Route
            path="/eoc/broadcasts"
            element={
              <RequireRole allowedRoles={['eoc', 'admin']}>
                <BroadcastsPage />
              </RequireRole>
            }
          />

          <Route
            path="/rescue"
            element={
              <RequireRole allowedRoles={['rescue_team']}>
                <RescueDashboardPage />
              </RequireRole>
            }
          />
          <Route
            path="/rescue/incidents/:id"
            element={
              <RequireRole allowedRoles={['rescue_team']}>
                <RescueIncidentDetailPage />
              </RequireRole>
            }
          />

          <Route
            path="/hospital"
            element={
              <RequireRole allowedRoles={['hospital']}>
                <FacilityDashboardPage facilityType="hospital" />
              </RequireRole>
            }
          />
          <Route
            path="/shelter"
            element={
              <RequireRole allowedRoles={['shelter']}>
                <FacilityDashboardPage facilityType="shelter" />
              </RequireRole>
            }
          />

          <Route
            path="/profile"
            element={
              <RequireRole allowedRoles={['citizen', 'volunteer', 'ngo', 'rescue_team', 'hospital', 'shelter', 'eoc', 'admin']}>
                <ProfilePage />
              </RequireRole>
            }
          />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
