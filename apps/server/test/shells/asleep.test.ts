// A file of its own, so that its long wait goes by beside the other suites.
import { asleepTest } from './list.js';
import { startSpare, startWorker } from './servers.js';
import { ASLEEP } from './short.js';

asleepTest('the local engine of Durable Objects', (data) =>
  startWorker(data, 'test/shells/shortWorker.ts', '--var', `REPORT:${ASLEEP}`),
);
asleepTest('the Node spare', (data) =>
  startSpare(data, undefined, 'test/shells/shortNode.ts', { REPORT: String(ASLEEP) }),
);
