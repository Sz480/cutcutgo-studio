import type { MatState } from './types'

export type MatAction = 'load' | 'eject'

/**
 * The action to highlight, like the up/down button on the machine: with a mat
 * in the machine (or when its state is not known) eject, otherwise load. Both
 * actions are always available, so a wrong state can never leave the mat stuck.
 */
export function nextMatAction(state: MatState): MatAction {
  return state === 'out' ? 'load' : 'eject'
}

export const MAT_STATE_LABEL: Record<MatState, string> = {
  out: 'frei / ausgefahren',
  loaded: 'eingezogen',
  unknown: 'unbekannt',
}
