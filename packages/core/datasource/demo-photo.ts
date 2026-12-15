// Demo mode only: the pretend partner's "photo", drawn as a little pixel sunset.

export async function drawDemoPhoto(): Promise<Blob> {
  const W = 48;
  const H = 64;
  const canvas = new OffscreenCanvas(W, H);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no canvas');
  const sky = ['#2b2d6e', '#5a3d8a', '#b0507e', '#f08a5d', '#ffc36b'];
  sky.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(0, i * 7, W, 7);
  });
  g.fillStyle = '#ffe08a';
  g.beginPath();
  g.arc(24, 34, 7, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2d6a8a';
  g.fillRect(0, 35, W, 14);
  g.fillStyle = '#ffd08a';
  for (let y = 37; y < 49; y += 3) g.fillRect(20 - (y - 37) / 2, y, 8 + (y - 37), 1);
  g.fillStyle = '#e8bc7c';
  g.fillRect(0, 49, W, 15);
  // Scale up crisply so it looks like a real photo-sized image.
  const big = new OffscreenCanvas(W * 24, H * 24);
  const b = big.getContext('2d');
  if (!b) throw new Error('no canvas');
  b.imageSmoothingEnabled = false;
  b.drawImage(canvas, 0, 0, W * 24, H * 24);
  return big.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}
