# Testing

Run `npm test` for Vitest, `npm run typecheck` for TypeScript, and `npm run lint` for the zero-dependency source safety/style gate. The current repository includes contract, scene graph, runtime, adapter, parser, projectile and service tests. Provider calls should be mocked in CI; live provider smoke tests require explicit credentials and are not part of the ordinary test command.
