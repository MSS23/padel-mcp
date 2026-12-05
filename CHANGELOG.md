# Changelog

## Unreleased

### Dependencies
- `npm audit fix`: clears the cross-spawn (critical), body-parser (high) and @hono/node-server advisories. `npm audit` now reports 0 vulnerabilities.
- `@modelcontextprotocol/sdk` 1.32.2.
- vite 5 to 8. `vite.widgets.config.ts` drops `minify: 'esbuild'` (Vite 8 no longer ships esbuild) and uses `import.meta.dirname`.
- zod 3 to 4. No schema changes needed.
- preact 10 to 11, preact-render-to-string 6.8.
- TypeScript 5 to 7. `tsconfig.json` now sets `"types": ["node"]`.
- `@types/node` 22.
- Removed `@mcp-ui/server`: nothing imported it.

### Tooling
- GitHub Actions CI (`.github/workflows/ci.yml`): typecheck, test and widget build on Node 22 for pushes to `main` and pull requests.
- `engines.node` set to `^20.19.0 || >=22.12.0` (Vite 8's minimum).
