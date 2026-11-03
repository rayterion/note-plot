import { contextBridge, ipcRenderer } from 'electron'
import { createApi, createEvents, type NotePlotApi } from '../shared/ipc'

const api: NotePlotApi = {
  ...createApi((channel, ...args) => ipcRenderer.invoke(channel, ...args)),
  ...createEvents((channel, listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  })
}

contextBridge.exposeInMainWorld('notePlot', api)
