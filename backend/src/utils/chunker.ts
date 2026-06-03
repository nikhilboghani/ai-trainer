export interface ChunkOptions {
  chunkSize: number;
  overlap: number;
}

export function chunkText(text: string, options: ChunkOptions): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (options.overlap >= options.chunkSize) {
    throw new Error('Chunk overlap must be smaller than chunk size');
  }

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    const targetEnd = Math.min(start + options.chunkSize, normalized.length);
    let end = targetEnd;
    if (targetEnd < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', targetEnd);
      if (boundary > start + options.chunkSize * 0.6) end = boundary;
    }
    chunks.push(normalized.slice(start, end).trim());
    if (end >= normalized.length) break;
    start = Math.max(end - options.overlap, start + 1);
  }
  return chunks.filter(Boolean);
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
