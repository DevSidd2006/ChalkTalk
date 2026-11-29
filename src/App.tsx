import { useEffect, useState } from 'react';
import LandingPage from './pages/LandingPage';
import LessonPage from './pages/LessonPage';

export function navigate(to: string) {
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Landing page at "/", lesson platform everywhere else (e.g. "/app").
  return path === '/' ? <LandingPage onStart={() => navigate('/app')} /> : <LessonPage />;
}
