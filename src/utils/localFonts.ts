const COMMON_LOCAL_FONTS = [
  // Windows & Cross-Platform Standard
  'Arial',
  'Arial Black',
  'Bahnschrift',
  'Calibri',
  'Cambria',
  'Candara',
  'Century Gothic',
  'Comic Sans MS',
  'Consolas',
  'Constantia',
  'Corbel',
  'Courier New',
  'Ebrima',
  'Franklin Gothic Medium',
  'Gabriola',
  'Gadugi',
  'Garamond',
  'Georgia',
  'Impact',
  'Ink Free',
  'Javanese Text',
  'Leelawadee UI',
  'Lucida Console',
  'Lucida Sans Unicode',
  'Malgun Gothic',
  'Microsoft Sans Serif',
  'Microsoft YaHei',
  'MV Boli',
  'Nirmala UI',
  'Palatino Linotype',
  'Segoe Print',
  'Segoe Script',
  'Segoe UI',
  'Segoe UI Black',
  'Sitka Text',
  'Sylfaen',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
  'Yu Gothic',
  // macOS
  'Avenir',
  'Avenir Next',
  'Baskerville',
  'Brush Script MT',
  'Copperplate',
  'Didot',
  'Futura',
  'Gill Sans',
  'Helvetica',
  'Helvetica Neue',
  'Menlo',
  'Monaco',
  'Optima',
  'Papyrus',
  'Rockwell',
  'SF Pro Display',
  'SF Pro Text',
  // Linux & Popular Creative Fonts
  'Cantarell',
  'DejaVu Sans',
  'DejaVu Serif',
  'Droid Sans',
  'Liberation Sans',
  'Liberation Serif',
  'Montserrat',
  'Noto Sans',
  'Noto Serif',
  'Open Sans',
  'Oswald',
  'Poppins',
  'Roboto',
  'Ubuntu',
];

export function formatCanvasFont(fontFamily?: string): string {
  const clean = (fontFamily || '').trim();
  if (!clean) return 'Inter, system-ui, -apple-system, sans-serif';
  const safeName = clean.replace(/"/g, '');
  return `"${safeName}", system-ui, sans-serif`;
}

export function detectAvailableSystemFonts(): string[] {
  if (typeof document === 'undefined') return ['Arial', 'Georgia', 'Impact', 'Times New Roman', 'Verdana'];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return ['Arial', 'Georgia', 'Impact', 'Times New Roman', 'Verdana'];

  const sampleText = 'mmmmmmmmmmlliWW123@#';
  const baseFamilies = ['monospace', 'sans-serif', 'serif'] as const;
  const baselineWidths: Record<string, number> = {};

  for (const base of baseFamilies) {
    ctx.font = `72px ${base}`;
    baselineWidths[base] = ctx.measureText(sampleText).width;
  }

  const detected: string[] = [];
  for (const font of COMMON_LOCAL_FONTS) {
    let isInstalled = false;
    for (const base of baseFamilies) {
      ctx.font = `72px "${font}", ${base}`;
      const width = ctx.measureText(sampleText).width;
      if (Math.abs(width - baselineWidths[base]) > 0.2) {
        isInstalled = true;
        break;
      }
    }
    if (isInstalled) {
      detected.push(font);
    }
  }

  return detected.length > 0
    ? detected.sort((a, b) => a.localeCompare(b))
    : ['Arial', 'Courier New', 'Georgia', 'Impact', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
}

export function isSupportedFontFile(file: File): boolean {
  return /\.(ttf|otf|woff2?)$/i.test(file.name);
}

export async function importLocalFontFile(file: File): Promise<string> {
  const rawName = file.name.replace(/\.[^/.]+$/, '').trim();
  const cleanFamily = rawName.replace(/["'\\]/g, '') || `CustomFont-${Date.now()}`;
  const buffer = await file.arrayBuffer();
  const fontFace = new FontFace(cleanFamily, buffer);
  const loadedFace = await fontFace.load();
  document.fonts.add(loadedFace);
  return cleanFamily;
}

export interface BatchFontImportResult {
  imported: string[];
  totalFontFiles: number;
  failedCount: number;
}

export async function importLocalFontFiles(
  files: FileList | File[]
): Promise<BatchFontImportResult> {
  const fontFiles = Array.from(files).filter(isSupportedFontFile);
  if (fontFiles.length === 0) {
    return { imported: [], totalFontFiles: 0, failedCount: 0 };
  }

  const imported: string[] = [];
  let failedCount = 0;

  const results = await Promise.allSettled(
    fontFiles.map((file) => importLocalFontFile(file))
  );

  for (const res of results) {
    if (res.status === 'fulfilled') {
      if (!imported.includes(res.value)) {
        imported.push(res.value);
      }
    } else {
      failedCount += 1;
    }
  }

  return {
    imported,
    totalFontFiles: fontFiles.length,
    failedCount,
  };
}

async function readDirectoryEntriesRecursive(
  entry: FileSystemEntry
): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) => {
      (entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const collected: File[] = [];

    const readBatch = (): Promise<FileSystemEntry[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });

    while (true) {
      const batch = await readBatch();
      if (batch.length === 0) break;
      for (const child of batch) {
        const childFiles = await readDirectoryEntriesRecursive(child);
        collected.push(...childFiles);
      }
    }
    return collected;
  }

  return [];
}

export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<File[]> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
    )
    .filter((entry): entry is FileSystemEntry => entry !== null);

  if (entries.length > 0) {
    const nested = await Promise.all(
      entries.map((entry) => readDirectoryEntriesRecursive(entry))
    );
    return nested.flat();
  }

  return Array.from(dataTransfer.files || []);
}

