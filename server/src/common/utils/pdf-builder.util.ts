/**
 * Lightweight, zero-dependency vector PDF 1.4 generator tailored for WISE Reports.
 * Builds multi-page A4 documents with header banners, KPI summary cards,
 * horizontal bar charts, structured tables, and footers.
 */

const CYRILLIC_TO_LATIN: Record<string, string> = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'Yo', Ж: 'Zh', З: 'Z', И: 'I',
  Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T',
  У: 'U', Ф: 'F', Х: 'Kh', Ц: 'Ts', Ч: 'Ch', Ш: 'Sh', Щ: 'Shch', Ъ: '', Ы: 'Y',
  Ь: '', Э: 'E', Ю: 'Yu', Я: 'Ya',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y',
  ь: '', э: 'e', ю: 'yu', я: 'ya',
  Қ: 'Q', қ: 'q', Ғ: 'Gh', ғ: 'gh', Ң: 'Ng', ң: 'ng', Ұ: 'U', ұ: 'u',
  Ү: 'U', ү: 'u', Ө: 'O', ө: 'o', Ә: 'A', ә: 'a', Һ: 'H', һ: 'h', І: 'I', і: 'i',
};

function sanitizePdfText(input: unknown): string {
  const raw = String(input ?? '');
  let normalized = '';
  for (const ch of raw) {
    if (CYRILLIC_TO_LATIN[ch] !== undefined) {
      normalized += CYRILLIC_TO_LATIN[ch];
    } else if (ch === '\u2014' || ch === '\u2013') {
      normalized += '-';
    } else if (ch === '\u2022') {
      normalized += '*';
    } else {
      const code = ch.charCodeAt(0);
      if (code >= 32 && code <= 126) {
        normalized += ch;
      } else if (code === 10 || code === 13) {
        normalized += ' ';
      } else {
        normalized += '?';
      }
    }
  }
  return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function truncateText(text: string, maxChars: number): string {
  const raw = String(text ?? '');
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, Math.max(1, maxChars - 3))}...`;
}

export interface PdfKpiCard {
  label: string;
  value: string | number;
  sublabel?: string;
}

export interface PdfBarItem {
  label: string;
  value: number;
  maxValue?: number;
  colorRgb?: [number, number, number];
}

export interface PdfTableColumn {
  header: string;
  width: number;
  align?: 'left' | 'right';
}

export class WisePdfBuilder {
  private readonly pageWidth = 595.28; // A4
  private readonly pageHeight = 841.89;
  private readonly margin = 42;
  private readonly pages: string[][] = [[]];
  private cursorY = 800;

  constructor(
    private readonly title: string,
    private readonly subtitle: string,
    private readonly metadataLine: string,
  ) {
    this.drawHeaderBanner();
  }

  private get currentCommands(): string[] {
    return this.pages[this.pages.length - 1];
  }

  private ensureSpace(neededHeight: number) {
    if (this.cursorY - neededHeight < 52) {
      this.pages.push([]);
      this.cursorY = this.pageHeight - this.margin;
      this.drawContinuationHeader();
    }
  }

  private drawRect(
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb: [number, number, number],
    strokeRgb?: [number, number, number],
  ) {
    const cmds = this.currentCommands;
    cmds.push('q');
    cmds.push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    if (strokeRgb) {
      cmds.push(`${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`);
      cmds.push('0.6 w');
      cmds.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`);
    } else {
      cmds.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    }
    cmds.push('Q');
  }

  private drawText(
    text: string,
    x: number,
    y: number,
    size = 10,
    bold = false,
    rgb: [number, number, number] = [0.09, 0.13, 0.2],
  ) {
    const cmds = this.currentCommands;
    const fontKey = bold ? '/F2' : '/F1';
    cmds.push('BT');
    cmds.push(`${fontKey} ${size} Tf`);
    cmds.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
    cmds.push(`${x.toFixed(2)} ${y.toFixed(2)} Td`);
    cmds.push(`(${sanitizePdfText(text)}) Tj`);
    cmds.push('ET');
  }

  private drawHeaderBanner() {
    const w = this.pageWidth - this.margin * 2;
    const bannerH = 74;
    const y = this.pageHeight - this.margin - bannerH;
    this.drawRect(this.margin, y, w, bannerH, [0.1, 0.22, 0.38]);
    this.drawText('WISE ADMISSIONS PLATFORM', this.margin + 16, y + 52, 9, true, [0.74, 0.85, 0.98]);
    this.drawText(this.title, this.margin + 16, y + 32, 16, true, [1, 1, 1]);
    this.drawText(this.subtitle, this.margin + 16, y + 16, 9, false, [0.88, 0.92, 0.98]);
    this.cursorY = y - 16;
    this.drawText(this.metadataLine, this.margin, this.cursorY, 8.5, false, [0.38, 0.44, 0.52]);
    this.cursorY -= 18;
  }

  private drawContinuationHeader() {
    this.drawText(`${this.title} (continued)`, this.margin, this.cursorY, 10, true, [0.1, 0.22, 0.38]);
    this.cursorY -= 18;
  }

  addSectionTitle(title: string) {
    this.ensureSpace(34);
    this.drawText(title, this.margin, this.cursorY, 12.5, true, [0.1, 0.22, 0.38]);
    this.cursorY -= 6;
    const w = this.pageWidth - this.margin * 2;
    this.drawRect(this.margin, this.cursorY, w, 1.2, [0.82, 0.86, 0.92]);
    this.cursorY -= 16;
  }

  addKpiGrid(cards: PdfKpiCard[], columns = 3) {
    if (cards.length === 0) return;
    const totalW = this.pageWidth - this.margin * 2;
    const gap = 10;
    const cardW = (totalW - gap * (columns - 1)) / columns;
    const cardH = 54;

    for (let i = 0; i < cards.length; i += columns) {
      this.ensureSpace(cardH + 10);
      const rowY = this.cursorY - cardH;
      for (let c = 0; c < columns && i + c < cards.length; c++) {
        const card = cards[i + c];
        const x = this.margin + c * (cardW + gap);
        this.drawRect(x, rowY, cardW, cardH, [0.965, 0.975, 0.99], [0.83, 0.87, 0.93]);
        this.drawText(truncateText(card.label, 28), x + 10, rowY + 37, 8.5, true, [0.36, 0.42, 0.5]);
        this.drawText(truncateText(String(card.value), 18), x + 10, rowY + 18, 14, true, [0.08, 0.16, 0.3]);
        if (card.sublabel) {
          this.drawText(truncateText(card.sublabel, 30), x + 10, rowY + 6, 7.5, false, [0.45, 0.5, 0.58]);
        }
      }
      this.cursorY = rowY - 10;
    }
    this.cursorY -= 6;
  }

  addBarChart(title: string, items: PdfBarItem[]) {
    if (items.length === 0) return;
    this.addSectionTitle(title);
    const maxVal = Math.max(
      1,
      ...items.map((it) => it.maxValue ?? it.value),
    );
    const labelW = 155;
    const valW = 48;
    const totalW = this.pageWidth - this.margin * 2;
    const barTrackW = totalW - labelW - valW - 12;

    for (const item of items) {
      this.ensureSpace(22);
      const y = this.cursorY - 12;
      this.drawText(truncateText(item.label, 28), this.margin, y + 3, 9, false, [0.15, 0.2, 0.28]);
      this.drawRect(this.margin + labelW, y, barTrackW, 11, [0.93, 0.95, 0.97]);
      const ratio = Math.min(1, Math.max(0, item.value / maxVal));
      const fillW = Math.max(ratio > 0 ? 4 : 0, barTrackW * ratio);
      if (fillW > 0) {
        this.drawRect(
          this.margin + labelW,
          y,
          fillW,
          11,
          item.colorRgb || [0.18, 0.45, 0.8],
        );
      }
      this.drawText(
        String(item.value),
        this.margin + labelW + barTrackW + 8,
        y + 2,
        9,
        true,
        [0.12, 0.18, 0.26],
      );
      this.cursorY -= 20;
    }
    this.cursorY -= 6;
  }

  addTable(columns: PdfTableColumn[], rows: Array<Array<string | number>>) {
    const totalW = this.pageWidth - this.margin * 2;
    const rowH = 20;

    const drawHeader = () => {
      this.ensureSpace(rowH * 2);
      const y = this.cursorY - rowH;
      this.drawRect(this.margin, y, totalW, rowH, [0.13, 0.26, 0.44]);
      let x = this.margin + 6;
      for (const col of columns) {
        this.drawText(truncateText(col.header, Math.floor(col.width / 5.4)), x, y + 6, 8.5, true, [1, 1, 1]);
        x += col.width;
      }
      this.cursorY = y;
    };

    drawHeader();

    if (rows.length === 0) {
      this.ensureSpace(rowH);
      const y = this.cursorY - rowH;
      this.drawRect(this.margin, y, totalW, rowH, [0.98, 0.985, 0.995], [0.88, 0.9, 0.94]);
      this.drawText('No records for the selected reporting criteria.', this.margin + 8, y + 6, 8.5, false, [0.45, 0.5, 0.58]);
      this.cursorY = y - 10;
      return;
    }

    rows.forEach((row, rIdx) => {
      if (this.cursorY - rowH < 52) {
        this.pages.push([]);
        this.cursorY = this.pageHeight - this.margin;
        this.drawContinuationHeader();
        drawHeader();
      }
      const y = this.cursorY - rowH;
      const bg: [number, number, number] = rIdx % 2 === 0 ? [1, 1, 1] : [0.97, 0.98, 0.99];
      this.drawRect(this.margin, y, totalW, rowH, bg, [0.9, 0.92, 0.95]);
      let x = this.margin + 6;
      columns.forEach((col, cIdx) => {
        const val = truncateText(String(row[cIdx] ?? '—'), Math.max(6, Math.floor(col.width / 5.2)));
        this.drawText(val, x, y + 6, 8.5, false, [0.12, 0.16, 0.24]);
        x += col.width;
      });
      this.cursorY = y;
    });
    this.cursorY -= 14;
  }

  build(): Buffer {
    const totalPages = this.pages.length;
    const objects: string[] = [];

    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
    objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj');
    const pageObjIds: number[] = [];
    const contentObjIds: number[] = [];
    let nextId = 5;

    for (let p = 0; p < totalPages; p++) {
      pageObjIds.push(nextId++);
      contentObjIds.push(nextId++);
    }

    objects.push(
      `2 0 obj << /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >> endobj`,
    );
    objects.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj');
    objects.push('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj');

    for (let p = 0; p < totalPages; p++) {
      // Footer line & page number
      const footerCmds = [...this.pages[p]];
      footerCmds.push('BT');
      footerCmds.push('/F1 8 Tf');
      footerCmds.push('0.45 0.50 0.58 rg');
      footerCmds.push(`${this.margin.toFixed(2)} 28.00 Td`);
      footerCmds.push(
        `(WISE University Admissions Platform  |  Page ${p + 1} of ${totalPages}) Tj`,
      );
      footerCmds.push('ET');

      const streamStr = `${footerCmds.join('\n')}\n`;
      const streamLen = Buffer.byteLength(streamStr, 'latin1');

      objects.push(
        `${pageObjIds[p]} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjIds[p]} 0 R >> endobj`,
      );
      objects.push(
        `${contentObjIds[p]} 0 obj << /Length ${streamLen} >>\nstream\n${streamStr}endstream\nendobj`,
      );
    }

    const parts: string[] = ['%PDF-1.4\n'];
    const offsets: number[] = [0];
    let byteOffset = Buffer.byteLength(parts[0], 'latin1');

    // Sort objects sequentially by numeric object id
    const orderedObjects = [...objects].sort((a, b) => {
      const idA = Number(a.split(' ')[0]);
      const idB = Number(b.split(' ')[0]);
      return idA - idB;
    });

    for (const obj of orderedObjects) {
      offsets.push(byteOffset);
      const entry = `${obj}\n`;
      parts.push(entry);
      byteOffset += Buffer.byteLength(entry, 'latin1');
    }

    const xrefOffset = byteOffset;
    parts.push(`xref\n0 ${orderedObjects.length + 1}\n`);
    parts.push('0000000000 65535 f \n');
    for (let i = 1; i < offsets.length; i++) {
      parts.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    parts.push(
      `trailer << /Size ${orderedObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
    );

    return Buffer.from(parts.join(''), 'latin1');
  }
}
