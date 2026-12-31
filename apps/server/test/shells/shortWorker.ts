// The published Worker with short times.
import published, { RoomObject as Published } from '../../src/shell/cloudflare.js';
import { loseReports, shortWith } from './short.js';

loseReports();

export { CounterObject } from '../../src/shell/cloudflare.js';

export class RoomObject extends Published {
  constructor(...[ctx, env]: ConstructorParameters<typeof Published>) {
    super(ctx, env, shortWith((env as { REPORT?: string }).REPORT));
  }
}

export default published;
