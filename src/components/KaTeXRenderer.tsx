import React, { useMemo } from 'react';
import katex from 'katex';

interface KaTeXRendererProps {
  text: string;
  className?: string;
  blockOnly?: boolean;
}

interface TextSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

function splitLatexSegments(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\\])+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ type: 'display', content: token.slice(2, -2).trim() });
    } else {
      segments.push({ type: 'inline', content: token.slice(1, -1).trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIndex) });
  }
  return segments;
}

function renderLatexSafe(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expr;
  }
}

export const KaTeXRenderer: React.FC<KaTeXRendererProps> = ({
  text,
  className = '',
  blockOnly = false,
}) => {
  const rendered = useMemo(() => {
    if (!text) return null;
    if (blockOnly) {
      return (
        <div
          className={className}
          dangerouslySetInnerHTML={{ __html: renderLatexSafe(text, true) }}
        />
      );
    }

    const lines = text.split('\n');
    return (
      <span className={className}>
        {lines.map((line, lineIdx) => {
          const segs = splitLatexSegments(line);
          return (
            <React.Fragment key={lineIdx}>
              {segs.map((seg, segIdx) => {
                if (seg.type === 'text') {
                  // Basit **kalın** vurgusu desteği (güvenli React düğümleriyle)
                  const parts = seg.content.split(/(\*\*[^*]+\*\*)/g);
                  return (
                    <React.Fragment key={segIdx}>
                      {parts.map((part, pIdx) =>
                        part.startsWith('**') && part.endsWith('**') ? (
                          <strong key={pIdx} className="font-semibold">
                            {part.slice(2, -2)}
                          </strong>
                        ) : (
                          <React.Fragment key={pIdx}>{part}</React.Fragment>
                        ),
                      )}
                    </React.Fragment>
                  );
                }
                const html = renderLatexSafe(seg.content, seg.type === 'display');
                return seg.type === 'display' ? (
                  <span
                    key={segIdx}
                    className="block my-1.5"
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                ) : (
                  <span key={segIdx} dangerouslySetInnerHTML={{ __html: html }} />
                );
              })}
              {lineIdx < lines.length - 1 && <br />}
            </React.Fragment>
          );
        })}
      </span>
    );
  }, [text, className, blockOnly]);

  return rendered;
};
