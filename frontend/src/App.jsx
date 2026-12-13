import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ROLES, useAuth } from './context/AuthContext.jsx';
import { SyncProvider } from './context/SyncContext.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ParticipantsPage } from './pages/ParticipantsPage.jsx';
import { ParticipantFormPage } from './pages/ParticipantFormPage.jsx';
import { ParticipantProfilePage } from './pages/ParticipantProfilePage.jsx';
import { VerificationPage } from './pages/VerificationPage.jsx';
import { RegistrationDeskPage } from './pages/RegistrationDeskPage.jsx';
import { AttendancePage } from './pages/AttendancePage.jsx';
import { HospitalityPage } from './pages/HospitalityPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';
import { UsersPage } from './pages/UsersPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { StaffOperationsDashboard } from './pages/StaffOperationsDashboard.jsx';

function SuperAdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] text-sm text-slate-600">
        Verifying BRYS Delegate Affairs Hub session...
      </div>
    );
  }
  if (!user) {
    return <LoginPage />;
  }
  // Non-Super-Admin roles get ONLY the unified single-page Staff Operations Dashboard
  if (user.role !== ROLES.SUPER_ADMIN) {
    return <StaffOperationsDashboard />;
  }
  return <AppLayout>{children}</AppLayout>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <SuperAdminRoute>
            <DashboardPage />
          </SuperAdminRoute>
        }
      />

      {/* Participants */}
      <Route
        path="/participants"
        element={
          <SuperAdminRoute>
            <ParticipantsPage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/participants/new"
        element={
          <SuperAdminRoute>
            <ParticipantFormPage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/participants/:id"
        element={
          <SuperAdminRoute>
            <ParticipantProfilePage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/participants/:id/edit"
        element={
          <SuperAdminRoute>
            <ParticipantFormPage />
          </SuperAdminRoute>
        }
      />

      {/* Verification */}
      <Route
        path="/verification/identity"
        element={
          <SuperAdminRoute>
            <VerificationPage mode="identity" />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/verification/aadhaar"
        element={
          <SuperAdminRoute>
            <VerificationPage mode="aadhaar" />
          </SuperAdminRoute>
        }
      />

      {/* Registration Desk */}
      <Route
        path="/desk/search"
        element={
          <SuperAdminRoute>
            <RegistrationDeskPage mode="search" />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/desk/activity"
        element={
          <SuperAdminRoute>
            <RegistrationDeskPage mode="activity" />
          </SuperAdminRoute>
        }
      />

      {/* Attendance */}
      <Route
        path="/attendance/day/:day"
        element={
          <SuperAdminRoute>
            <AttendancePage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/attendance/reports"
        element={
          <SuperAdminRoute>
            <AttendancePage showReports />
          </SuperAdminRoute>
        }
      />

      {/* Hospitality (Accommodation & Rooms only) */}
      <Route
        path="/hospitality/accommodation"
        element={
          <SuperAdminRoute>
            <HospitalityPage mode="accommodation" />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/hospitality/rooms"
        element={
          <SuperAdminRoute>
            <HospitalityPage mode="rooms" />
          </SuperAdminRoute>
        }
      />

      {/* Reports, Users, Audit, Settings */}
      <Route
        path="/reports"
        element={
          <SuperAdminRoute>
            <ReportsPage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/users"
        element={
          <SuperAdminRoute>
            <UsersPage />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <SuperAdminRoute>
            <SettingsPage />
          </SuperAdminRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SyncProvider>
          <AppRoutes />
        </SyncProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
