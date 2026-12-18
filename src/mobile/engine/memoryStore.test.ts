import { MemoryMobileStore } from './memoryStore'
import { describeMobileStoreContract } from './storeContract'

describeMobileStoreContract('MemoryMobileStore', {
  create: async () => new MemoryMobileStore(),
  reopen: async (store) => store
})
