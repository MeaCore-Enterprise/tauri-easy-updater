import { useCallback, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { useApp } from '../context/AppContext';
import { highlightCode } from '../utils/markdown';

interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
}

export function CodeBlock({ code, language = 'ts', filename }: CodeBlockProps) {
  const { t } = useApp();
  const [copied, setCopied] = useState(false);

  const highlighted = useMemo(() => {
    const res = highlightCode(code.trim(), language);
    return {
      label: filename ?? res.label,
      html: DOMPurify.sanitize(res.html),
    };
  }, [code, language, filename]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, [code]);

  return (
    <div className="code-panel">
      <div className="code-header">
        <span className="code-lang">{highlighted.label}</span>
        <button
          type="button"
          className={`copy-btn${copied ? ' copied' : ''}`}
          onClick={() => void handleCopy()}
        >
          {copied ? t.docs.copied : t.docs.copy}
        </button>
      </div>
      <pre className="code-pre">
        <code dangerouslySetInnerHTML={{ __html: highlighted.html }} />
      </pre>
    </div>
  );
}
