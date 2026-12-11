# Your Personal Jarvis

Your Personal Jarvis is a browser-based personal AI workspace. The application contains two separate experiences:

- **JARVIS** — a personal assistant and interactive companion.
- **ROOM AI STUDIO** — a dedicated 2D/3D interior-design workspace with room construction, furniture placement, project storage and exports.

## ROOM AI STUDIO

ROOM AI STUDIO is built for concept design and interior visualisation. It includes:

- Measured room dimensions and a persistent four-wall room shell.
- 2D floor-plan drawing with 10 cm snapping, interior partitions, doors and windows.
- A 3D cutaway view with an option to show the full room.
- Editable wall and floor finishes.
- A searchable catalog of procedural furniture models and starter room templates.
- AI-assisted editing of furniture, walls, openings, room dimensions and floor materials.
- Cloud projects, local autosave, undo/redo and validated project import/export.
- SVG floor plans, CSV inventories and GLB scene export.
- A free local Blender Cycles render pack for higher-quality still images.

Open the studio at `/studio`.

**Important scope:** ROOM AI STUDIO is a concept-design and visualisation tool. It is not a certified CAD/BIM package, an authorised construction drawing system or a substitute for structural calculations, professional surveying or building approvals.

## Development

The application uses React, TypeScript, TanStack Start/Router, Three.js and Supabase. It is developed with Lovable and synchronized with GitHub.

Requirements:
- Bun (the CI workflow uses Bun 1.3.x)
- Access to the configured Supabase project for authenticated cloud features
- The configured Lovable AI gateway for AI features

Install and start:

```bash
bun install
bun run dev
```

Validation:

```bash
bun test
bunx tsc --noEmit
bun run build
```

## Product release status

The implementation checklist, architecture guide and commercial-release gates are maintained in:

- `docs/STUDIO_ARCHITECTURE.md`
- `docs/STUDIO_BLENDER_RENDER.md`
- `docs/STUDIO_FINALIZATION.md`
- `docs/STUDIO_PRODUCT_READINESS.md`

Automated CI checks are necessary but not sufficient for a commercial release. A real authenticated browser QA session, cross-browser testing, accessibility checks, Blender render verification, security/privacy review and licensing review are still required before accepting paying customers.

## Project development

This project was created with [Lovable](https://lovable.dev). The project editor is available at:

https://lovable.dev/projects/edc9f55a-2d37-45c4-994a-02c0f5f961ae
