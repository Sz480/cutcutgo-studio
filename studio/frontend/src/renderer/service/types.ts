// Data of the service screen (see studio/backend/routers/service.py).
import type { ServoAxisParams, ServoSettings } from '../types'

export interface ServoInfo {
  settings: ServoSettings | null
  defaults?: { x: ServoAxisParams; y: ServoAxisParams }
}

export interface TestRun {
  result: number
  result_text: string
  n: number
  dt_ms: number
  duration_ms: number
  x_counts: number[]
  y_counts: number[]
  x_drive: number[]
  y_drive: number[]
  command_counts: number
}

export interface TestMoveResult {
  axis: 'x' | 'y'
  distance_mm: number
  speed: number
  accel: number
  counts_per_mm: number
  runs: TestRun[]
}

export interface JobLog {
  time: string
  cancelled: boolean
  log: { n: number; window_ms: number; x_mean: number[]; y_mean: number[]; x_max: number[]; y_max: number[] } | null
  encoder_errors: { x: number; y: number } | null
  counts_per_mm: { x: number; y: number }
}

export interface Counters {
  x_encoder: number
  x_target: number
  y_encoder: number
  y_target: number
  x_errors: number
  y_errors: number
}
