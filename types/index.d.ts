/** What scripts/status.js answers. */
export type Status = {
  name: string
  step: { project: string; title: string; phase: string; saved: boolean } | null
  check: { at: number; failed: string[]; passed: number; old: boolean } | null
  changed: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'lore-dump': { status: Status | null; project: string | null; isOpening: boolean; isSaving: boolean }
  }
}
