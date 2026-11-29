import { sameRef, type ContractRef } from '../../contracts/index.ts';
import { validLabRef, type LabLaunch } from '../core/index.ts';
import { groupAcademyPracticeCatalog } from './catalog.ts';
import { inspectPracticeOutcome } from '../core/practice-receipt.ts';
import { createCloudLabAccessRegistry, createCloudLabPrototypeRegistry } from './cloud-lab/index.ts';
import { createCodeLabPrototypeRegistry } from './code-lab/index.ts';
import { createCodeInventoryRegistry } from './code-lab/inventory.ts';
import { createLinuxLabPermissionsRegistry, createLinuxLabPrototypeRegistry } from './linux-lab/index.ts';
import { createLinuxLabTraversalRegistry } from './linux-lab/traversal.ts';
import { createLinuxLabReportConsoleRegistry } from './linux-lab/filesystem.ts';
import { createNetworkBuilderPrototypeRegistry } from './network-builder/index.ts';
import { createNetworkCliPrototypeRegistry, createNetworkCliTrunkRegistry } from './network-cli/index.ts';
import { createPacketLabPrototypeRegistry } from './packet-lab/index.ts';

export {
  CLOUD_LAB_ACCESS_FLOWS, CLOUD_LAB_ACCESS_REF, CLOUD_LAB_PROTOTYPE_REF, createCloudLabAccessRegistry, createCloudLabPrototypeRegistry,
} from './cloud-lab/index.ts';
export { CODE_LAB_INVENTORY_REF, createCodeInventoryRegistry, getCodeInventoryFixture } from './code-lab/inventory.ts';
export {
  CODE_LAB_PROTOTYPE_REF, createCodeLabPrototypeRegistry, getCodeLabPrototypeFixture,
} from './code-lab/index.ts';
export {
  LINUX_LAB_PERMISSIONS_REF, LINUX_LAB_PROTOTYPE_REF,
  createLinuxLabPermissionsRegistry, createLinuxLabPrototypeRegistry,
} from './linux-lab/index.ts';
export { LINUX_LAB_TRAVERSAL_ENTRIES, LINUX_LAB_TRAVERSAL_REF, createLinuxLabTraversalRegistry } from './linux-lab/traversal.ts';
export {
  createLinuxLabReportConsoleRegistry, LINUX_LAB_COMMAND_LIMIT, LINUX_LAB_REPORT_CONSOLE_REF, runLinuxLabCommand,
} from './linux-lab/filesystem.ts';
export type { LinuxLabConsoleResult } from './linux-lab/filesystem.ts';
export {
  NETWORK_BUILDER_PROTOTYPE_REF, createNetworkBuilderPrototypeRegistry,
} from './network-builder/index.ts';
export {
  NETWORK_CLI_PROTOTYPE_REF, NETWORK_CLI_TRUNK_REF,
  createNetworkCliPrototypeRegistry, createNetworkCliTrunkRegistry,
} from './network-cli/index.ts';
export {
  PACKET_LAB_PROTOTYPE_REF, createPacketLabPrototypeRegistry, readPacketLabFilteredTrace, readPacketLabObservation,
} from './packet-lab/index.ts';

export interface PrototypeLabLaunch extends LabLaunch {
  readonly expectedTopology: ContractRef;
}

/** Explicit opt-in fixture entry point. No catalog, app, mastery, or durable storage registration. */
export function createAcademyPrototypeLabRegistry() {
  const staticLanes = [
    createNetworkCliPrototypeRegistry(), createNetworkCliTrunkRegistry(),
    createLinuxLabPrototypeRegistry(), createLinuxLabPermissionsRegistry(), createLinuxLabTraversalRegistry(), createLinuxLabReportConsoleRegistry(),
    createPacketLabPrototypeRegistry(), createCodeLabPrototypeRegistry(), createCodeInventoryRegistry(),
    createCloudLabPrototypeRegistry(), createCloudLabAccessRegistry(),
  ];
  const builder = createNetworkBuilderPrototypeRegistry();
  // A registry instance owns a disposable Builder graph. Every list reads the current revision;
  // identities of static fixtures are pinned at construction and their mutable state is per session.
  const routes = new Map<string,
    { readonly mode: 'static'; readonly lane: typeof staticLanes[number]; readonly topology: ContractRef }
    | { readonly mode: 'builder' }
  >();
  const key = ({ id, revision }: ContractRef) => id + '@' + revision;
  function bind(scenario: ContractRef, route: NonNullable<ReturnType<typeof routes.get>>) {
    const id = key(scenario);
    if (routes.has(id)) throw new Error('Duplicate prototype scenario version');
    routes.set(id, route);
  }
  for (const lane of staticLanes) {
    for (const { scenario } of lane.list()) bind(scenario, {
      mode: 'static', lane, topology: { id: scenario.topology.id, revision: scenario.topology.revision },
    });
  }
  for (const { scenario } of builder.list()) bind(scenario, { mode: 'builder' });
  type Open = { readonly mode: 'builder'; readonly session: ReturnType<typeof builder.open> } |
    { readonly mode: 'static'; readonly session: ReturnType<typeof staticLanes[number]['open']> };
  const issued = new WeakMap<Open, () => ReturnType<typeof inspectPracticeOutcome>>();
  const list = () => [...staticLanes.flatMap(lane => lane.list()), ...builder.list()];
  return Object.freeze({
    list,
    catalog: () => groupAcademyPracticeCatalog(list().map(({ scenario }) => scenario)),
    builderView: builder.view,
    open(launch: PrototypeLabLaunch) {
      if (!launch?.scenario || !validLabRef(launch.scenario)) throw new Error('Invalid prototype scenario identity');
      const target = routes.get(key(launch.scenario));
      if (!target) throw new Error('Unknown prototype scenario version');
      const liveTopology = target.mode === 'builder' ? builder.view.currentRef() : target.topology;
      if (!launch.expectedTopology || !validLabRef(launch.expectedTopology) ||
          !sameRef(launch.expectedTopology, liveTopology)) throw new Error('Prototype topology revision conflict');
      const lane = target.mode === 'builder' ? builder : target.lane;
      const descriptor = lane.list().find(item => sameRef(item.scenario, launch.scenario));
      if (!descriptor) throw new Error('Missing prototype scenario identity');
      const opened: Open = target.mode === 'builder'
        ? Object.freeze({ mode: 'builder', session: builder.open(launch) })
        : Object.freeze({ mode: 'static', session: target.lane.open(launch) });
      if (launch.snapshot === undefined) {
        // Capture bound methods now: replacing a public method on a returned session
        // cannot inject a caller-built outcome or snapshot into the receipt channel.
        const snapshot = opened.session.snapshot.bind(opened.session);
        const check = opened.session.check.bind(opened.session);
        const { scenario, adapter } = descriptor;
        issued.set(opened, () => inspectPracticeOutcome(scenario, adapter, snapshot(), check()));
      }
      return opened;
    },
    inspectPractice(opened: Open) {
      return issued.get(opened)?.();
    },
  });
}
