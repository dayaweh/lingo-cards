import { invoke } from '@tauri-apps/api/core'
import { isMac } from '../app/platform'

/** Pastas que o sistema mostra traduzidas, mas têm nome em inglês no disco. */
const folderNames: Record<string, string> = {
  Documents: 'Documentos',
  Desktop: isMac ? 'Mesa' : 'Área de Trabalho',
}

/** "Documentos, lingo-cards-2026-12-30.db" */
export function describePath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  const name = parts.pop() ?? path
  const folder = parts.pop()
  return folder ? `${folderNames[folder] ?? folder}, ${name}` : name
}

/** Abre a pasta do arquivo já com ele selecionado. */
export const showInFolder = (path: string) => invoke<void>('plugin:opener|reveal_item_in_dir', { paths: [path] })
