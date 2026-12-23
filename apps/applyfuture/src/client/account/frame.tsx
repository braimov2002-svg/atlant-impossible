// The frame of signing up, signing in and everything around them: what to do on one side,
// on the other, where there is room for it, the sign of the app with its way up.
import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../context';
import { common } from '../i18n/common';
import { useArrival } from '../ui/kit';
import { Summit } from '../ui/logo';
import '../css/account.css';

export function Frame({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  const t = useT(common);
  const head = useArrival();
  const said = useRef(title);
  useEffect(() => {
    document.title = `${title} — ApplyFuture`;
    // The page has become its next one and the button pressed is gone: whoever listens or uses the keys goes on from the heading.
    if (said.current !== title && document.activeElement?.matches('body, #main')) head.current?.focus();
    said.current = title;
  }, [title]);
  return (
    <div className="ac">
      <div className="ac-main">
        <h1 className="answer ac-title" ref={head} tabIndex={-1}>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
      <div className="ac-brand" aria-hidden="true">
        <Summit className="first" />
        <p>{t('slogan').replace('. ', '.\n').split('\n').map((line) => <span key={line}>{line}</span>)}</p>
      </div>
    </div>
  );
}
