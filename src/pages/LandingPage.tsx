import { navigate } from '../App';

export default function LandingPage({ onStart }: { onStart: () => void }) {
  return (
    <div className="landing">
      <header className="landing-header">
        <div className="landing-brand"><span className="landing-logo" aria-hidden="true">CT</span><span>ChalkTalk</span></div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            className="button"
            style={{ backgroundColor: '#0284c7', color: '#fff', border: 'none', fontWeight: 600 }}
            onClick={() => navigate('/video')}
          >
            🎬 Watch Video Demo
          </button>
          <button type="button" className="button button-primary" onClick={onStart}>Start lesson</button>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <p className="eyebrow">Interactive lesson</p>
          <h1>Learn any concept<br />by <em>talking</em> to a chalkboard.</h1>
          <p className="landing-subtitle">
            Ask about gravitation, photosynthesis, or projectile motion — ChalkTalk answers out loud, asks guiding questions, and draws simulations live when they help.
          </p>
          <div className="landing-cta">
            <button type="button" className="button button-primary landing-cta-main" onClick={onStart}>Enter the classroom</button>
            <p className="landing-hint">No signup · Works on phone &amp; desktop · Hindi, Hinglish &amp; English</p>
          </div>
        </section>

        <section className="landing-features" aria-label="Features">
          <article className="landing-card">
            <h2>Voice-first commands</h2>
            <p>Say “gravity aadhi karo” or type it — ChalkTalk understands Hinglish, Hindi and English.</p>
          </article>
          <article className="landing-card">
            <h2>Live chalkboard</h2>
            <p>Watch simulations draw themselves and replay — physics trajectories today, more visuals as concepts grow.</p>
          </article>
          <article className="landing-card">
            <h2>Socratic tutoring</h2>
            <p>Instead of handing over answers, ChalkTalk asks guiding questions until you reason it out.</p>
          </article>
          <article className="landing-card">
            <h2>Two learning levels</h2>
            <p>Intuitive badges for classes 4–7, precise metrics for classes 8–12.</p>
          </article>
        </section>
      </main>

      <footer className="landing-footer">
        <p>Built for curious students · Projectile motion, made conversational</p>
        <button type="button" className="button" onClick={onStart}>Start lesson →</button>
      </footer>
    </div>
  );
}
