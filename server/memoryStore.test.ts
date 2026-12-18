import { MemorySyncStore } from './memoryStore'
import { describeStoreContract } from './storeContract'

describeStoreContract('MemorySyncStore', () => new MemorySyncStore())
