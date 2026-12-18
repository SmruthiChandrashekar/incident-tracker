import { Route, Routes } from 'react-router';
import { RequireAuth } from './auth/RequireAuth.jsx';
import { Layout } from './components/Layout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Everything below needs a logged-in user and shares the top navigation. */}
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<PlaceholderPage title="Dashboard" />} />
          <Route path="incidents" element={<PlaceholderPage title="Incidents" />} />
          <Route path="services" element={<PlaceholderPage title="Services" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
