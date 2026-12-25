import type { CSSProperties } from 'react';
import { theme } from './theme';

export const webFieldLabel: CSSProperties = {
  color: theme.colors.ink, fontFamily: 'system-ui, sans-serif',
  fontSize: theme.type.label.fontSize, fontWeight: theme.type.label.fontWeight,
  lineHeight: `${theme.type.label.lineHeight}px`,
};

export const webFieldControl: CSSProperties = {
  boxSizing: 'border-box', minWidth: 0, minHeight: theme.control.button,
  color: theme.colors.ink, background: theme.colors.surface,
  fontFamily: webFieldLabel.fontFamily, fontSize: theme.type.body.fontSize,
  lineHeight: `${theme.type.body.lineHeight}px`,
  border: `1px solid ${theme.colors.line}`, borderRadius: theme.radius.button,
  paddingBlock: theme.spacing.small, paddingInline: theme.spacing.compact,
};

export const webCompactControl: CSSProperties = {
  minHeight: theme.control.target, fontSize: theme.type.secondary.fontSize,
  lineHeight: `${theme.type.secondary.lineHeight}px`,
};

export const webDarkControl: CSSProperties = {
  color: theme.colors.panelText, background: theme.colors.panelSurface,
  borderColor: theme.colors.panelLine, colorScheme: 'dark',
};

export const webFieldRow: CSSProperties = {
  ...webFieldLabel, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
  columnGap: theme.spacing.compact, rowGap: theme.spacing.tiny,
};
