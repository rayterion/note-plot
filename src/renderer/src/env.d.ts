/// <reference types="vite/client" />

import type { NotePlotApi } from '../../shared/ipc'

declare global {
  interface Window {
    notePlot: NotePlotApi
  }
}
