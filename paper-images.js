(() => {
  const maxSide = 512;
  const tolerance = 54;

  function backgroundColor(data, width, height) {
    const colors = new Map();
    let total = 0;
    function sample(x, y) {
      const offset = (y * width + x) * 4;
      const [red, green, blue] = data.subarray(offset, offset + 3);
      const key = (red >> 5) * 64 + (green >> 5) * 8 + (blue >> 5);
      const bucket = colors.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
      bucket.count++;
      bucket.red += red;
      bucket.green += green;
      bucket.blue += blue;
      colors.set(key, bucket);
      total++;
    }
    for (let x = 0; x < width; x += 3) {
      sample(x, 0);
      sample(x, height - 1);
    }
    for (let y = 0; y < height; y += 3) {
      sample(0, y);
      sample(width - 1, y);
    }
    const dominant = [...colors.values()].sort((left, right) => right.count - left.count)[0];
    if (!dominant || dominant.count < total * 0.35) return;
    return [dominant.red / dominant.count, dominant.green / dominant.count, dominant.blue / dominant.count];
  }

  function removeConnectedBackground(data, width, height, color) {
    const queue = new Int32Array(width * height);
    const seen = new Uint8Array(queue.length);
    let tail = 0;
    let removed = 0;
    function visit(pixel) {
      if (seen[pixel]) return;
      seen[pixel] = 1;
      const offset = pixel * 4;
      const distance = Math.hypot(data[offset] - color[0], data[offset + 1] - color[1], data[offset + 2] - color[2]);
      if (distance > tolerance) return;
      data[offset + 3] = Math.round(255 * Math.max(0, (distance - 33) / (tolerance - 33)));
      if (data[offset + 3] === 0) removed++;
      queue[tail++] = pixel;
    }
    for (let x = 0; x < width; x++) {
      visit(x);
      visit((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      visit(y * width);
      visit(y * width + width - 1);
    }
    for (let head = 0; head < tail; head++) {
      const pixel = queue[head];
      const x = pixel % width;
      if (x > 0) visit(pixel - 1);
      if (x + 1 < width) visit(pixel + 1);
      if (pixel >= width) visit(pixel - width);
      if (pixel + width < queue.length) visit(pixel + width);
    }
    return removed > 0;
  }

  window.preparePaperImage = async file => {
    if (file.type && !file.type.startsWith('image/')) throw new Error('Formato inválido.');
    if (file.size > 15 * 1024 * 1024) throw new Error('A imagem passa de 15 MB.');
    const url = URL.createObjectURL(file);
    try {
      const source = new Image();
      source.src = url;
      await source.decode();
      const ratio = Math.min(1, maxSide / Math.max(source.naturalWidth, source.naturalHeight));
      const canvas = document.createElement('canvas');
      const width = canvas.width = Math.max(1, Math.round(source.naturalWidth * ratio));
      const height = canvas.height = Math.max(1, Math.round(source.naturalHeight * ratio));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(source, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const data = pixels.data;
      if (!data.some((value, index) => index % 4 === 3 && value > 0)) {
        throw new Error('Essa imagem está totalmente transparente.');
      }
      const transparent = data.some((value, index) => index % 4 === 3 && value < 255);
      const background = transparent ? null : backgroundColor(data, width, height);
      const cutout = transparent || Boolean(background &&
        removeConnectedBackground(data, width, height, background) &&
        data.some((value, index) => index % 4 === 3 && value > 0));
      for (let offset = 0; offset < data.length; offset += 4) {
        const gray = Math.round(data[offset] * 0.2126 + data[offset + 1] * 0.7152 + data[offset + 2] * 0.0722);
        data[offset] = data[offset + 1] = data[offset + 2] = gray;
        if (!cutout) data[offset + 3] = 255;
      }
      context.putImageData(pixels, 0, 0);
      return {
        source: cutout ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9),
        cutout,
        width,
        height,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  window.cropPaperImage = async (source, edges) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const left = Math.floor(image.naturalWidth * edges.left / 100);
    const top = Math.floor(image.naturalHeight * edges.top / 100);
    const right = Math.ceil(image.naturalWidth * (1 - edges.right / 100));
    const bottom = Math.ceil(image.naturalHeight * (1 - edges.bottom / 100));
    const canvas = document.createElement('canvas');
    canvas.width = right - left;
    canvas.height = bottom - top;
    canvas.getContext('2d').drawImage(image, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(source.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png', 0.9);
  };
})();
