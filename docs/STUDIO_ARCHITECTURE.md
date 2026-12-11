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
4. Edit width and height; for windows, also set the sill height.

Doors and windows cut real geometry out of the selected wall. The editor rejects openings placed too far from a wall, openings that are too close to an edge, overlaps, and openings taller than the wall.

## 3D visualization

The 3D view starts in **Otevřený řez** mode: the front and right perimeter walls are hidden so the room interior remains visible from the default camera. **Všechny stěny** switches to the complete shell. Custom internal walls remain visible in either mode.

Wall surfaces use editable plaster, brick, concrete, wood or glass material presets and a custom color. Window frames and translucent panes, plus hinged door panels, are generated in 3D. All walls and openings are included in JSON and ZIP project saves, SVG floor-plan export, inventory CSV and GLB/Blender Cycles render exports.

## Project integrity

The parser validates wall IDs, endpoints against room dimensions, minimum segment length, wall height/thickness, opening ownership, edge clearance, dimensions and overlap. Limits are 100 walls and 100 openings per project. Undo/redo, browser autosave and authenticated cloud autosave store architectural edits alongside the furniture layout.
