'use client';

import { useEffect } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';

export function ReadingPreview({ content }: { content: string }) {
  const preview = useEditor({
    immediatelyRender: false,
    editable: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
    ],
    content,
    editorProps: {
      attributes: {
        class: 'prose-note outline-none',
        'aria-label': 'Reading preview',
      },
    },
  });

  useEffect(() => {
    if (!preview) return;
    if (preview.getHTML() === content) return;
    preview.commands.setContent(content || '', false);
  }, [preview, content]);

  if (!content.trim()) {
    return (
      <div className="flex min-h-[20rem] flex-col items-start justify-center rounded-md border border-dashed border-border p-8">
        <p className="font-serif text-xl text-muted-foreground">The reading view is empty.</p>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Start writing and this page will fill in as you go. The published version is sanitized
          again by the API before it goes live.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card px-5 py-6 sm:px-8 sm:py-8">
      <EditorContent editor={preview} />
    </div>
  );
}
