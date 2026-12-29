import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AppImageUpdater, NsisUpdater, type AppUpdater } from 'electron-updater'
import { AI_STEP_MS } from '../core/aiBridge'
import { createBoard } from '../core/board'
import { createSearch } from '../core/search'
import { createSemanticIndex } from '../core/semantic'
import { createStudy } from '../core/studyService'
import { WINDOW_BACKGROUND, themeOf } from '../core/theme'
import { createUlid } from '../core/ulid'
import { createUpdates, updateMode, type UpdateMode } from '../core/update'
import { eventChannel, registerHandlers } from '../shared/ipc'
import { createMathChecker } from '../shared/math'
import { ChokidarFolderWatcher } from './adapters/ChokidarFolderWatcher'
import { ElectronUpdater, updateConfigYml } from './adapters/ElectronUpdater'
import { FsAiChannel } from './adapters/FsAiChannel'
import { fsMetadata } from './adapters/FsEntityRepository'
import { FsNoteRepository } from './adapters/FsNoteRepository'
import { HttpSyncRemote } from '../shared/httpSyncRemote'
import { JsonLocalConfigStore, ensureInstallId } from './adapters/JsonLocalConfigStore'
import { FsrsScheduler } from '../shared/FsrsScheduler'
import { fsStudy } from './adapters/FsStudyRepository'
import { JsonEmbeddingStore, embeddingFileFor } from './adapters/JsonEmbeddingStore'
import { MiniSearchIndex } from './adapters/MiniSearchIndex'
import { MULTILINGUAL_E5_SMALL } from './adapters/models'
import { TransformersEmbedder } from './adapters/TransformersEmbedder'
import embedWorkerPath from './adapters/embedWorker?modulePath'
import { folderExists } from './adapters/folderExists'
import { createSession } from './session'

let mainWindow: BrowserWindow | null = null

const windowBackground = () =>
  nativeTheme.shouldUseDarkColors ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light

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

// Atualização automática: só no instalador NSIS (Windows) e no AppImage (Linux), ou contra um servidor
// de teste fora do app instalado. Lê as releases públicas de rayterion/note-plot
// (app-update.yml gerado pelo electron-builder).
const updateSetup = updateMode({
  isPackaged: app.isPackaged,
  platform: process.platform,
  env: process.env
})
/** Uma busca ao abrir (sem atrasar a janela) e depois a cada 6 h, longe do limite da API do GitHub. */
const FIRST_UPDATE_CHECK_MS = updateSetup.kind === 'test' ? 0 : 10_000
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000

function electronUpdaterFor(mode: Exclude<UpdateMode, { kind: 'off' }>): AppUpdater {
  // Classe escolhida pelo alvo, e não pelo autoUpdater: no .deb ele escolheria o DebUpdater (pkexec).
  if (mode.kind === 'release') {
    return mode.target === 'appimage' ? new AppImageUpdater() : new NsisUpdater()
  }
  // Teste fora do app instalado: o NsisUpdater procura e baixa em qualquer sistema (o AppImageUpdater
  // exige rodar de dentro de um AppImage).
  const configPath = join(app.getPath('userData'), 'test-app-update.yml')
  writeFileSync(configPath, updateConfigYml(mode.url))
  const updater = new NsisUpdater()
  updater.updateConfigPath = configPath
  updater.forceDevUpdateConfig = true
  return updater
}

const updates =
  updateSetup.kind === 'off'
    ? undefined
    : createUpdates({
        updater: new ElectronUpdater(electronUpdaterFor(updateSetup)),
        onStatus: (status) => mainWindow?.webContents.send(eventChannel('updateStatus'), status)
      })
let updateTimers: NodeJS.Timeout[] = []

function scheduleUpdateChecks(): void {
  if (!updates || updateTimers.length > 0) return
  const check = () => void updates.check()
  updateTimers = [
    setTimeout(check, FIRST_UPDATE_CHECK_MS),
    setInterval(check, UPDATE_CHECK_EVERY_MS)
  ]
}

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
    }),
  updates,
  createAiChannel: (folder) => new FsAiChannel(folder),
  notifyAi: (status) => mainWindow?.webContents.send(eventChannel('aiStatus'), status),
  notifyAiFocus: (target) => mainWindow?.webContents.send(eventChannel('aiFocus'), target),
  aiStepMs: AI_STEP_MS,
  openExternal: (url) => shell.openExternal(url),
  checkMath: createMathChecker(),
  applyTheme: (theme) => (nativeTheme.themeSource = theme),
  createPhoneRemote: (config) =>
    new HttpSyncRemote({ baseUrl: config.serverUrl, token: config.token })
})

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Note Plot',
    show: false,
    backgroundColor: windowBackground(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
    scheduleUpdateChecks()
  })
  mainWindow.on('closed', () => (mainWindow = null))
  // A janela é só o app: um link de nota abre no navegador (canal openExternal), nunca aqui dentro.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

void app.whenReady().then(async () => {
  installId = await ensureInstallId(configStore)
  // Antes de criar a janela: a primeira pintura já sai no tema certo, sem piscar.
  nativeTheme.themeSource = themeOf((await configStore.load()).theme)
  nativeTheme.on('updated', () => mainWindow?.setBackgroundColor(windowBackground()))
  registerHandlers((channel, listener) => ipcMain.handle(channel, listener), session)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  updateTimers.forEach(clearTimeout)
  updates?.dispose()
  session.dispose()
  void embedder.dispose()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
