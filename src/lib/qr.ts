import jsQR from 'jsqr';

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_SCAN_SIDE = 2000;

/**
 * 从用户选择的二维码图片 / 截图中识别内容。纯本地处理，不上传图片。
 */
export async function decodeQrImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件（PNG、JPG、WebP 等）');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('图片过大，请选择小于 15 MB 的截图');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('无法读取这张图片，请换一张截图重试');
  }
  try {
    const scale = Math.min(1, MAX_SCAN_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('当前设备无法处理图片');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
    if (!result || !result.data) {
      throw new Error('没有识别到二维码，请换一张更清晰、完整的截图');
    }
    return result.data;
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
}
