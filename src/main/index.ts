import { app, BrowserWindow, clipboard, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { createBoard } from '../core/board'
import { createSearch } from '../core/search'
import { createSemanticIndex } from '../core/semantic'
import { createStudy } from '../core/studyService'
import { createUlid } from '../core/ulid'
import { eventChannel, registerHandlers } from '../shared/ipc'
import { ChokidarFolderWatcher } from './adapters/ChokidarFolderWatcher'
import { fsMetadata } from './adapters/FsEntityRepository'
import { FsNoteRepository } from './adapters/FsNoteRepository'
import { JsonLocalConfigStore, ensureInstallId } from './adapters/JsonLocalConfigStore'
import { FsrsScheduler } from './adapters/FsrsScheduler'
import { fsStudy } from './adapters/FsStudyRepository'
import { JsonEmbeddingStore, embeddingFileFor } from './adapters/JsonEmbeddingStore'
import { MiniSearchIndex } from './adapters/MiniSearchIndex'
import { MULTILINGUAL_E5_SMALL } from './adapters/models'
import { TransformersEmbedder } from './adapters/TransformersEmbedder'
import embedWorkerPath from './adapters/embedWorker?modulePath'
import { folderExists } from './adapters/folderExists'
import { createSession } from './session'

let mainWindow: BrowserWindow | null = null

const newId = createUlid()

// NOTE_PLOT_CLOCK_OFFSET_DAYS adianta o relógio do app (só para testes: "ficar 15 dias sem abrir").
const clockOffsetMs = Number(process.env['NOTE_PLOT_CLOCK_OFFSET_DAYS'] ?? 0) * 86_400_000
const now = () => new Date(Date.now() + clockOffsetMs)

const configStore = new JsonLocalConfigStore(join(app.getPath('userData'), 'config.json'))
// Resolvido antes de registrar os canais IPC (ver whenReady).
let installId = 'desconhecida'

// Um só modelo carregado para todas as pastas. Baixado na primeira vez para a pasta local do app.
// NOTE_PLOT_MODELS_DIR permite apontar para modelos já baixados (instalação offline, testes).
const profile = MULTILINGUAL_E5_SMALL
const embedder = new TransformersEmbedder({
  workerPath: embedWorkerPath,
  modelsDir: process.env['NOTE_PLOT_MODELS_DIR'] ?? join(app.getPath('userData'), 'models'),
  profile,
  allowRemote: true
})

const session = createSession({
  // userData: %APPDATA%/note-plot no Windows, ~/.config/note-plot no Linux.
  config: configStore,
  folderExists,
  async pickFolder() {
    const options: Electron.OpenDialogOptions = {
      title: 'Escolha a pasta de notas',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  },
  openBoard: (folder) =>
    createBoard({
      notes: new FsNoteRepository(folder),
      meta: fsMetadata(folder, (file, reason) =>
        console.warn(`Metadado ignorado: ${file}`, reason)
      ),
      newId,
      now
    }),
  appInfo: () => ({ name: app.getName(), version: app.getVersion(), platform: process.platform }),
  watcher: new ChokidarFolderWatcher(),
  notify: (snapshot) => mainWindow?.webContents.send(eventChannel('boardChanged'), snapshot),
  onError: (error) => console.warn('Falha ao reler a pasta:', error),
  createSearch: () => createSearch(new MiniSearchIndex()),
  now,
  // NOTE_PLOT_SEMANTIC=off desliga a busca por significado (máquinas fracas, testes).
  createSemantic:
    process.env['NOTE_PLOT_SEMANTIC'] === 'off'
      ? undefined
      : (folder, onStatus) =>
          createSemanticIndex({
            embedder,
            store: new JsonEmbeddingStore(embeddingFileFor(app.getPath('userData'), folder)),
            onStatus,
            minScore: profile.minScore,
            margin: profile.margin,
            limit: profile.limit
          }),
  notifySemantic: (status) => mainWindow?.webContents.send(eventChannel('semanticStatus'), status),
  writeClipboard: (text) => clipboard.writeText(text),
  createStudy: (folder) =>
    createStudy({
      repo: fsStudy(folder, (file, reason) => console.warn(`Revisão ignorada: ${file}`, reason)),
      scheduler: (settings) => new FsrsScheduler(settings.retention),
      newId,
      now,
      installId
    })
})

function createWindow(): void {
  mainWindow = new BrowserWindow({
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

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => (mainWindow = null))

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(async () => {
  installId = await ensureInstallId(configStore)
  registerHandlers((channel, listener) => ipcMain.handle(channel, listener), session)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  session.dispose()
  void embedder.dispose()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
