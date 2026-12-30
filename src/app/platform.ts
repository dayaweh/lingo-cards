export const isMac = /Mac/.test(navigator.userAgent)
/** Nome da tecla que acompanha os atalhos. */
export const ctrl = isMac ? '⌘' : 'Ctrl'
/** A tecla de atalho do sistema está apertada. */
export const hasCtrl = (e: { ctrlKey: boolean; metaKey: boolean }) => e.ctrlKey || (isMac && e.metaKey)
