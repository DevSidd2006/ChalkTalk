# ChalkTalk

ChalkTalk is a voice-first, multilingual learning interface for Indian students. The current implementation combines the existing projectile-motion tutor with versioned ChalkScript rendering, bounded function graphs, deterministic concept engines, progressive lesson delivery and qualitative Science/Mathematics fallback visuals.

## Run locally

```bash
npm install
npm test
npm run build
npm run dev
```

API credentials belong in server environment variables. The browser uses `/api/stt`, `/api/respond`, and `/api/tts`; it must not receive provider keys.

See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the verified feature boundary.
