// The Node spare with short times.
import { listen } from '../../src/shell/node.js';
import { loseReports, SHORT } from './short.js';

loseReports();
listen(SHORT);
