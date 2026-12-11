import type { AttachmentDto, ErrorCode } from '@emni/shared';
import type { NoteAttachmentRow } from '../../database/schema';

export function attachmentName(row: Pick<NoteAttachmentRow, 'originalName' | 'publicId' | 'format'>): string {
  if (row.originalName) return row.originalName;
  const base = row.publicId.split('/').pop() ?? row.publicId;
  return row.format ? `${base}.${row.format}` : base;
}

export function toAttachmentDto(row: NoteAttachmentRow): AttachmentDto {
  return {
    id: row.id,
    noteId: row.noteId,
    publicId: row.publicId,
    url: row.url,
    format: row.format,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    originalName: row.originalName,
    position: row.position,
    status: row.status,
    errorCode: (row.errorCode as ErrorCode | null) ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
