// Roles are shared by native and web. Keep these plain data so tests can check them without mounting RN.
export const theme = {
  colors: {
    background: '#FCFBFE', surface: '#FFFFFF', ink: '#232129', muted: '#666271',
    line: '#E9E6EF', accent: '#6045B7', lavender: '#DDD2FC', soft: '#F4F0FC',
    selected: '#ECE6FF', success: '#23613A', successSurface: '#E5F4ED', error: '#A33747', errorSurface: '#FFF3F5',
    scrim: 'rgba(30, 24, 47, 0.23)', panel: '#24222B', panelSurface: '#302D39', panelLine: '#514D5A', panelText: '#FFFFFF',
    panelMuted: '#D4D0DD', panelAccent: '#C9B7FF', panelInk: '#282038', panelError: '#FFB4BB',
    panelSelected: '#403954', panelSuccess: '#BFE8CB', panelSuccessSurface: '#2B3D34', demo: '#FFDA87',
    activity: '#7B4D73', activitySurface: '#F6E9F1', practice: '#2F7382', practiceSurface: '#E3F4F7',
  },
  type: {
    page: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.7 },
    detail: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
    section: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2 },
    card: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
    body: { fontSize: 16, lineHeight: 24 },
    label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
    secondary: { fontSize: 14, lineHeight: 20 },
    caption: { fontSize: 13, lineHeight: 18 },
  },
  spacing: { tiny: 4, small: 8, compact: 12, medium: 16, large: 24, section: 32 },
  radius: { small: 10, card: 18, button: 14, sheet: 24, pill: 100 },
  motion: { dockDuration: 300, panelTravel: 20 },
  control: { target: 44, button: 48, launcher: 56 },
} as const;

// Measure in the app frame. On desktop this is narrower than the browser window.
export function dockLayout(fontScale: number, bottomInset = 0) {
  const { spacing, control, type } = theme;
  const inset = spacing.compact;
  const padding = spacing.tiny;
  const bottom = bottomInset + spacing.compact;
  const height = Math.max(64, Math.ceil(type.caption.lineHeight * fontScale) + 44);
  return {
    inset, padding, bottom, height,
    trailing: inset + control.launcher + spacing.small,
    launcherBottom: bottom + (height - control.launcher) / 2,
    launcherShift: (laneWidth: number) => (control.launcher - laneWidth) / 2,
    clearance: bottom + height + spacing.large,
    hideDistance: bottom + height + spacing.large,
  };
}
