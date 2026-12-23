// WebP encoding with FFmpeg's libwebp, with the settings of the menu's backdrop (UI-08): lossy at
// quality 100. The same pixels and the same FFmpeg give the same bytes.

import { execFileSync } from 'node:child_process'

import { ffmpeg } from './audio-processing.ts'
import type { Picture } from './bmp.ts'

export function encodeWebp({ width, height, rgba }: Picture): Buffer {
  const input = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', 'pipe:0']
  const codec = ['-c:v', 'libwebp', '-compression_level', '6', '-quality', '100']
  const output = ['-map_metadata', '-1', '-fflags', '+bitexact', '-f', 'webp', 'pipe:1']
  return execFileSync(ffmpeg, ['-v', 'error', ...input, ...codec, ...output], {
    input: rgba,
    maxBuffer: 64 * 1024 * 1024,
  })
}
