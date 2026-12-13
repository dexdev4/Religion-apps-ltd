import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { TopBar } from '../components/ui';
import policy from '../../PRIVACY.md?raw';

/** Just enough Markdown for PRIVACY.md: headings, paragraphs, bullet lists and **bold**. */
function renderMarkdown(md: string): ReactNode[] {
  const inline = (text: string) =>
    text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
      part.startsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>,
    );
  return md
    .trim()
    .split(/\n{2,}/)
    .map((block, i) => {
      if (block.startsWith('# ')) return null; // The screen's title bar shows it.
      if (block.startsWith('## ')) return <h2 key={i} className="title-md" style={{ margin: '12px 0 0' }}>{block.slice(3)}</h2>;
      if (block.startsWith('- ')) {
        return (
          <ul key={i} style={{ margin: 0, paddingLeft: 20 }} className="stack">
            {block.split('\n').map((line, j) => <li key={j}>{inline(line.replace(/^- /, ''))}</li>)}
          </ul>
        );
      }
      return <p key={i} style={{ margin: 0 }}>{inline(block.replace(/\n/g, ' '))}</p>;
    });
}

export function Privacy() {
  return (
    <div className="screen no-tabs">
      <TopBar title="Privacy policy" back="/settings" />
      <div className="stack">{renderMarkdown(policy)}</div>
    </div>
  );
}

export function Licenses() {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('./licenses.txt')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setText, () => setFailed(true));
  }, []);
  return (
    <div className="screen no-tabs">
      <TopBar title="Open-source licenses" back="/settings" />
      {text ? (
        <div className="stack">
          {text.split(/\n-{20,}\n/).map((section, i) => {
            const [head, ...rest] = section.trim().split('\n');
            // License files are wrapped at about 80 characters; let paragraphs flow on a phone instead.
            const body = rest.join('\n').trim().split(/\n\s*\n/).map((para) => para.replace(/\n(?!\s)/g, ' '));
            return (
              <section key={i} className={i === 0 ? 'stack small' : 'card flat stack small'}>
                <div style={{ fontWeight: 650 }}>{head}</div>
                {body.map((para, j) => (
                  <p key={j} className={i === 0 ? '' : 'muted'} style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {para}
                  </p>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <p className="muted">{failed ? "Couldn't load the list. It is included in the app's production build." : 'Loading…'}</p>
      )}
    </div>
  );
}
