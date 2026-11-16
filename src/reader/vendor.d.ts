declare module 'foliate-js/*.js'
declare module '@diffusionstudio/piper-wasm' {
  export default function phonemizer(options: {
    noInitialRun: boolean
    print: (line: string) => void
    locateFile: (name: string) => string
  }): Promise<{ callMain: (args: string[]) => void }>
}
