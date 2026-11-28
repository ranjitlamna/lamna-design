/** Embed a print reference in the revision so an exported sheet stays reproducible offline. */
export async function installationJpeg(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('Choose a JPEG or PNG image.');
  const image = await createImageBitmap(file);
  try {
    let extent = Math.min(1200, Math.max(image.width, image.height));
    do {
      const factor = extent / Math.max(image.width, image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Image conversion is unavailable.');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL('image/jpeg', 0.8);
      if (jpeg.length <= 220000) return jpeg;
      extent = Math.floor(extent * 0.74);
    } while (extent >= 150);
    throw new Error('Choose a smaller installation image.');
  } finally {
    image.close();
  }
}
