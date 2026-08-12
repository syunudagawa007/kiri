import React, { useRef, useState, useEffect } from 'react';
import ContentEditable, { ContentEditableEvent } from 'react-contenteditable';

interface RichTextEditorProps {
    initialHtml: string;
    onChange: (html: string) => void;
    label: string;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ initialHtml, onChange, label }) => {
    const [html, setHtml] = useState(initialHtml);
    const textRef = useRef<HTMLElement>(null);

    // Sync with prop changes (e.g. reset)
    useEffect(() => {
        setHtml(initialHtml);
    }, [initialHtml]);

    const handleChange = (evt: ContentEditableEvent) => {
        setHtml(evt.target.value);
        onChange(evt.target.value);
    };

    const applyColor = (color: string) => {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;

        // Check if selection is inside this editor
        if (!textRef.current?.contains(selection.anchorNode)) return;

        const range = selection.getRangeAt(0);
        const span = document.createElement('span');

        // Using inline styles for color to ensure html-to-image captures it easily
        if (color === 'red') {
            span.style.color = '#ef4444'; // Tailwind red-500
        } else if (color === 'yellow') {
            span.style.color = '#eab308'; // Tailwind yellow-500
        } else if (color === 'white') {
            span.style.color = '#ffffff';
        }

        // If the selection is collapsed (cursor only), we don't apply color
        if (!range.collapsed) {
            try {
                range.surroundContents(span);
                // Force update html state
                if (textRef.current) {
                    handleChange({ target: { value: textRef.current.innerHTML } } as any);
                }
            } catch (e) {
                console.warn("Complex selection color application not fully supported, try simpler selection.", e);
                // Fallback or simpler implementation could be document.execCommand but that's deprecated.
                // For now, surroundContents works for simple text nodes.
                document.execCommand('styleWithCSS', false, 'true');
                document.execCommand('foreColor', false, color === 'red' ? '#ef4444' : (color === 'yellow' ? '#eab308' : '#ffffff'));
                if (textRef.current) {
                    handleChange({ target: { value: textRef.current.innerHTML } } as any);
                }
            }
        }
    };

    return (
        <div className="space-y-2">
            <label className="text-xs text-gray-400 font-medium">{label}</label>
            <div className="bg-white rounded-xl overflow-hidden text-gray-900 border border-gray-600 focus-within:ring-2 focus-within:ring-brand-500">
                <ContentEditable
                    innerRef={textRef}
                    html={html}
                    disabled={false}
                    onChange={handleChange}
                    tagName="div"
                    className="p-3 min-h-[80px] outline-none text-lg font-bold leading-snug whitespace-pre-wrap"
                    style={{ minHeight: '80px' }}
                />
            </div>
            <div className="flex items-center gap-2 text-xs">
                <span className="text-gray-400">▼選択部分のテキストカラー変更</span>
                <button
                    onClick={() => applyColor('white')}
                    className="flex items-center gap-1 hover:bg-white/10 px-2 py-1 rounded transition-colors"
                >
                    <span className="text-white font-bold border border-gray-600 px-1 rounded bg-gray-800">White</span>
                    <div className="w-3 h-3 bg-white border border-gray-500 rounded-sm"></div>
                </button>
                <button
                    onClick={() => applyColor('red')}
                    className="flex items-center gap-1 hover:bg-white/10 px-2 py-1 rounded transition-colors"
                >
                    <span className="text-red-500 font-bold">Red</span>
                    <div className="w-3 h-3 bg-red-500 rounded-sm"></div>
                </button>
                <button
                    onClick={() => applyColor('yellow')}
                    className="flex items-center gap-1 hover:bg-white/10 px-2 py-1 rounded transition-colors"
                >
                    <span className="text-yellow-500 font-bold">Yellow</span>
                    <div className="w-3 h-3 bg-yellow-500 rounded-sm"></div>
                </button>
            </div>
        </div>
    );
};

export default RichTextEditor;
