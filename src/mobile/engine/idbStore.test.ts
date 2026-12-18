import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach } from 'vitest'
import { IdbMobileStore } from './idbStore'
import { describeMobileStoreContract } from './storeContract'

let n = 0
beforeEach(() => {
  // Um IndexedDB novo por teste: nada vaza de um para o outro.
  globalThis.indexedDB = new IDBFactory()
  n++
})

describeMobileStoreContract('IdbMobileStore', {
  create: async () => new IdbMobileStore(`teste-${n}`),
  // Fechar e reabrir o app: uma instância nova sobre o mesmo banco.
  reopen: async () => new IdbMobileStore(`teste-${n}`)
})
