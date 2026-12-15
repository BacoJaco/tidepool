// Vite's `?raw` imports (file contents as a string), for code here that the apps bundle.
declare module '*?raw' {
  const text: string;
  export default text;
}
