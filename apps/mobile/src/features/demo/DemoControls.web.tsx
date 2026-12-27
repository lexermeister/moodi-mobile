import { useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { useDemoCycle } from './demoCycle';
import { showDemoPanel, uncoverApp, useDemoPanel } from './demoPanel';
import { demoPanelCopy, useDemoController, useDemoHeader, useDemoRefresh } from './useDemoController';
import './DemoControls.web.css';

function watchBrowserForeground(refresh: () => void) {
  const onReturn = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', onReturn);
  return () => document.removeEventListener('visibilitychange', onReturn);
}

/** The web renderer keeps the same HTML, CSS and placement, with a shared controller. */
export function DemoControls() {
  const cycle = useDemoCycle();
  const { wide, visible } = useDemoPanel();
  const { open } = useMoodiPanel();
  useDemoRefresh(watchBrowserForeground);
  const covered = !wide && open;
  useEffect(() => { if (covered) uncoverApp(); }, [covered]);

  const place = cycle && visible && !covered
    ? document.querySelector(wide ? '.moodi-browser-canvas' : '.moodi-phone-app') : null;
  return place ? createPortal(<DemoPanel wide={wide} />, place) : null;
}

function DemoPanel({ wide }: { wide: boolean }) {
  const controller = useDemoController();
  const hide = useCallback(() => showDemoPanel(false), []);
  useEffect(() => {
    if (wide) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hide, wide]);
  return <aside className={wide ? 'moodi-demo' : 'moodi-demo moodi-demo-over'} aria-label={demoPanelCopy.title}>
    <header>
      <h2>{demoPanelCopy.title}</h2>
      <button type="button" className="moodi-demo-link" onClick={hide}>{demoPanelCopy.hide}</button>
    </header>
    <p className="moodi-demo-time">
      <span>{controller.timeLabel}</span>
      <strong>{controller.time}</strong>
    </p>
    <p>{controller.text}</p>
    {controller.actions.map((action, index) => <button key={action.id} type="button"
      className={index ? 'moodi-demo-button' : 'moodi-demo-button moodi-demo-main'}
      disabled={action.disabled} onClick={() => void controller.run(action.id)}>{action.label}</button>)}
    <p role="status" className={controller.result?.failed ? 'moodi-demo-error' : 'moodi-demo-result'}>{controller.result?.text}</p>
    <footer>
      <span>{demoPanelCopy.footer}</span>
      <button type="button" className="moodi-demo-link" disabled={controller.blocked} onClick={controller.confirmReset}>
        {controller.resetting ? demoPanelCopy.resetting : demoPanelCopy.reset}
      </button>
    </footer>
  </aside>;
}

/** Stays in the header, so hidden controls are one tap away and a moved date is never a secret. */
export function DemoControlsButton() {
  const header = useDemoHeader();
  const { visible } = useDemoPanel();
  if (!header.available) return null;
  return <button type="button" className="moodi-demo-toggle" aria-expanded={visible}
    aria-label={header.accessibilityLabel} onClick={() => showDemoPanel(!visible)}>
    <span>{header.label}</span>
  </button>;
}
