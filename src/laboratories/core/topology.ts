import type { ContractRef } from '../../contracts/types.ts';
import type { LabEndpoint, LabTopology } from './types.ts';

export function validLabId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 80 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
}

export function validLabRef(ref: ContractRef): boolean {
  return validLabId(ref.id) && Number.isSafeInteger(ref.revision) && ref.revision > 0;
}

function addUnique(index: Set<string>, id: string, kind: string) {
  if (!validLabId(id) || index.has(id)) throw new Error(`Invalid or duplicate lab ${kind} ID`);
  index.add(id);
}

export function endpointKey(endpoint: LabEndpoint): string {
  return `${endpoint.nodeId}/${endpoint.portId}`;
}

export function validateLabTopology(topology: LabTopology): void {
  if (!validLabRef(topology) || topology.nodes.length > 256 || topology.links.length > 512) {
    throw new Error('Invalid lab topology identity or size');
  }
  const nodes = new Set<string>(), ports = new Set<string>(), links = new Set<string>(), pairs = new Set<string>();
  for (const node of topology.nodes) {
    addUnique(nodes, node.id, 'node');
    if (!['device', 'host', 'service', 'segment', 'workspace'].includes(node.kind) ||
      !node.label.trim() || node.label.length > 100 || node.ports.length > 64) throw new Error('Invalid lab node');
    const localPorts = new Set<string>();
    for (const port of node.ports) {
      addUnique(localPorts, port.id, 'port');
      if (!port.label.trim() || port.label.length > 100) throw new Error('Invalid lab port');
      ports.add(endpointKey({ nodeId: node.id, portId: port.id }));
    }
  }
  for (const link of topology.links) {
    addUnique(links, link.id, 'link');
    if (link.endpoints.length !== 2) throw new Error('Lab link requires two endpoints');
    const keys = link.endpoints.map(endpointKey).sort();
    if (keys[0] === keys[1] || !keys.every(key => ports.has(key))) throw new Error('Invalid lab link endpoints');
    const pair = keys.join(':');
    if (pairs.has(pair)) throw new Error('Duplicate lab link endpoints');
    pairs.add(pair);
  }
}
