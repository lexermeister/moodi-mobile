import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { useInAppReminders } from './InAppReminderProvider';
import './InAppReminderBanner.web.css';

export function InAppReminderBanner({ top }: { top?: number }) {
  const { banner, opening, error, dismiss, open } = useInAppReminders();
  return <div className={top === undefined ? 'moodi-reminder-inline' : 'moodi-reminder-region'} style={{ top }} aria-live="polite">
    {banner ? <div key={banner.key} className="moodi-reminder-banner">
      <div className="moodi-reminder-icon"><MoodiWave width={24} color={theme.colors.accent} /></div>
      <div className="moodi-reminder-copy">
        {banner.demoLabel ? <div className="moodi-reminder-demo">{banner.demoLabel}</div> : null}
        <div className="moodi-reminder-title">{banner.title}</div>
        <div className={banner.context ? 'moodi-reminder-message moodi-reminder-subject' : 'moodi-reminder-message'}>{banner.text}</div>
        {banner.context && <div className="moodi-reminder-message">{banner.context}</div>}
        {error && <div role="alert" className="moodi-reminder-error">{error}</div>}
        <button className="moodi-reminder-open" disabled={opening} onClick={() => void open()}>
          {opening ? 'Opening…' : banner.openLabel} <span aria-hidden="true">→</span>
        </button>
      </div>
      <button className="moodi-reminder-dismiss" aria-label="Dismiss reminder" onClick={dismiss} disabled={opening}>×</button>
    </div> : null}
  </div>;
}
