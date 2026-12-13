/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
declare module '*.css';
declare module '*.obj?raw' {
  const content: string;
  export default content;
}
declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.png?inline' {
  const dataUrl: string;
  export default dataUrl;
}
