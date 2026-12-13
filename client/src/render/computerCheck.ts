/** What the browser tells us about this computer; undefined where it will not say. */
export interface Computer {
  readonly webgl2: boolean;
  /** The graphics chip by name. */
  readonly graphics?: string | undefined;
  readonly memoryGb?: number | undefined;
  readonly cores?: number | undefined;
}

export type ComputerVerdict = 'ok' | 'slow' | 'no-graphics' | 'cannot';

/** Graphics drawn by the processor instead of a graphics chip. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const MIN_MEMORY_GB = 4;
const MIN_CORES = 4;

/**
 * Whether this computer is likely to run the 3D match well (40.3). It only ever warns: browsers
 * round and hide these numbers, so a wrong guess must not keep a student out.
 */
export function judgeComputer(computer: Computer): ComputerVerdict {
  if (!computer.webgl2) return 'cannot';
  if (computer.graphics && SOFTWARE.test(computer.graphics)) return 'no-graphics';
  if ((computer.memoryGb ?? MIN_MEMORY_GB) < MIN_MEMORY_GB) return 'slow';
  if ((computer.cores ?? MIN_CORES) < MIN_CORES) return 'slow';
  return 'ok';
}

/** Reads this computer, using a throw-away drawing context. */
export function readComputer(): Computer {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const graphics = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : undefined;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  // Only Chromium browsers have deviceMemory, so the standard type does not know it.
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  return {
    webgl2: !!gl,
    graphics,
    memoryGb: deviceMemory,
    cores: navigator.hardwareConcurrency || undefined,
  };
}
