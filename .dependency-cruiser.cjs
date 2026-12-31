// The dependency rule of docs/architecture.md section 4. Every rule here has a proof that it fails in
// test/arch.test.ts.

const web = '^apps/web/src/';
const look = `${web}(scene/look|talk|sound)/`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'rules-pure',
      comment: 'packages/rules imports nothing outside itself. Its tests may use the test runner.',
      severity: 'error',
      from: { path: '^packages/rules/', pathNot: '^packages/rules/test/' },
      to: { pathNot: '^packages/rules/' },
    },
    {
      name: 'no-app-to-app',
      comment: 'The apps never import each other.',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/|^@game/(web|server)(/|$)', pathNot: '^apps/$1/|^@game/$1(/|$)' },
    },
    {
      name: 'no-app-to-app',
      comment: 'A package never imports an app.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/|^@game/(web|server)(/|$)' },
    },
    {
      name: 'package-through-index',
      comment: '`exports` stops the package name; this stops a relative path into another package.',
      severity: 'error',
      from: { path: '^(?:apps|packages)/([^/]+)/' },
      to: { path: '^packages/[^/]+/', pathNot: '^packages/$1/|^packages/[^/]+/src/index\\.ts$' },
    },
    {
      name: 'protocol-takes-types-only',
      comment: 'protocol takes only types from rules.',
      severity: 'error',
      from: { path: '^packages/protocol/src/' },
      to: { path: '^packages/rules/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'room-knows-no-shell',
      comment: 'room/ imports nothing of Cloudflare, Node, ws or shell/: only itself, rules and protocol.',
      severity: 'error',
      from: { path: '^apps/server/src/room/' },
      to: { pathNot: '^apps/server/src/room/|^packages/(rules|protocol)/src/index\\.ts$' },
    },
    {
      name: 'three-only-in-scene',
      severity: 'error',
      from: { pathNot: `${web}scene/` },
      to: { path: '(^|node_modules/)(@types/)?three(/|$)' },
    },
    {
      name: 'scene-standalone',
      comment: "The look's scene, talk and sound import nothing from the rest of the web app, nor Svelte.",
      severity: 'error',
      from: { path: look },
      to: { path: `${web}|(^|node_modules/)svelte(/|$)`, pathNot: look },
    },
    {
      name: 'scene-standalone',
      comment: 'Outside look/ the scene takes only types of @game/rules.',
      severity: 'error',
      from: { path: `${web}scene/(?!look/)` },
      to: { path: '^packages/rules/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'scene-standalone',
      comment: 'i18n is open to all but scene and sound.',
      severity: 'error',
      from: { path: `${web}(scene|sound)/` },
      to: { path: `${web}i18n/` },
    },
    {
      name: 'playback-knows-no-listener',
      severity: 'error',
      from: { path: `${web}game/` },
      to: { path: `${web}(listen|table)/` },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],

  options: {
    doNotFollow: { path: 'node_modules' },
    // What a build and a local room leave behind.
    exclude: { path: '^apps/[^/]+/(dist|[.]wrangler)/' },
    tsConfig: { fileName: 'tsconfig.base.json' },
    // Count `import type` too, otherwise a type-only import slips past the rules.
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
