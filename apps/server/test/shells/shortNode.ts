// The Node spare with short times.
import { listen } from '../../src/shell/node.js';
import { loseReports, shortWith } from './short.js';

loseReports();
listen(shortWith(process.env.REPORT));
