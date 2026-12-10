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

- Keep ROOM AI STUDIO isolated at /studio and outside the JARVIS AuthGate; the editor is local-only and must not change existing authenticated workflows.
- Studio layout and pure command parsing live in separate modules, with a dedicated localStorage key seeded from the existing room layout; multiple studio objects must not overwrite JARVIS furniture.
- StudioCanvas dynamically imports the existing Three.js and OrbitControls and reuses buildRoomScene furniture, rendering on changes rather than a perpetual frame loop to reduce idle work.
