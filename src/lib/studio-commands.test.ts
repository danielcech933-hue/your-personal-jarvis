import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseStudioCommand, applyStudioCommand } from './studio-commands';
import { createStudioObject, type StudioLayout } from './studio-layout';
const base = (): StudioLayout => ({ env: 'apartment', objects: ['desk','sofa','decor','lamp'].map((kind, i) => createStudioObject(kind as 'desk'|'sofa'|'decor'|'lamp', i)) });
function run(text: string) { const command = parseStudioCommand(text); if (!command) throw new Error('Command not recognized'); const result = applyStudioCommand(base(), command, null); if (!result) throw new Error('Object not found'); return result.layout; }
describe('České příkazy studia', () => {
  test('přidá další sedačku', () => { assert.equal(run('Přidej do místnosti sedačku.').objects.filter(o => o.kind === 'sofa').length,2); });
  test('posune stůl doleva o půl metru', () => { assert.equal(run('Posuň stůl doleva.').objects.find(o => o.kind === 'desk')?.x,-2.4); });
  test('otočí sedačku o 90 stupňů', () => { assert.equal(run('Otoč sedačku o 90 stupňů.').objects.find(o => o.kind === 'sofa')?.rot,Math.PI / 2); });
  test('změní lampu na bílou', () => { assert.equal(run('Změň barvu lampy na bílou.').objects.find(o => o.kind === 'lamp')?.color,'#ffffff'); });
  test('přesune dekoraci ke stěně', () => { assert.equal(run('Přesuň dekoraci ke stěně.').objects.find(o => o.kind === 'decor')?.z,-1.3); });
  test('neznámý příkaz nic nezmění', () => { assert.equal(parseStudioCommand('Objednej pizzu'),null); });
});