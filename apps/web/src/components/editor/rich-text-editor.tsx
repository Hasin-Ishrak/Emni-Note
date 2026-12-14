'use client';

import {
  useEffect,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  /** Filled with a function that puts the caret at the start of the text. */
  focusRef?: MutableRefObject<(() => void) | null>;
  /** Classes for the sticky toolbar, mostly its `top` offset. */
  toolbarClassName?: string;
  className?: string;
}

function ToolbarButton({
  label,
  shortcut,
  active = false,
  toggle = true,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  /** Toggles report their on or off state to screen readers. */
  toggle?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={toggle ? active : undefined}
          disabled={disabled}
          data-toolbar-item=""
          // Keep the caret where it is while the button is pressed.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClick}
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35',
            active && 'bg-brand-soft text-brand ring-1 ring-inset ring-brand/25 hover:bg-brand-soft hover:text-brand',
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="flex items-center gap-2">
        <span>{label}</span>
        {shortcut && (
          <kbd className="rounded border border-background/25 px-1.5 py-px font-sans text-2xs text-background/75">
            {shortcut}
          </kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />;
}

/** Arrow keys move along the toolbar, as screen reader users expect. */
function onToolbarKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-toolbar-item]:not(:disabled)'),
  );
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  if (index === -1) return;
  event.preventDefault();
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Start with a sentence. The rest can follow…',
  ariaLabel = 'Note content',
  focusRef,
  toolbarClassName,
  className,
}: RichTextEditorProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [mod, setMod] = useState('Ctrl');

  useEffect(() => {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
        ?.platform ?? navigator.platform;
    if (/mac|iphone|ipad/i.test(platform)) setMod('⌘');
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    editorProps: {
      attributes: {
        class: 'prose-note min-h-[22rem] py-2 focus:outline-none',
        'aria-label': ariaLabel,
        role: 'textbox',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() === value) return;
    if (editor.isFocused) return;
    editor.commands.setContent(value || '', false);
  }, [editor, value]);

  useEffect(() => {
    if (!focusRef) return;
    focusRef.current = editor ? () => editor.commands.focus('start') : null;
    return () => {
      focusRef.current = null;
    };
  }, [editor, focusRef]);

  const openLink = () => {
    if (!editor) return;
    const existing = editor.getAttributes('link').href as unknown;
    setLinkUrl(typeof existing === 'string' ? existing : '');
    setLinkOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      const href =
        /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/') ? trimmed : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkOpen(false);
  };

  const keys = (...parts: string[]) => [mod, ...parts].join(' ');

  return (
    <div className={cn('relative', className)}>
      <div
        role="toolbar"
        aria-label="Formatting"
        aria-orientation="horizontal"
        onKeyDown={onToolbarKeyDown}
        className={cn(
          'sticky z-20 flex items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-xl border border-border/80 bg-card/95 p-1 shadow-soft backdrop-blur-md [scrollbar-width:none] supports-[backdrop-filter]:bg-card/80 [&::-webkit-scrollbar]:hidden',
          toolbarClassName,
        )}
      >
        {editor ? (
          <>
            <ToolbarButton
              label="Bold"
              shortcut={keys('B')}
              active={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              shortcut={keys('I')}
              active={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Strikethrough"
              shortcut={keys('Shift', 'S')}
              active={editor.isActive('strike')}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough className="size-4" aria-hidden="true" />
            </ToolbarButton>

            <Divider />

            <ToolbarButton
              label="Heading 1"
              shortcut={keys('Alt', '1')}
              active={editor.isActive('heading', { level: 1 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            >
              <Heading1 className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Heading 2"
              shortcut={keys('Alt', '2')}
              active={editor.isActive('heading', { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2 className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Heading 3"
              shortcut={keys('Alt', '3')}
              active={editor.isActive('heading', { level: 3 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3 className="size-4" aria-hidden="true" />
            </ToolbarButton>

            <Divider />

            <ToolbarButton
              label="Bullet list"
              shortcut={keys('Shift', '8')}
              active={editor.isActive('bulletList')}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Numbered list"
              shortcut={keys('Shift', '7')}
              active={editor.isActive('orderedList')}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Quote"
              shortcut={keys('Shift', 'B')}
              active={editor.isActive('blockquote')}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Inline code"
              shortcut={keys('E')}
              active={editor.isActive('code')}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Add or edit link"
              toggle={false}
              active={editor.isActive('link')}
              onClick={openLink}
            >
              <Link2 className="size-4" aria-hidden="true" />
            </ToolbarButton>

            <Divider />

            <ToolbarButton
              label="Undo"
              shortcut={keys('Z')}
              toggle={false}
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2 className="size-4" aria-hidden="true" />
            </ToolbarButton>
            <ToolbarButton
              label="Redo"
              shortcut={keys('Shift', 'Z')}
              toggle={false}
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2 className="size-4" aria-hidden="true" />
            </ToolbarButton>
          </>
        ) : (
          <span className="flex min-h-11 items-center px-3 text-xs text-muted-foreground">
            Loading the editor…
          </span>
        )}
      </div>

      <div className="mx-auto max-w-prose rounded-xl px-2 pb-6 pt-5 transition-shadow duration-200 sm:px-3">
        <EditorContent editor={editor} />
      </div>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="max-w-md motion-reduce:animate-none">
          <DialogHeader>
            <DialogTitle>Add a link</DialogTitle>
            <DialogDescription>
              Paste an address. Leave it blank to remove the link from the selected text.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="editor-link-url">Address</Label>
            <Input
              id="editor-link-url"
              name="url"
              type="url"
              inputMode="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://example.com/essay…"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  applyLink();
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkOpen(false)}>
              Cancel
            </Button>
            <Button onClick={applyLink}>{linkUrl.trim() ? 'Apply link' : 'Remove link'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
