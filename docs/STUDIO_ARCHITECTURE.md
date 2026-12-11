# ROOM AI STUDIO — room construction tools

ROOM AI STUDIO now stores architectural geometry as part of the project. Walls and openings are real editable 3D elements, not decorations painted onto the floor plan.

## Start with the room shell

Every new room has four perimeter walls. Room width and depth are editable in the left panel. The perimeter updates when those dimensions change. The starting room also contains one window and one door so that the wall openings are visible in both the plan and the 3D cutaway.

Existing local/cloud scenes created before architectural editing are upgraded when loaded: missing wall data becomes a measured four-wall room with starter door/window openings. Existing furniture, names, private GLB references and AI scene data are preserved.

## Draw internal walls

1. Switch to **2D** in the viewport.
2. Select **+ Stěna** in the toolbar.
3. Press and drag across the floor plan to define the wall. Endpoints snap to the 10 cm grid.
4. Select the new wall. The right-hand inspector lets you set its endpoints, height, thickness, material and color.
5. Press **Výběr** to return to selecting and moving objects.

A wall must be at least 40 cm long. The editor supports up to 100 wall segments per room.

## Add doors and windows

1. Select **+ Dveře** or **+ Okno**.
2. Click directly on the wall where the opening should be placed.
3. Select the door/window marker or the corresponding item in the Stavba list.
4. Edit width, height, position along the wall and, for windows, sill height.

Doors and windows cut real geometry out of the selected wall. The editor rejects openings placed too far from a wall, openings that are too close to an edge, overlaps, and openings taller than the wall. The opening inspector lets you set the exact centre position in metres measured from the start of the selected wall.

## 3D visualization

The 3D view starts in **Otevřený řez** mode: the front and right perimeter walls are hidden so the room interior remains visible from the default camera. **Všechny stěny** switches to the complete shell. Custom internal walls remain visible in either mode.

Wall surfaces use editable plaster, brick, concrete, wood or glass material presets and a custom color. Procedural surface textures provide brick joints, wood grain and concrete/plaster texture without external image dependencies. The floor can use oak planks, ceramic tile, concrete or carpet with a custom tint. Window frames and translucent panes, plus hinged door panels, are generated in 3D. All walls and openings are included in JSON and ZIP project saves, SVG floor-plan export, inventory CSV and GLB/Blender Cycles render exports.

## Project integrity

The parser validates wall IDs, endpoints against room dimensions, minimum segment length, wall height/thickness, opening ownership, edge clearance, dimensions and overlap. Limits are 100 walls and 100 openings per project. Undo/redo, browser autosave and authenticated cloud autosave store architectural edits alongside the furniture layout.

## Starter room templates and furniture catalog

The **Rychlý začátek** panel includes four editable starter layouts: living room, bedroom, office and dining room. Each template creates room dimensions, the four-wall shell, a window, a door and a starter furniture arrangement. Applying a template asks for confirmation because it replaces the current layout.

The furniture catalog contains 12 procedural 3D models. Search by name and filter by bedroom, living room, office or decor. Each model is built from editable geometry and can be positioned, rotated, resized and styled.

## AI architect

The bottom **ROOM AI ARCHITEKT** chat can now create and edit construction elements through validated structured operations, not just describe them. It can add and edit partition walls, doors and windows, change room dimensions, update floor material/colour, and continue to add or modify furniture. The AI receives the actual wall, opening, floor and furniture state from the active project.

Example prompts:
- "Vytvoř příčku od levé stěny doprostřed místnosti."
- "Vlož do příčky dveře široké 90 centimetrů."
- "Na severní stěnu dej okno široké 150 centimetrů a parapet ve výšce 90 centimetrů."
- "Změň podlahu na světlý dub a stěny na teplou bílou."

AI construction geometry is for concept design and visualisation. It is not a certified construction drawing, structural calculation or substitute for a measured/as-built survey.

## Přesné ovládání prostoru

- Příčky: Délka a Úhel ve vlastnostech mění skutečné body A/B kolem středu; délka zachovává směr. Střed X/Z mění umístění. Body A/B zůstávají v rozbalovací skupině. Obvod řídí rozměry místnosti.
- Úhel stěny od A k B: 0° = +X vpravo, 90° = +Z dolů, 180° = −X vlevo, 270° = −Z sever. Rychlé zarovnání a otočení zachovávají střed. Neplatné změny a poškození otvorů se odmítají.
- Nábytek zachovává původní Three.js yaw: kladná rotace otáčí +X k −Z; šipka v půdorysu a kruhový ukazatel používají stejnou konvenci. Číselné pole, slider, kroky a Reset 0°; přichytávání 15° / 5° / vypnuto. Slider ukládá jednu akci po uvolnění.
- Q/E otáčí nábytek o −/+15°, Shift o 45°, Alt o 90°. Esc vrací výběr a ruší rozkreslenou stěnu. Zkratky se neuplatňují v textových polích.
- Mřížka: 5 cm / 10 cm (výchozí) / 25 cm / bez přichycení. Tažení kreslí stěnu; živý náhled ukazuje délku, úhel a ΔX/ΔZ. Shift vynucuje vazbu 15°; blízké rohy se zachytí.
- Půdorys odlišuje obvod a příčky, zvýrazňuje hostitelskou stěnu vybraného otvoru, ukazuje sever, osy a orientaci nábytku.
- Kamera: přední, zadní, levá, pravá, horní a výchozí pohled. Myš: tažení obíhá, kolečko přibližuje, pravé tlačítko posouvá; dotyk používá jeden/dva prsty. Kamera neotáčí nábytkem.

Tato změna nerozšiřuje renderování, capture ani Blender export. Ruční ověření v prohlížeči zatím nebylo provedeno.
