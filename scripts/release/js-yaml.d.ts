// O js-yaml já vem com o electron-builder, mas sem tipos.
declare module 'js-yaml' {
  const yaml: { load(text: string): unknown }
  export default yaml
}
