import { describeStoreContract } from './storeContract'
import { D1SyncStore } from './d1Store'
import { newSqliteD1 } from './testing/sqliteD1'

describeStoreContract('D1SyncStore', () => new D1SyncStore(newSqliteD1()))
