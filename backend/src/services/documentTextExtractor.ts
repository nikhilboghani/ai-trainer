import path from 'node:path';
import pdf from 'pdf-parse';
import mammoth from 'mammoth';

export class DocumentTextExtractor {
  async extract(file: Express.Multer.File): Promise<string> {
    const extension = path.extname(file.originalname).toLowerCase();
    if (file.mimetype === 'application/pdf' || extension === '.pdf') {
      const result = await pdf(file.buffer);
      return result.text;
    }
    if (
      file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      extension === '.docx'
    ) {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      return result.value;
    }
    if (file.mimetype.startsWith('text/') || extension === '.txt') {
      return file.buffer.toString('utf8');
    }
    throw new Error('Unsupported document type. Upload PDF, DOCX, or TXT.');
  }
}
