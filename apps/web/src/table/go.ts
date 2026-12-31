// To another address of the page without loading it anew: main.ts shows the screen of the address, as it does for «Back».
export function go(path: string) {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}
