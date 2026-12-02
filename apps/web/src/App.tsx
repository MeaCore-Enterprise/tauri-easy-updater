import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { SearchModal } from './components/SearchModal';
import { AppProvider, useApp } from './context/AppContext';
import { DocsPage } from './pages/DocsPage';
import { LandingPage } from './pages/LandingPage';
import { PrivacyPage } from './pages/PrivacyPage';

function AppShell() {
  const { route, t } = useApp();

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t.skipToContent}
      </a>
      <Navbar />
      <main id="main-content">
        {route.page === 'privacy' ? (
          <PrivacyPage />
        ) : route.page === 'docs' ? (
          <DocsPage slug={route.slug ?? 'getting-started'} />
        ) : (
          <LandingPage />
        )}
      </main>
      <Footer />
      <SearchModal />
    </>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
