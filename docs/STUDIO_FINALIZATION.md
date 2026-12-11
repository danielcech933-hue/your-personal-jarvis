# ROOM AI STUDIO — finalization checklist

This is the working checklist for the standalone `/studio` interior-design workspace. The original JARVIS room and chat must remain isolated and unchanged.

## Reference products

- Homestyler: primary product benchmark for a browser-first 3D interior workflow, room scenes, furniture assets and visualization.
- Planner 5D: interaction benchmark for accessible 2D/3D planning, a discoverable catalog and project exports.
- SketchUp: geometry benchmark for predictable transforms, snapping and object manipulation.

## Implemented in this pass

- [x] Keep the studio as a separate `/studio` route and preserve its own local-storage key.
- [x] Add an expanded catalog of 12 editable furniture/decor models: bed, wardrobe, chair, dining table, coffee table, bookshelf, TV unit, rug, plant, dresser, nightstand and office chair.
- [x] Make each catalog model real Three.js geometry composed of safe, editable parts.
- [x] Add an interactive 2D floor plan with drag-to-place and 10 cm snapping.
- [x] Keep the 3D viewport with orbit camera, selection and object dragging.
- [x] Add undo/redo history (up to 50 snapshots) and keyboard shortcuts.
- [x] Add duplicate and delete controls for selected objects.
- [x] Add editable project name and browser auto-save.
- [x] Add JSON project import/export with schema validation, bounds, object-count and geometry limits.
- [x] Add SVG floor-plan export.
- [x] Add CSV furniture/inventory export.
- [x] Make room width and depth adjustable (width 4–12 m, depth 2.5–8 m) and keep the 2D plan, 3D room, object constraints and AI scene context in sync.
- [x] Extend the AI architect prompt so it understands the larger furniture catalog and scene geometry.
- [x] Add unit tests for catalog generation, project parsing, rejected invalid imports and export output.
- [x] Keep the existing authenticated AI gateway and leave normal JARVIS chat untouched.

## Implemented product workflow

- [x] Add four starter room templates: living room, bedroom, office and dining room.
- [x] Add searchable and categorised furniture library (12 procedural 3D models).
- [x] Add editable floor finishes: oak, tile, concrete and carpet with custom colour.
- [x] Add procedural wall/floor textures that require no paid texture service.
- [x] Extend the AI architect with validated structured operations for walls, doors, windows, room dimensions and floor finishes.
- [x] Add wall endpoint snapping, exact opening position in metres, room dimension labels and north indicator.
- [x] Enforce globally unique scene element IDs and server-side validation of wall/opening geometry.
- [x] Document the complete construction and AI workflow.

## Implemented architecture workflow

- [x] Add an editable four-wall room shell and persistent wall segments.
- [x] Draw interior partition walls in 2D with 10 cm snapping and edit their endpoints, height, thickness, finish and color.
- [x] Insert doors and windows into walls with real 3D openings, frames, glazing and door panels.
- [x] Validate wall bounds, opening fit and overlap; keep architecture in undo/redo, local/cloud save, JSON/ZIP import/export, SVG/CSV and Blender GLB exports.
- [x] Add an open-cutaway 3D view with an option to show the full shell; keep the original JARVIS room/chat unchanged.
- [x] Document the workflow in `docs/STUDIO_ARCHITECTURE.md`.

## Still required before calling the product fully production-finished

- [x] Add cloud save/load tied to the signed-in user, with an applied database migration and owner-only RLS policies; retain local autosave and JSON backup as fallback.
- [x] Add private cloud project manager: create, switch, rename and delete projects per signed-in user.
- [x] Add private GLB 2.0 import with 10 MB limit, validation of mesh/vertex counts, private owner-folder storage, and Three.js rendering.
- [x] Add a cloud project manager with create, switch, rename and delete flows. Each project is scoped to the signed-in owner by RLS; older primary project IDs remain supported.
- [x] Add portable ZIP project archive with scene JSON and GLB binary assets, validated CRC32 and path restrictions.
- [x] Add a free local photorealistic render workflow: export the complete room as GLB and package it with a Blender Cycles CPU/GPU render script, Windows helper and optional CC0 HDRI support. The render is local, not a paid cloud service; see `docs/STUDIO_BLENDER_RENDER.md`.
- [ ] Run hands-on browser QA in desktop and mobile browsers, including real auth, AI tool execution, reload persistence, import/export and WebGL loss/recovery.
- [ ] Validate accessibility and keyboard navigation with a screen reader and test performance with a large scene.
- [ ] Verify cloud autosave/load with a real signed-in browser session and test expiry/recovery end-to-end.

## Release gate

Do not describe cloud synchronization, GLB import, or browser-tested production readiness as complete until the corresponding checklist item is implemented and verified. The Blender Cycles render pack is implemented, but its final image must be rendered on a machine with Blender installed; in-browser path tracing is not included. Keep the GitHub Actions checks (unit tests, TypeScript and production build) green for every change.
