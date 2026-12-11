// Specs read template/source files as text through Angular's webpack `?ngResource` rule
// (asset/source), for source-contract checks.
declare module '*?ngResource' {
  const source: string;
  export default source;
}
