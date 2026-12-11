import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  addStudioOpeningAtPoint,
  createDefaultRoomOpenings,
  createRoomPerimeterWalls,
  createStudioWall,
  getStudioWallPlanSegments,
  getStudioWallSections,
  resizeStudioPerimeterWalls,
  studioWallLength,
} from './studio-architecture';

describe('ROOM AI STUDIO architecture model', () => {
  test('creates a measured four-wall room with a window and a door', () => {
    const walls = createRoomPerimeterWalls(6.4, 2.5);
    const openings = createDefaultRoomOpenings();
    assert.equal(walls.length, 4);
    assert.deepEqual(walls.map(studioWallLength), [6.4, 2.5, 6.4, 2.5]);
    assert.equal(openings.length, 2);
    assert.equal(openings.find(opening => opening.type === 'door')?.wallId, 'wall-south');
    assert.equal(openings.find(opening => opening.type === 'window')?.wallId, 'wall-north');
  });

  test('splits a wall into separate mesh sections around a door and window', () => {
    const wall = createRoomPerimeterWalls(6.4, 2.5)[0]!;
    const windowOpening = createDefaultRoomOpenings()[0]!;
    const sections = getStudioWallSections(wall, [windowOpening]);
    assert.equal(sections.length, 4);
    assert.ok(sections.some(section => section.bottom === 0 && section.top < wall.height));
    assert.ok(sections.some(section => section.bottom > 0 && section.top === wall.height));
    assert.equal(getStudioWallPlanSegments(wall, [windowOpening]).length, 2);
  });

  test('leaves a full-height doorway gap in the 3D wall geometry', () => {
    const wall = createRoomPerimeterWalls(6.4, 2.5).find(item => item.id === 'wall-south')!;
    const door = createDefaultRoomOpenings().find(opening => opening.type === 'door')!;
    const sections = getStudioWallSections(wall, [door]);
    assert.equal(sections.length, 3);
    assert.equal(sections.filter(section => section.bottom === 0 && section.top === wall.height).length, 2);
    assert.ok(sections.some(section => section.bottom > 0 && section.top === wall.height));
  });

  test('adds a door to the nearest wall and rejects overlapping openings', () => {
    const wall = createRoomPerimeterWalls(6.4, 2.5)[0]!;
    const result = addStudioOpeningAtPoint([wall], [], { x: 0, z: -1.25 }, 'door');
    assert.ok(result.opening);
    assert.equal(result.opening.type, 'door');
    assert.equal(result.opening.sillHeight, 0);
    const overlap = addStudioOpeningAtPoint([wall], [result.opening], { x: 0, z: -1.25 }, 'window');
    assert.equal(overlap.opening, null);
  });

  test('rejects a window click that is too far from a wall', () => {
    const wall = createRoomPerimeterWalls(6.4, 2.5)[0]!;
    const result = addStudioOpeningAtPoint([wall], [], { x: 0, z: 0 }, 'window');
    assert.equal(result.opening, null);
  });

  test('preserves custom partitions and resizes the four perimeter walls', () => {
    const walls = createRoomPerimeterWalls(6.4, 2.5);
    const partition = createStudioWall({ x: -1, z: 0 }, { x: 1, z: 0 }, 0);
    const resized = resizeStudioPerimeterWalls([...walls, partition], 8, 3.5);
    const north = resized.find(wall => wall.id === 'wall-north')!;
    const savedPartition = resized.find(wall => wall.id === partition.id)!;
    assert.equal(studioWallLength(north), 8);
    assert.deepEqual(north.start, { x: -4, z: -1.75 });
    assert.deepEqual(north.end, { x: 4, z: -1.75 });
    assert.deepEqual(savedPartition.start, partition.start);
    assert.deepEqual(savedPartition.end, partition.end);
  });
});
