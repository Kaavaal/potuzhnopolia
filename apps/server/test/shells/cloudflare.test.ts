import { alarmSuite, shellSuite } from './list.js';
import { startWorker } from './servers.js';

shellSuite('the local engine of Durable Objects', (data) => startWorker(data));
alarmSuite('the local engine of Durable Objects', (data) => startWorker(data, 'test/shells/shortWorker.ts'));
