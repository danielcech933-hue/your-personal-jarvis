# ROOM AI STUDIO
- [x] Samostatná stránka /studio chráněná existujícím přihlášením.
- [x] 3D výběr, kamera, transformace a knihovna základního nábytku.
- [x] Trvalé lokální ukládání oddělené od původního JARVIS pokoje.
- [x] České lokální příkazy a testy jejich zpracování.
- [x] AI chat přes existující Lovable AI Gateway se strukturovanými akcemi pro přidávání, přesun, rotaci, změnu rozměrů, stylu, kopírování a mazání objektů.
- [x] AI vytváří vlastní editovatelné 3D objekty z bezpečných geometrických dílů (kvádry, koule a válce), které se vykreslují přímo v Three.js.
- [x] Rozšířený katalog 12 dalších editovatelných 3D modelů z geometrických dílů.
- [x] Samostatný interaktivní 2D půdorys s přetahováním objektů a mřížkou po 10 cm.
- [x] Historie undo/redo, duplikování, mazání a klávesové zkratky.
- [x] Import/export JSON s validací, export SVG půdorysu a CSV seznamu nábytku.
- [x] Nastavitelné rozměry místnosti (šířka 4–12 m, hloubka 2,5–8 m) synchronizované mezi 2D, 3D a AI.
- [x] Cloudové načítání a automatické ukládání hlavního návrhu vázané na účet, se Supabase RLS a lokální zálohou.
- [x] Správa více samostatných cloudových projektů (vytvoření, přepnutí, přejmenování, smazání).
- [x] Soukromý import a vykreslení GLB 2.0 modelů s validačními limity a RLS úložištěm.
- [x] Přenosný ZIP export/import projektu včetně binárních GLB assetů a kontroly integrity.
- [ ] Fotorealistické cloudové renderování.
- [ ] Ruční ověření všech interakcí v prohlížeči a desktopu/mobilu.

Podrobný release checklist: `docs/STUDIO_FINALIZATION.md`.

## Přesné ovládání prostoru (bez změn renderování)
- [x] Bezpečné helpery a testy geometrie stěn a rotace.
- [x] Inspector stěn a nábytku, přichytávání a historie (čeká ruční QA).
- [x] Technický půdorys, orientace, kreslení a pointer capture (čeká ruční QA).
- [x] Předvolby orbit kamery bez změny render pipeline (čeká ruční QA).
- [ ] Dokumentace, testy, lint, kontrola diffu a ověření dostupných interakcí.
