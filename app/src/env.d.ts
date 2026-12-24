import 'react'
declare module 'react' {
  interface CSSProperties { [k: `--${string}`]: string | number | undefined }
}
declare global {
  const __FILE_BUILD__: boolean
  const __APP_VERSION__: string
}
