(() => {
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 62;
  const scale = 2;
  const bodyFont = '13px "Courier New", monospace';
  const headingFont = 'italic 23px Georgia, serif';

  function wrapLine(context, text) {
    const maxWidth = pageWidth - 2 * margin;
    const lines = [];
    let line = '';
    for (const part of text.match(/\S+\s*|\s+/gu) ?? []) {
      if (context.measureText(line + part).width <= maxWidth) {
        line += part;
        continue;
      }
      if (line) {
        lines.push(line.trimEnd());
        line = '';
      }
      for (const character of part) {
        if (context.measureText(line + character).width > maxWidth) {
          lines.push(line.trimEnd());
          line = '';
        }
        line += character;
      }
    }
    lines.push(line.trimEnd());
    return lines;
  }

  function newPage() {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth * scale;
    canvas.height = pageHeight * scale;
    const context = canvas.getContext('2d', { alpha: false });
    context.scale(scale, scale);
    const paper = context.createLinearGradient(10, 0, pageWidth, pageHeight);
    paper.addColorStop(0, '#f8ecd4');
    paper.addColorStop(1, '#ebd4ab');
    context.fillStyle = paper;
    context.fillRect(0, 0, pageWidth, pageHeight);
    context.strokeStyle = '#bd9363';
    context.lineWidth = 0.75;
    context.strokeRect(30, 30, pageWidth - 60, pageHeight - 60);
    context.fillStyle = '#3f231b';
    context.textBaseline = 'top';
    return { canvas, context };
  }

  function jpegBytes(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async blob => {
        if (blob) resolve(new Uint8Array(await blob.arrayBuffer()));
        else reject(new Error('Não foi possível criar a página.'));
      }, 'image/jpeg', 0.94);
    });
  }

  async function renderPages({ title, message, recipient, sender, images }) {
    const pages = [];
    let page = newPage();
    let y = margin;

    async function reserve(height) {
      if (y + height <= pageHeight - margin) return;
      pages.push(await jpegBytes(page.canvas));
      page = newPage();
      y = margin;
    }

    async function write(text, font, lineHeight, alignment = 'left') {
      page.context.font = font;
      const lines = text.split(/\r?\n/).flatMap(line => wrapLine(page.context, line));
      for (const line of lines) {
        await reserve(lineHeight);
        page.context.font = font;
        page.context.textAlign = alignment;
        page.context.fillText(line, alignment === 'right' ? pageWidth - margin : margin, y);
        y += lineHeight;
      }
    }

    if (title || recipient) {
      await write(title || 'Para ' + recipient, headingFont, 30);
      y += 14;
    }
    if (message) await write(message, bodyFont, 22);

    for (const source of images ?? []) {
      const image = new Image();
      image.src = source;
      await image.decode();
      const ratio = Math.min(1, 270 / image.width, 210 / image.height);
      const width = image.width * ratio;
      const height = image.height * ratio;
      await reserve(height + 20);
      y += 16;
      page.context.drawImage(image, margin, y, width, height);
      y += height + 4;
    }
    if (sender) {
      await reserve(50);
      y += 18;
      await write(sender, headingFont, 30, 'right');
    }
    pages.push(await jpegBytes(page.canvas));
    return pages;
  }

  // Each rendered page is an embedded JPEG. Keep offsets in bytes for the cross-reference table.
  function makePdf(pages) {
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let length = 0;
    function append(part) {
      const bytes = typeof part === 'string' ? encoder.encode(part) : part;
      chunks.push(bytes);
      length += bytes.length;
    }
    function object(id, ...parts) {
      offsets[id] = length;
      append(`${id} 0 obj\n`);
      parts.forEach(append);
      append('\nendobj\n');
    }
    append('%PDF-1.4\n%âãÏÓ\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
    object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
    for (const [index, image] of pages.entries()) {
      const id = 3 + index * 3;
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
      object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${pageWidth * scale} /Height ${pageHeight * scale} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`, image, '\nendstream');
      const paint = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q\n`;
      object(id + 2, `<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
    }
    const xref = length;
    append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
    append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  window.downloadLetterPdf = async letter => {
    const pdf = makePdf(await renderPages(letter));
    const name = (letter.title || letter.recipient || 'carta').trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '') || 'carta';
    const url = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = url;
    link.download = name + '.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
})();
