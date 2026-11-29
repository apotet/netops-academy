import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_CATALOG } from '../src/contracts/catalog.ts';
import { ACADEMY_NODES, ACADEMY_EDGES } from '../src/topology.ts';
import { LABORATORY_MAP_PLAN, LABORATORY_MAP_PLAN_VERSION, plannedLaboratoriesForDirection } from '../src/laboratories/plan.ts';

test('future lab resources are supplemental to the published 18-direction graph', () => {
  const directions = new Set(ACADEMY_NODES.map((node) => node.id));
  assert.equal(ACADEMY_NODES.length, 18);
  assert.equal(ACADEMY_EDGES.length, 30);
  assert.equal(LABORATORY_MAP_PLAN_VERSION, 1);
  assert.deepEqual(LABORATORY_MAP_PLAN.map((plan) => plan.id), ['network-cli', 'linux-lab']);
  for (const { id, status, firstRuntime, links } of LABORATORY_MAP_PLAN) {
    assert.equal(status, 'planned');
    assert.equal(firstRuntime, 'browser-simulator');
    assert.equal(new Set(links.map((link) => link.directionId)).size, links.length);
    assert(links.some((link) => link.relation === 'primary'));
    for (const link of links) {
      assert(directions.has(link.directionId), `${id}: unknown direction ${link.directionId}`);
      assert(['primary', 'companion'].includes(link.relation));
      assert(link.purpose.trim().length > 0);
    }
  }
  assert.equal(EMPTY_CATALOG.practices.length, 0);
});

test('planned routes support the intended network and Linux directions without adding a graph level', () => {
  const locate = (directionId) => plannedLaboratoriesForDirection(directionId).map(({id, link}) => [id, link.relation]);
  assert.deepEqual(locate('switching'), [['network-cli', 'primary']]);
  assert.deepEqual(locate('linux-net'), [['linux-lab', 'primary']]);
  assert.deepEqual(locate('routing'), [['network-cli', 'primary'], ['linux-lab', 'companion']]);
  assert.deepEqual(locate('monitoring-diagnostics'), [['network-cli', 'companion'], ['linux-lab', 'companion']]);
  assert.deepEqual(locate('not-a-direction'), []);
});
