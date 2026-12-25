import { AgentInspector } from '../features/agent/AgentInspector.web';
import { useEffect, useRef, type PropsWithChildren } from 'react';
import './AppFrame.web.css';

export function AppFrame({ children }: PropsWithChildren) {
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On mobile web the soft keyboard can shrink only the visual viewport.
    // Leave pinch zoom alone so it remains possible to pan around the page.
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      if (!canvas.current) return;
      canvas.current.style.height = viewport.scale === 1 && viewport.height < window.innerHeight
        ? `${viewport.height}px` : '';
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);
  return (
    <div ref={canvas} className="moodi-browser-canvas">
      <div className="moodi-phone-stage">
        <div className="moodi-phone-app">{children}</div>
      </div>
      {process.env.EXPO_PUBLIC_AGENT_INSPECTOR === '1' && <AgentInspector />}
    </div>
  );
}
