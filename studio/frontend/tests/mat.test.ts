import { describe, it, expect } from 'vitest'
import { nextMatAction } from '../src/renderer/mat'

describe('nextMatAction (mirrors the machine up/down button)', () => {
  it('pulls the mat in when it is out', () => {
    expect(nextMatAction('out')).toBe('load')
  })
  it('ejects when a mat is loaded', () => {
    expect(nextMatAction('loaded')).toBe('eject')
  })
  it('ejects when the state is unknown (only moves back to the free position)', () => {
    expect(nextMatAction('unknown')).toBe('eject')
  })
})
