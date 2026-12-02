import { useState } from 'react';
import { navigate } from '../App';
import type { LanguagePreference } from '../contracts/chalktalk';
import { AppHeader } from '../components/AppHeader';
import { InteractiveLessonPreview } from '../components/landing/InteractiveLessonPreview';

interface LandingPageProps {
  onStart: (initialPrompt?: string, initialLanguage?: LanguagePreference) => void;
}

const FEATURES = [
  {
    title: 'Multilingual voice-first learning',
    body: 'Ask naturally in Hindi, Hinglish, or English — or type anytime when your room is quiet.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" y1="19" x2="12" y2="22" />
      </svg>
    ),
  },
  {
    title: 'Live visual blackboard',
    body: 'Watch trajectories, labeled diagrams, and physics curves draw step-by-step alongside explanations.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <line x1="8" y1="20" x2="16" y2="20" />
        <line x1="12" y1="16" x2="12" y2="20" />
      </svg>
    ),
  },
  {
    title: 'Interactive scientific experiments',
    body: 'Change gravity, speed, or angle by speaking and compare original vs. modified results live.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M9 3h6" />
        <path d="M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />
      </svg>
    ),
  },
  {
    title: 'Socratic tutoring',
    body: 'Instead of giving away answers, ChalkTalk asks guiding questions tailored to Classes 4–7 and 8–12.',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4" />
        <circle cx="12" cy="17" r="0.5" fill="currentColor" />
      </svg>
    ),
  },
];

const STEPS = [
  { num: '01', title: 'Ask', body: 'Speak or type a science or math question in Hindi, Hinglish, or English.' },
  { num: '02', title: 'Visualize', body: 'See the concept or trajectory drawn clearly on the interactive blackboard.' },
  { num: '03', title: 'Experiment', body: 'Tweak variables like gravity or angle and compare outcomes side-by-side.' },
  { num: '04', title: 'Understand', body: 'Reason through Socratic questions to build real conceptual mastery.' },
];

export default function LandingPage({ onStart }: LandingPageProps) {
  const [preferredLanguage, setPreferredLanguage] = useState<LanguagePreference>('hinglish');

  return (
    <div className="landing-page">
      <AppHeader
        navLinks={[
          { href: '#how-it-works', label: 'How It Works' },
          { href: '#features', label: 'Features' },
        ]}
        rightSlot={
          <>
            <label htmlFor="landing-lang" className="sr-only">
              Preferred language
            </label>
            <select
              id="landing-lang"
              className="select-control"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguagePreference)}
            >
              <option value="hinglish">Hinglish</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
            </select>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onStart(undefined, preferredLanguage)}
            >
              Start Learning
            </button>
            <button type="button" className="btn" onClick={() => navigate('/video')}>
              Watch Video Demo
            </button>
          </>
        }
      />

      <main className="landing-container">
        <section className="landing-hero">
          <div>
            <p className="eyebrow">YOUR INTERACTIVE AI CLASSROOM</p>
            <h1>
              Don&apos;t just study science.{' '}
              <span className="accent">Experience it.</span>
            </h1>
            <p className="landing-lead">
              Meet your multilingual AI teacher that listens, explains, draws and experiments with
              you — in Hindi, Hinglish and English.
            </p>
            <div className="hero-cta-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onStart(undefined, preferredLanguage)}
              >
                Start Learning — Free
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  onStart(
                    'Ball ko 45 degree par 20 meter per second se throw karke trajectory dikhao',
                    preferredLanguage
                  )
                }
              >
                Explore a Demo
              </button>
            </div>
            <p className="hero-trust">
              <span>No signup required</span>
              <span aria-hidden="true">·</span>
              <span>Classes 4–12</span>
              <span aria-hidden="true">·</span>
              <span>Works on mobile and desktop</span>
            </p>
          </div>

          <InteractiveLessonPreview />
        </section>

        <section id="features" className="landing-section" aria-label="Features">
          <div className="section-title-row">
            <p className="eyebrow">Why ChalkTalk</p>
            <h2>Built for curious minds, not passive memorization</h2>
          </div>
          <div className="features-grid">
            {FEATURES.map((f) => (
              <article key={f.title} className="feature-card">
                <div className="feature-icon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="landing-section" aria-label="How it works">
          <div className="section-title-row">
            <p className="eyebrow">How It Works</p>
            <h2>Four steps from question to understanding</h2>
          </div>
          <div className="steps-grid">
            {STEPS.map((s) => (
              <article key={s.num} className="step-card">
                <span className="step-num">{s.num}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <span>ChalkTalk — Multilingual AI STEM Classroom for India (Classes 4–12)</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onStart(undefined, preferredLanguage)}
          >
            Enter Classroom →
          </button>
        </div>
      </footer>
    </div>
  );
}
