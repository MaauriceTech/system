// Static image imports resolve to their bundled URL (handled by Vite).
declare module '*.jpg' {
  const src: string;
  export default src;
}
