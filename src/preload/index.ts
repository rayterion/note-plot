import { contextBridge, ipcRenderer } from 'electron'
import { createApi } from '../shared/ipc'

contextBridge.exposeInMainWorld(
  'notePlot',
  createApi((channel, ...args) => ipcRenderer.invoke(channel, ...args))
)
