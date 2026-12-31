// Node runs the sources as they are (it strips the types), but the imports end in .js and the files in .ts.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL?.endsWith('.ts')) {
      try {
        return next(`${specifier.slice(0, -3)}.ts`, context);
      } catch {
        // A real .js file.
      }
    }
    return next(specifier, context);
  },
});
