# Privacy and security

Sessions are in memory by default. Audio and transcripts are not persisted by this repository. Provider keys must remain in server environment variables and never use browser-exposed `VITE_` secrets.

Generated drawing instructions are sanitized and bounded before rendering. The legacy SVG compatibility layer also applies the shared frame sanitizer before animation, so direct compatibility mounts do not bypass action, coordinate, text, timing or frame-count limits. ChalkScript does not execute code or fetch arbitrary resources. Third-party provider retention policies are external and are not asserted here.
