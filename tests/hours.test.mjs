import test from 'node:test';
import assert from 'node:assert/strict';
import { getOpeningStatus } from '../src/hours.js';

const at = value => new Date(value);

test('viernes abre a las seis en horario de Santo Domingo', () => {
  assert.deepEqual(getOpeningStatus(at('2026-12-18T21:59:00Z')), {
    isOpen: false, label: 'Cerrado', nextOpening: 'Abre el viernes a las 6:00 PM'
  });
  assert.deepEqual(getOpeningStatus(at('2026-12-18T22:00:00Z')), {
    isOpen: true, label: 'Abierto ahora', nextOpening: ''
  });
});

test('sábado cierra a las once y domingo espera al viernes', () => {
  assert.equal(getOpeningStatus(at('2026-12-20T02:59:00Z')).isOpen, true);
  assert.deepEqual(getOpeningStatus(at('2026-12-20T03:00:00Z')), {
    isOpen: false, label: 'Cerrado', nextOpening: 'Abre el viernes a las 6:00 PM'
  });
  assert.equal(getOpeningStatus(at('2026-12-20T16:00:00Z')).nextOpening, 'Abre el viernes a las 6:00 PM');
});

test('medianoche queda cerrado y anuncia la próxima apertura', () => {
  assert.equal(getOpeningStatus(at('2026-12-18T04:00:00Z')).nextOpening, 'Abre el viernes a las 6:00 PM');
});
