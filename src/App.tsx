import { useEffect, useState } from 'react';
import LandingPage from './pages/LandingPage';
import LessonPage from './pages/LessonPage';
import VideoDemoPage from './pages/VideoDemoPage';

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

  if (path === '/video' || path === '/demo') {
    return <VideoDemoPage />;
  }

  // Landing page at "/", lesson platform everywhere else (e.g. "/app").
  return path === '/' ? <LandingPage onStart={() => navigate('/app')} /> : <LessonPage />;
}
