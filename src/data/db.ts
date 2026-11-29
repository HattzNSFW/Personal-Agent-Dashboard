import Dexie, { type Table } from 'dexie'
import type { AssetMeta, Block, Page } from '../types/domain'

interface SettingRecord {
  key: string
  value: unknown
}

interface AssetRecord extends AssetMeta {
  blob: Blob
}

class PersonalOSDatabase extends Dexie {
  pages!: Table<Page, string>
  blocks!: Table<Block, string>
  assets!: Table<AssetRecord, string>
  settings!: Table<SettingRecord, string>

  constructor() {
    super('personal-os')
    this.version(1).stores({
      pages: 'id, parentId, order, updatedAt',
      blocks: 'id, pageId, order',
      assets: 'id, createdAt',
      settings: 'key',
    })
  }
}

export const db = new PersonalOSDatabase()
export type { AssetRecord }
