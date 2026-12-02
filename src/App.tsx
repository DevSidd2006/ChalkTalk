import { useEffect, useState } from 'react';
import type { LanguagePreference } from './contracts/chalktalk';
import LandingPage from './pages/LandingPage';
import LessonPage from './pages/LessonPage';
import VideoDemoPage from './pages/VideoDemoPage';

export function navigate(to: string) {
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [launchConfig, setLaunchConfig] = useState<{
    prompt?: string;
    language?: LanguagePreference;
  }>({});

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleStart = (prompt?: string, language?: LanguagePreference) => {
    setLaunchConfig({ prompt, language });
    navigate('/app');
  };

  if (path === '/video' || path === '/demo') {
    return <VideoDemoPage />;
  }

  return path === '/' ? (
    <LandingPage onStart={handleStart} />
  ) : (
    <LessonPage
      onHome={() => navigate('/')}
      initialPrompt={launchConfig.prompt}
      initialLanguage={launchConfig.language}
    />
  );
}
