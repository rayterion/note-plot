import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { registerHandlers, type IpcHandlers } from '../shared/ipc'

const handlers: IpcHandlers = {
  getAppInfo: async () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  })
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Note Plot',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(() => {
  registerHandlers((channel, listener) => ipcMain.handle(channel, listener), handlers)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
