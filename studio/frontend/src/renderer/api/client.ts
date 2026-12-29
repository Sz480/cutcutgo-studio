import axios from 'axios'
import type {
  CutJob, DeviceStatus, JobResponse, MediaPreset, TraceParams, TraceResult, PositionResponse
} from '../types'
import type { IoReading, LimitsInfo, SensorReading, ServoAxisParams, ServoInfo, ServoLimits } from '../types'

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
  async getSensor(): Promise<SensorReading> {
    return (await axios.get(`${BASE}/api/device/sensor`)).data
  },
  async setSensorRange(rangeHigh: boolean): Promise<SensorReading> {
    return (await axios.post(`${BASE}/api/device/sensor`, { range_high: rangeHigh })).data
  },
  async setLight(on: boolean): Promise<{ on: boolean }> {
    return (await axios.post(`${BASE}/api/device/light`, { on })).data
  },
  async getIo(): Promise<IoReading> {
    return (await axios.get(`${BASE}/api/device/io`)).data
  },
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
  async getLimits(): Promise<LimitsInfo> {
    return (await axios.get(`${BASE}/api/service/limits`)).data
  },
  async setLimits(l: ServoLimits): Promise<LimitsInfo> {
    return (await axios.post(`${BASE}/api/service/limits`, l)).data
  },
  async limitsDefaults(): Promise<LimitsInfo> {
    return (await axios.post(`${BASE}/api/service/limits/defaults`)).data
  },
  async setSpeedOverride(factor: number | null): Promise<{ speed_override: number | null }> {
    return (await axios.post(`${BASE}/api/service/speed-override`, { factor })).data
  },
  /** Job drive: burst, servo with our controller, or servo with the Vitro PID (firmware 1.4.0+). */
  async setDrive(drive: 'burst' | 'servo' | 'vitro'): Promise<ServoInfo> {
    return (await axios.post(`${BASE}/api/service/servo/mode`, { drive })).data
  },
}

/** The backend's German error message, or a fallback. */
export function errorText(e: any, fallback = 'Fehler'): string {
  return e?.response?.data?.detail && typeof e.response.data.detail === 'string'
    ? e.response.data.detail
    : e?.message ?? fallback
}
