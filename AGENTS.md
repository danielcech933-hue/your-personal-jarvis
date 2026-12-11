<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep ROOM AI STUDIO isolated at /studio, but protect it with the existing JARVIS AuthGate because its AI chat uses the authenticated AI gateway. Do not change JARVIS behavior outside the studio.
- Studio layout and command/action handling live in separate modules, with a dedicated localStorage key seeded from the existing room layout; multiple studio objects must not overwrite JARVIS furniture. AI tool calls and custom geometry recipes are validated and applied in the browser.
- StudioCanvas dynamically imports the existing Three.js and OrbitControls, reuses buildRoomScene furniture, renders procedural custom models from bounded box/sphere/cylinder recipes, and renders on changes rather than a perpetual frame loop to reduce idle work.

- Keep studio spatial calculations and validation in studio-spatial.ts; reject invalid wall edits without clipping so requested angles, centres and openings remain exact.
- Keep spatial inspector controls separate from RoomStudio; slider rotation commits once on release so undo remains action-based.
- Camera presets only update the existing OrbitControls camera; never change object transforms or the rendering/export pipeline.
