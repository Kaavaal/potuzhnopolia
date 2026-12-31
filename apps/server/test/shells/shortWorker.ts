// The published Worker with short times.
import published, { RoomObject as Published } from '../../src/shell/cloudflare.js';
import { SHORT } from './short.js';

export { CounterObject } from '../../src/shell/cloudflare.js';

export class RoomObject extends Published {
  constructor(...[ctx, env]: ConstructorParameters<typeof Published>) {
    super(ctx, env, SHORT);
  }
}

export default published;
