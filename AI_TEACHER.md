# AI teacher

The tutor prompt now supports Science and Mathematics concepts generally, while preserving deterministic projectile commands. The model selects intent and visual instructions; it does not supply trusted numerical simulation results. Unsupported quantitative requests must fall back to a qualitative explanation or clarification.

English, Hindi and Hinglish are supported through the existing language context. Existing Socratic buckets and ephemeral lesson context remain compatible.

The server adds a deterministic lesson plan to provider context. It classifies intent, subject, teaching mode, objective, visual strategies, segment limits and whether a registered deterministic model is available.

The provider response can supply declarative ChalkScript segments built from general primitives. The server validates bounded segment/action payloads and each action before returning them; malformed native segments fall back to sanitized legacy frames. Live model generation of these native segments has not been verified, and current SSE delivery begins after the provider finishes the response.
