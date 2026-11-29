import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { ACADEMY_SEMANTIC_GRAPH } from '../src/topology.ts';
import { DIRECTION_LAYOUT, ROLE_LAYOUT } from '../src/topology-layout.ts';

// SHA-256 of data captured independently from develop 1948ef211a62129227436a188a0e40fa1b5b6c60
// (tree cc2f5219dedf33466c654b3e198cd94655fb2de4). Arrays retain their original order;
// object keys are sorted so moving a property between modules does not alter the oracle.
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  }
  return value;
}
const fingerprint = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');

const {
  directions: nodes, careerRoles: roles, prerequisiteEdges: edges, tiers, careerCategories: categories,
} = ACADEMY_SEMANTIC_GRAPH;

test('semantic graph preserves exact accepted directions, prerequisite order, labels and career paths without layout', () => {
  assert.equal(nodes.length, 18);
  assert.equal(edges.length, 30);
  assert.equal(roles.length, 9);
  const ids = new Set(nodes.map(({id}) => id));
  assert.equal(ids.size, nodes.length);
  assert.equal(new Set(roles.map(({id}) => id)).size, roles.length);
  for (const {prerequisites} of nodes) assert(prerequisites.every(id => ids.has(id)));
  for (const {criticalNodeIds, supportingNodeIds} of roles) {
    assert([...criticalNodeIds, ...supportingNodeIds].every(id => ids.has(id)));
  }
  for (const {from, to} of edges) assert(ids.has(from) && ids.has(to));
  assert(nodes.every(node => !('corePos' in node) && !('panoramaPos' in node)));
  assert(roles.every(role => !('panoramaY' in role) && !('accentHexLight' in role) && !('accentHexDark' in role)));
  assert.equal(fingerprint({nodes, roles, edges, tiers, categories}),
    '071c32c0f5fb4823831e1d8bcb19bb1dc9e71d5e4ead892bd92ae7f49a777214');
});

test('Studio layout preserves every original position and role accent; rejoining restores the baseline snapshot', () => {
  assert.deepEqual(Object.keys(DIRECTION_LAYOUT).sort(), nodes.map(({id}) => id).sort());
  assert.deepEqual(Object.keys(ROLE_LAYOUT).sort(), roles.map(({id}) => id).sort());
  assert.equal(fingerprint({nodes: DIRECTION_LAYOUT, roles: ROLE_LAYOUT}),
    '2558c8b066a1c256c0a7be2f2095224ab0ad0a768dd24c570722dd01e074ebe2');
  assert.equal(fingerprint({
    nodes: nodes.map(node => ({...node, ...DIRECTION_LAYOUT[node.id]})),
    roles: roles.map(role => ({...role, ...ROLE_LAYOUT[role.id]})),
    edges, tiers, categories,
  }), 'ea0575937b7c26e78c69df7635113b3d37a93c0ec81f0296a04b6eca10702858');
});
