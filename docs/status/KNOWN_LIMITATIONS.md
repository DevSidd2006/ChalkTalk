# Known limitations

- Projectile remains on the legacy simulation reducer path; registered engines for uniform motion, free fall, pendulum, sinusoidal waves, reflection and refraction now use a separate generic deterministic concept state with comparison metrics.
- The active LessonPage renders validated native ChalkScript segments and adapted legacy frames through the SceneGraph-backed SVG layer. Current provider calls still complete before the server emits segment events, so generation itself is not yet progressively streamed; live provider output for native segments has not been verified.
- General symbolic algebra, full geometry, broad chemistry/biology process engines and arbitrary generated simulations are not implemented; non-registered topics use qualitative composed diagrams and must not be treated as quantitative models.
- Browser consumption of streamed events, browser E2E and live microphone/provider flow require environment-specific checks. The local production bundle builds successfully.
- The Live-token path uses the current catalog model identifier but remains unverified end-to-end.
- No authentication, persistent profile, collaboration, or distributed rate limiter is included; the limiter is intentionally best-effort per serverless instance.
