// Atölye silinmeden önce saklanan alet listesi. Çalıştırma: node --test tests/hesap.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toolList } from '../src/lib/tool-list.ts';
import type { ToolStatus, ToolUnit } from '../src/lib/types.ts';

let n = 0;
const unit = (name: string, size: string | null, holder: string | null, status: ToolStatus): ToolUnit => ({
  toolId: `t${++n}`, typeId: `${name}|${size}`, name, size, category: 'Pense', unitNo: n, status, photoPath: null,
  loanId: holder && `l${n}`, holderId: holder, holderName: holder,
  takenAt: holder ? new Date() : null, dueAt: holder ? new Date() : null,
});

test('saklanan liste her aletin kaç tane olduğunu ve nerede olduğunu yazar', () => {
  const list = toolList([
    unit('Pense', null, null, 'available'), unit('Pense', null, null, 'available'),
    unit('Pense', null, 'Ahmet Usta', 'out'),
    unit('Kombine anahtar', '13 mm', null, 'lost'),
  ]);
  assert.deepEqual(list.split('\n').sort(), [
    '- Kombine anahtar 13 mm: kayıp',
    '- Pense: 2 atölyede, Ahmet Usta',
  ]);
  assert.equal(toolList([]), '');
});
