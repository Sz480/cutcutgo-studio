import axios from 'axios'
import type {
  CutJob, DeviceStatus, JobResponse, MediaPreset, TraceParams, TraceResult, PositionResponse
} from '../types'
import type { ServoAxisParams } from '../types'
import type { Counters, JobLog, ServoInfo, TestMoveResult } from '../service/types'

const BASE = 'http://127.0.0.1:8765'

export const api = {
  async health(): Promise<{ status: string; version: string }> {
    const res = await axios.get(`${BASE}/api/health`)
    return res.data
  },

  async deviceStatus(): Promise<DeviceStatus> {
    const res = await axios.get(`${BASE}/api/device/status`)
    return res.data
  },

  async connectDevice(): Promise<DeviceStatus> {
    const res = await axios.post(`${BASE}/api/device/connect`)
    return res.data
  },

  async disconnectDevice(): Promise<void> {
    await axios.post(`${BASE}/api/device/disconnect`)
  },

  async listMedia(): Promise<MediaPreset[]> {
    const res = await axios.get(`${BASE}/api/media/`)
    return res.data
  },

  async previewJob(job: CutJob): Promise<JobResponse> {
    const res = await axios.post(`${BASE}/api/job/preview`, job)
    return res.data
  },

  async sendJob(job: CutJob, dryRun = false): Promise<JobResponse> {
    const res = await axios.post(`${BASE}/api/job/send?dry_run=${dryRun}`, job)
    return res.data
  },


  async cancelJob(): Promise<void> {
    await axios.post(`${BASE}/api/job/cancel`)
  },

  async traceImage(file: File, params: TraceParams): Promise<TraceResult> {
    const form = new FormData()
    form.append('file', file)
    form.append('params', JSON.stringify(params))
    const res = await axios.post(`${BASE}/api/import/trace`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return res.data
  },

  async jogDevice(dx_mm: number, dy_mm: number): Promise<PositionResponse> {
    const res = await axios.post(`${BASE}/api/device/jog`, { dx_mm, dy_mm })
    return res.data
  },

  async homeDevice(): Promise<PositionResponse> {
    const res = await axios.post(`${BASE}/api/device/home`)
    return res.data
  },

  async setTool(action: 'up' | 'pen' | 'blade'): Promise<PositionResponse> {
    const res = await axios.post(`${BASE}/api/device/tool`, { action })
    return res.data
  },

  async getPosition(): Promise<PositionResponse> {
    const res = await axios.get(`${BASE}/api/device/position`)
    return res.data
  },

  async matMove(action: 'load' | 'eject', loadMm = 10): Promise<PositionResponse> {
    const res = await axios.post(`${BASE}/api/device/mat`, { action, load_mm: loadMm })
    return res.data
  },

  async resetPosition(): Promise<PositionResponse> {
    const res = await axios.post(`${BASE}/api/device/reset-position`)
    return res.data
  },

  async getDeviceLog(): Promise<string[]> {
    const res = await axios.get(`${BASE}/api/device/log`)
    return res.data.entries
  },

  async sendRawCommand(cmd: string): Promise<void> {
    await axios.post(`${BASE}/api/device/raw`, { cmd })
  },

  // ── service screen ──
  async getServo(): Promise<ServoInfo> {
    return (await axios.get(`${BASE}/api/service/servo`)).data
  },
  async setServo(p: { x: ServoAxisParams; y: ServoAxisParams }): Promise<ServoInfo> {
    return (await axios.post(`${BASE}/api/service/servo`, p)).data
  },
  async servoDefaults(): Promise<ServoInfo> {
    return (await axios.post(`${BASE}/api/service/servo/defaults`)).data
  },
  async setServoMode(servo: boolean): Promise<ServoInfo> {
    return (await axios.post(`${BASE}/api/service/servo/mode`, { servo })).data
  },
  async testMove(p: { axis: 'x' | 'y'; distance_mm: number; speed: number; accel: number }): Promise<TestMoveResult> {
    return (await axios.post(`${BASE}/api/service/test-move`, p, { timeout: 120000 })).data
  },
  async counters(): Promise<Counters | null> {
    return (await axios.get(`${BASE}/api/service/counters`)).data.counters
  },
  async getJobLog(): Promise<{ armed: boolean; last: JobLog | null }> {
    return (await axios.get(`${BASE}/api/service/joblog`)).data
  },
  async armJobLog(armed: boolean): Promise<{ armed: boolean; last: JobLog | null }> {
    return (await axios.post(`${BASE}/api/service/joblog`, { armed })).data
  },
}

/** The backend's German error message, or a fallback. */
export function errorText(e: any, fallback = 'Fehler'): string {
  return e?.response?.data?.detail && typeof e.response.data.detail === 'string'
    ? e.response.data.detail
    : e?.message ?? fallback
}
