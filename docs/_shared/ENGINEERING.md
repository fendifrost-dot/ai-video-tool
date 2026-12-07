# Engineering — stack, commands, conventions

Moved from `AGENTS.md`. Wardrobe policy, what may ship, and his likeness are in [`HARD_RULES.md`](HARD_RULES.md). Deploy ids and the forbidden list are in [`.deployment/manifest.yml`](../../.deployment/manifest.yml).

## Stack

| Layer | Technology |
|-------|------------|
| App framework | TanStack Start + TanStack Router |
| UI | React 19, Tailwind CSS 4, Radix UI |
| Build | Vite 7, `@lovable.dev/vite-tanstack-config` |
| Runtime | Cloudflare Workers (`wrangler.jsonc`, `src/server.ts`) |
| Backend | Supabase (Postgres, Storage, Edge Functions), Lovable-managed |
| Tests | Vitest + Testing Library (jsdom) |
| Package manager | npm (also has `bun.lock`) |

## Commands

```bash
npm run dev          # Vite dev server
npm run build        # Production build (Vite + Cloudflare)
npm run build:dev    # Development-mode build
npm run preview      # Preview production build
npm run test         # Vitest (single run)
npm run test:watch   # Vitest watch mode
npm run lint         # ESLint
npm run format       # Prettier
```

**Always run `npm run build` and `npm run test` after non-trivial changes.**

## Repo layout

```
src/
  routes/           # TanStack file-based routes
  pages/            # Page components
  components/       # UI and feature components
  lib/              # Business logic (providers, queries, export, timeline, garment, prompts)
  integrations/     # Supabase client, types, auth
  server.ts         # Cloudflare SSR entry (error wrapper around TanStack server-entry)
  start.ts          # TanStack Start middleware (Supabase auth, error handling)
supabase/
  functions/        # Edge functions (VTON, compose-look, faceswap, provider proxies)
  migrations/       # SQL migrations
wrangler.jsonc      # Cloudflare Workers config (main: src/server.ts)
vite.config.ts      # Minimal — most plugins come from Lovable config
```

## Build constraints (do not break)

`vite.config.ts` uses `@lovable.dev/vite-tanstack-config`. **Do not manually add** these plugins or the app will break with duplicates:

- tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only)
- componentTagger (dev-only), VITE_* env injection, `@` path alias
- React/TanStack dedupe, error logger plugins, sandbox detection

TanStack Start server entry is redirected to `src/server.ts` via `tanstackStart.server.entry: "server"`.
`wrangler.jsonc` `main` alone is insufficient — the Cloudflare plugin builds from `src/server.ts`.

## Coding conventions

- TypeScript strict; use `@/` path alias for `src/`.
- Queries in `src/lib/queries/`, co-locate `*.test.ts` next to modules.
- UI primitives in `src/components/ui/` (shadcn-style).
- Prefer extending existing functions over new abstractions.
- Comments only for non-obvious business logic.

## Environment

- `.env` exists locally (do not commit secrets).
- Project ids: [`.deployment/manifest.yml`](../../.deployment/manifest.yml). Do not copy them into a second file.
- **No standalone Supabase / no `supabase` CLI for migrations.** SQL → Lovable SQL editor; frontend → Publish; edge → Lovable redeploy. See [`HARD_RULES.md`](HARD_RULES.md).

## Key edge functions

- `wardrobe-vton-proxy` — IDM-VTON / CatVTON garment transfer
- `grok-image-garment-proxy` — Grok Image-Edit full-outfit hero frames (`XAI_API_KEY`); **legacy, drafts only**
- `compose-look-proxy` — compose references, segment, remove-bg (no generative garment truth)
- `fal-queue-poll-proxy` — poll Fal async jobs
- `proxy-provider-call` — generic provider proxy
- `ingest-provider-job` — provider job ingestion

What ships, and clothing on his real footage, is [`HARD_RULES.md`](HARD_RULES.md), not this list.

## Provider integrations

Provider clients live in `src/lib/providers/` (fal, grok, higgsfield, pika, runway, veo, manual).
Registry: `src/lib/providers/registry.ts`. Job API: `src/lib/providerJobs/`.

Grok billing and surfaces: [`GROK_LANES.md`](GROK_LANES.md).
