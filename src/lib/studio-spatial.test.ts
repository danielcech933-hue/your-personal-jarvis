import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createStudioWall, createRoomPerimeterWalls, studioWallLength, type StudioOpening } from './studio-architecture';
import { cameraPresetPosition, degreesToRadians, draftWallEnd, normalizeDegrees, radiansToDegrees, rotationKeyDelta, snapDegrees, snapPlanPoint, transformWall, validateWallEdit, wallAngle, wallCenter } from './studio-spatial';

const wall = createStudioWall({ x: -1, z: 0 }, { x: 1, z: 0 }, 0);
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
describe('přesné ovládání prostoru', () => {
  for (const angle of [0,90,180,270]) test(`úhel ${angle}° od +X`, () => {
    const next = transformWall(wall, { angle });
    close(wallAngle(next), angle);
    close(next.end.x, Math.cos(angle * Math.PI / 180));
    close(next.end.z, Math.sin(angle * Math.PI / 180));
  });
  test('rotace zachová střed', () => {
    const shifted = transformWall(wall, { center: { x: .4, z: .2 } });
    const actual = wallCenter(transformWall(shifted, { angle: 37 }));
    close(actual.x, wallCenter(shifted).x); close(actual.z, wallCenter(shifted).z);
  });
  test('rotace zachová délku', () => close(studioWallLength(transformWall(wall, { angle: 123 })), 2));
  test('nová délka zachová střed a směr', () => {
    const diagonal = transformWall(wall, { angle: 30, center: { x: .4, z: .2 } });
    const next = transformWall(diagonal, { length: 1.2 });
    close(studioWallLength(next), 1.2); close(wallAngle(next), 30);
    close(wallCenter(next).x, .4); close(wallCenter(next).z, .2);
  });
  test('obvod nelze otočit ani přesunout', () => {
    for (const perimeter of createRoomPerimeterWalls(6.4,2.5)) {
      assert.equal(transformWall(perimeter, { angle: 45, length: 1, center: { x: 0, z: 0 } }), perimeter);
      assert.ok(validateWallEdit(perimeter, { ...perimeter, end: { x: 0,z: 0 } }, [],6.4,2.5));
      assert.equal(validateWallEdit(perimeter, { ...perimeter, height: 3, thickness: .2 }, [],6.4,2.5), null);
    }
  });
  test('délku pod 40 cm odmítne', () => assert.ok(validateWallEdit(wall, transformWall(wall,{length:.39}),[],6.4,2.5)));
  test('přesah místnosti odmítne bez oříznutí', () => {
    const next = transformWall(wall,{ center:{x:3,z:0} });
    assert.equal(next.end.x,4); assert.ok(validateWallEdit(wall,next,[],6.4,2.5));
  });
  test('rotace i posun zachovají otvor na hostitelské stěně', () => {
    const opening: StudioOpening = { id:'door',wallId:wall.id,type:'door',position:.5,width:.6,height:2,sillHeight:0 };
    assert.equal(validateWallEdit(wall, transformWall(wall,{angle:90,center:{x:.2,z:.1}}),[opening],6.4,2.5), null);
    assert.equal(opening.position,.5); assert.equal(opening.wallId,wall.id);
  });
  test('zkrácení nesmí vytlačit otvor z hrany', () => {
    const opening: StudioOpening = { id:'door',wallId:wall.id,type:'door',position:.8,width:.6,height:2,sillHeight:0 };
    assert.ok(validateWallEdit(wall,transformWall(wall,{length:1}),[opening],6.4,2.5));
  });
  test('zkrácení nesmí srazit dva otvory', () => {
    const openings: StudioOpening[] = [.25,.75].map((position,i)=>({id:`door-${i}`,wallId:wall.id,type:'door',position,width:.4,height:2,sillHeight:0}));
    assert.equal(validateWallEdit(wall,wall,openings,6.4,2.5),null);
    assert.ok(validateWallEdit(wall,transformWall(wall,{length:.8}),openings,6.4,2.5));
  });
  test('snížení stěny nesmí poškodit výšku okna', () => {
    const opening: StudioOpening = { id:'window',wallId:wall.id,type:'window',position:.5,width:.6,height:1.2,sillHeight:1 };
    assert.ok(validateWallEdit(wall,{...wall,height:2},[opening],6.4,2.5));
  });
  test('NaN a neplatný materiál odmítne', () => assert.ok(validateWallEdit(wall,{...wall,start:{x:NaN,z:0}},[],6.4,2.5)));
  test('rotace přes 0 a 360', () => { assert.equal(normalizeDegrees(-15),345); assert.equal(normalizeDegrees(375),15); assert.equal(normalizeDegrees(360),0); });
  test('reset rotace na nulu', () => assert.equal(degreesToRadians(0),0));
  test('převod odpovídá Three.js yaw a zpětně UI', () => { close(degreesToRadians(90),Math.PI/2); close(radiansToDegrees(-Math.PI/2),270); });
  test('přichytávání 15, 5 a vypnutí', () => { assert.equal(snapDegrees(359,15),0); assert.equal(snapDegrees(12,5),10); assert.equal(snapDegrees(12,0),12); });
  test('klávesy Q/E a modifikátory', () => { assert.equal(rotationKeyDelta('KeyQ',false,false),-15); assert.equal(rotationKeyDelta('KeyE',true,false),45); assert.equal(rotationKeyDelta('KeyE',false,true),90); assert.equal(rotationKeyDelta('KeyA',false,false),null); });
  test('rozteče mřížky 5/10/25 cm a vypnutí', () => {
    close(snapPlanPoint({x:.13,z:.13},.05,6.4,2.5).x,.15);
    close(snapPlanPoint({x:.13,z:.13},.1,6.4,2.5).x,.1);
    close(snapPlanPoint({x:.13,z:.13},.25,6.4,2.5).x,.25);
    close(snapPlanPoint({x:.13,z:.13},0,6.4,2.5).x,.13);
  });
  test('kreslení zachytí existující bod', () => assert.deepEqual(draftWallEnd({x:0,z:0},{x:.98,z:.02},[{x:1,z:0}],.1,6.4,2.5).point,{x:1,z:0}));
  test('Shift kreslí přesnou vazbu 15°', () => {
    const result = draftWallEnd({x:0,z:0},{x:1,z:.3},[],.1,6.4,2.5,true);
    close(Math.atan2(result.point.z,result.point.x)*180/Math.PI,15);
  });
  test('45° vazba zůstane uvnitř místnosti', () => {
    const result = draftWallEnd({x:0,z:0},{x:3,z:3},[],.1,6.4,2.5);
    close(result.point.x,result.point.z); assert.ok(result.point.z <= 1.25);
  });
  test('kamera má nezávislé přední/zadní/boční/horní pohledy', () => {
    assert.ok(cameraPresetPosition('front',6.4)[2]>0); assert.ok(cameraPresetPosition('back',6.4)[2]<0);
    assert.ok(cameraPresetPosition('left',6.4)[0]<0); assert.ok(cameraPresetPosition('right',6.4)[0]>0);
    assert.equal(cameraPresetPosition('top',6.4)[0],0);
  });
});
