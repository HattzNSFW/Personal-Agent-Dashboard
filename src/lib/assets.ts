const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
const MAX_IMAGE_SIZE = 12 * 1024 * 1024
const MAX_FILE_SIZE = 25 * 1024 * 1024
const MAX_DIMENSION = 2000

export function validateAssetFile(file: File, kind: 'image' | 'file'): void {
  if (file.size === 0) throw new Error('O arquivo está vazio.')
  if (kind === 'image') {
    if (!IMAGE_TYPES.includes(file.type)) {
      throw new Error('Use uma imagem PNG, JPG, WebP, GIF ou AVIF.')
    }
    if (file.size > MAX_IMAGE_SIZE) throw new Error('A imagem deve ter no máximo 12 MB.')
    return
  }
  if (file.size > MAX_FILE_SIZE) throw new Error('O arquivo deve ter no máximo 25 MB.')
}

/** Downscales large raster images before storing them in IndexedDB. */
export async function prepareImage(file: File): Promise<Blob> {
  if (file.type === 'image/gif' || file.type === 'image/avif') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 2 * 1024 * 1024) {
    bitmap.close()
    return file
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    return file
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível processar a imagem.'))),
      'image/webp',
      0.84,
    )
  })
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
