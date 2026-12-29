// Coordinates always in millimetres
export type Point = [number, number]   // [x_mm, y_mm]
export type Path = Point[]
export type PathList = Path[]

export interface ParsedSvgPaths {
  paths: PathList
  normOffsetX: number  // mm subtracted during bbox normalization
  normOffsetY: number
}

export type SpeedMode = 'slow' | 'normal' | 'fast'

export const SPEED_MODES: { value: SpeedMode; label: string; factor: number }[] = [
  { value: 'slow', label: 'Slow', factor: 0.8 },
  { value: 'normal', label: 'Normal', factor: 1.0 },
  { value: 'fast', label: 'Fast', factor: 1.2 },
]

export interface CutSettings {
  media: number           // 1–11
  tool: 'blade' | 'pen'
  speed: number           // unused by the CutcutGo firmware (kept for old settings)
  speed_mode: SpeedMode   // job speed: $VF 0.8 / 1.0 / 1.2
  pressure: number        // 0–18; 0 = media default
  lift: number            // mm the tool is raised while travelling (0.5–8)
  depth: number           // -1 = media default
  blade_diameter: number
  multipass: number       // 1–8
  overcut: number
  strategy: 'mintravel' | 'mintravelfull' | 'matfree' | 'zorder'
  x_offset: number
  y_offset: number
  media_width_mm: number
  media_height_mm: number
  sharpen_corners: boolean
  reverse_toggle: boolean
  sw_clipping: boolean
}

export const DEFAULT_SETTINGS: CutSettings = {
  media: 1,
  tool: 'blade',
  speed: 3,
  speed_mode: 'normal',
  pressure: 0,
  lift: 4,
  depth: -1,
  blade_diameter: 0.9,
  multipass: 1,
  overcut: 0.5,
  strategy: 'mintravel',
  x_offset: 0,
  y_offset: 0,
  media_width_mm: 304.8,
  media_height_mm: 304.8,
  sharpen_corners: false,
  reverse_toggle: false,
  sw_clipping: true,
}

export interface CutJob {
  paths: PathList
  settings: CutSettings
}

export interface JobResponse {
  success: boolean
  message: string
  cancelled?: boolean
  bbox?: Record<string, number>
  optimized_paths?: PathList
}

export interface DeviceStatus {
  connected: boolean
  status: 'ready' | 'moving' | 'unloaded' | 'not_found' | 'error' | 'unknown'
  version?: string
  port?: string
  firmware_build?: number | null
  firmware_version?: string | null      // CutcutGo release X.Y.Z, the only version shown in the app
  sensor_firmware?: boolean             // carriage light and colour sensor ($LIGHT, $SN, 1.2.0+)
  mat_firmware?: boolean                // firmware keeps the mat state, has $MAT and $IO (1.1.0+)
  servo?: boolean                       // firmware with servo drive (build >= 26122724)
  servo_settings?: ServoSettings | null
}

/** '$IO' reading (firmware 1.1.0+): port registers and analog inputs AN0..AN27 (-1 = not sampled). */
export interface IoReading {
  ports: Record<string, { ansel: number; tris: number; port: number }>
  adc: number[]
}

/** Carriage colour sensor ('$SN', firmware 1.2.0+): 16-bit counts per channel. */
export interface SensorReading {
  red: number
  green: number
  blue: number
  light: boolean
  range_lux: 375 | 10000
}

export interface ServoAxisParams {
  d0: number
  kff: number
  kp: number
  ki: number
}

/** Reply of /api/service/servo*: current settings plus firmware defaults. */
export interface ServoInfo {
  settings: ServoSettings | null
  defaults?: { x: ServoAxisParams; y: ServoAxisParams }
}

export interface ServoSettings {
  x: ServoAxisParams
  y: ServoAxisParams
  speed_factor: number
  servo_enabled: boolean
  drive?: 'burst' | 'servo' | 'vitro'   // $VM 0/1/2 (vitro = Vitro PID, firmware 1.4.0+)
}

export interface MediaPreset {
  id: number
  name: string
  default_pressure: number
  default_clearance: number
}

export type TraceMode = 'silhouette' | 'color'

export interface TraceParams {
  mode: TraceMode
  threshold: number       // 0–255, silhouette mode
  num_colors: number      // 2–8, color mode
  smoothness: number      // 0.0–10.0
  media_width_mm: number  // fit image to this width
}

export interface ColorLayer {
  color: string   // CSS hex e.g. "#ff0000"
  paths: PathList
}

export interface TraceResult {
  paths:  PathList
  layers: ColorLayer[]
}

export type MatState = 'out' | 'loaded' | 'unknown'

export interface PositionResponse {
  x_mm: number
  y_mm: number
  tool_state: 'up' | 'pen' | 'blade'
  mat_state?: MatState
  mat_feed_mm?: number
  enc_x_mm?: number | null   // live position from the encoders (firmware 1.3.0+)
  enc_y_mm?: number | null
  buttons?: string | null    // buttons held down: H pause, S logo, U load, O power (1.3.0+)
}

export const DEFAULT_TRACE_PARAMS: TraceParams = {
  mode: 'silhouette',
  threshold: 128,
  num_colors: 4,
  smoothness: 1.0,
  media_width_mm: 304.8,
}

export interface MatSize {
  label: string
  widthMm: number
  heightMm: number
}

export const MAT_SIZES = [
  { label: '12" × 12" (304.8 × 304.8 mm)', widthMm: 304.8, heightMm: 304.8 },
  { label: '12" × 24" (304.8 × 609.6 mm)', widthMm: 304.8, heightMm: 609.6 },
] as const satisfies readonly MatSize[]

/** Servo speed/acceleration limits ($VA, firmware 1.5.0+). */
export interface ServoLimits {
  vx: number    // mm/s
  vy: number
  ax: number    // mm/s^2
  ay: number
  umax: number  // % drive
}

export interface LimitsInfo {
  limits: ServoLimits | null
  speed_override: number | null   // $VF test factor for jobs, null = material setting
  defaults?: ServoLimits
  base_speed?: number             // mm/s at factor 1
}
