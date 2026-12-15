import { Link, Navigate, Route, Routes } from 'react-router';
import { useMe } from './auth/useMe';
import { ErrorMessage } from './components/ErrorMessage';
import { Section } from './layout/Section';
import { Shell } from './layout/Shell';
import { AuditPage } from './pages/AuditPage';
import { BriefsPage } from './pages/BriefsPage';
import { ClassEditorPage } from './pages/ClassEditorPage';
import { ClassLearningPage } from './pages/ClassLearningPage';
import { ClassesPage } from './pages/ClassesPage';
import { ConceptsPage } from './pages/ConceptsPage';
import { CustomHeistsPage } from './pages/CustomHeistsPage';
import { HomePage } from './pages/HomePage';
import { ImportExportPage } from './pages/ImportExportPage';
import { LoginPage } from './pages/LoginPage';
import { PoolsPage } from './pages/PoolsPage';
import { QuestionEditorPage } from './pages/QuestionEditorPage';
import { QuestionListPage } from './pages/QuestionListPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudentPage } from './pages/StudentPage';
import { UsersPage } from './pages/UsersPage';

const LIBRARY_TABS = [
  { to: '/library/pools', label: 'Question pools' },
  { to: '/library/concepts', label: 'Concept cards' },
  { to: '/library/heists', label: 'My heists' },
];
const SCHOOL_TABS = [
  { to: '/school/settings', label: 'Settings' },
  { to: '/school/users', label: 'People' },
  { to: '/school/audit', label: 'Audit log' },
];

/** Routes; every page except login requires a session. Old addresses still lead somewhere. */
export function App() {
  const me = useMe();
  if (me.isPending) return <p className="center muted">Loading…</p>;
  if (me.isError) return <ErrorMessage error={me.error} />;
  if (!me.data) return <LoginPage />;
  const isAdmin = me.data.role === 'admin';

  return (
    <Routes>
      <Route element={<Shell user={me.data} />}>
        <Route index element={<HomePage />} />
        <Route path="classes" element={<ClassesPage />} />
        <Route path="classes/:id" element={<ClassEditorPage />} />
        <Route path="classes/:id/learning" element={<ClassLearningPage />} />
        <Route path="classes/:id/students/:playerId" element={<StudentPage />} />
        <Route path="questions" element={<QuestionListPage />} />
        <Route path="questions/import" element={<ImportExportPage />} />
        <Route path="questions/:id" element={<QuestionEditorPage />} />
        <Route path="briefs" element={<BriefsPage />} />
        <Route
          path="library"
          element={
            <Section
              title="Library"
              description="What your questions and heists are built from: sets of questions, the concept cards students read, and heists of your own."
              tabs={LIBRARY_TABS}
            />
          }
        >
          <Route index element={<Navigate to="pools" replace />} />
          <Route path="pools" element={<PoolsPage />} />
          <Route path="concepts" element={<ConceptsPage />} />
          <Route path="heists" element={<CustomHeistsPage />} />
        </Route>
        {isAdmin && (
          <Route
            path="school"
            element={
              <Section
                title="School"
                description="The choices that hold for every class in the school, who can sign in to this console, and a record of every change."
                tabs={SCHOOL_TABS}
              />
            }
          >
            <Route index element={<Navigate to="settings" replace />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="audit" element={<AuditPage />} />
          </Route>
        )}
        <Route path="pools" element={<Navigate to="/library/pools" replace />} />
        <Route path="concepts" element={<Navigate to="/library/concepts" replace />} />
        <Route path="heists" element={<Navigate to="/library/heists" replace />} />
        <Route path="import-export" element={<Navigate to="/questions/import" replace />} />
        <Route path="settings" element={<Navigate to="/school/settings" replace />} />
        <Route path="users" element={<Navigate to="/school/users" replace />} />
        <Route path="audit" element={<Navigate to="/school/audit" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function NotFound() {
  return (
    <div className="empty">
      <h1>This page does not exist</h1>
      <Link to="/">Go to the home page</Link>
    </div>
  );
}
