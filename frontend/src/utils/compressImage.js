const MAX_DIMENSION = 2400; // keeps small print on long receipts readable
const JPEG_QUALITY = 0.75;

/**
 * Shrinks a photo and re-encodes it as JPEG in the browser. The same
 * compressed image is sent to OCR and saved to Firebase Storage. Re-encoding
 * also drops photo metadata such as GPS location.
 */
export async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error("This browser can't open that image. Try a JPG or PNG instead.");
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('Could not compress that image. Please try another photo.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
