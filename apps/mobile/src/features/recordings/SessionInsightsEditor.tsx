import { Alert } from '@/ui/alert';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { InsightSection, SessionInsightsResponse } from './sessionInsightsTypes';
import type {
  SessionInsightsReviewRequest,
  SessionInsightsReviewResponse,
} from './sessionInsightsReviewTypes';

type EditableItem = {
  itemId: string;
  originalText: string | null;
  sectionKey: InsightSection['key'];
  removed: boolean;
  text: string;
};

type Props = {
  insights: SessionInsightsResponse & { draft_id: string };
  review?: SessionInsightsReviewResponse;
  onCancel: () => void;
  onSave: (request: SessionInsightsReviewRequest) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  layout?: (content: ReactNode, footer: ReactNode) => ReactNode;
};

function initialItems(
  insights: Props['insights'],
  review?: SessionInsightsReviewResponse,
): Record<string, EditableItem> {
  const reviewedItems = new Map(
    review?.draft_id === insights.draft_id && review?.source_version === insights.source_version
      ? review.sections.flatMap((section) => section.items).map((item) => [item.item_id, item])
      : [],
  );
  const items: Record<string, EditableItem> = {};

  for (const section of insights.result.sections) {
    for (const bullet of section.bullets) {
      if (!bullet.item_id) continue;
      const reviewed = reviewedItems.get(bullet.item_id);
      items[bullet.item_id] = {
        itemId: bullet.item_id,
        originalText: bullet.text,
        sectionKey: section.key,
        removed: reviewed?.disposition === 'removed',
        text: reviewed?.displayed_text ?? bullet.text,
      };
    }
  }
  for (const section of review?.sections ?? []) {
    for (const item of section.items) {
      if (!reviewedItems.has(item.item_id) || item.disposition !== 'added') continue;
      items[item.item_id] = {
        itemId: item.item_id, originalText: null, sectionKey: section.key,
        removed: false, text: item.displayed_text ?? '',
      };
    }
  }
  return items;
}

export function SessionInsightsEditor({ insights, review, onCancel, onSave, onDirtyChange, layout }: Props) {
  const startingItems = useMemo(
    () => initialItems(insights, review),
    [insights, review],
  );
  const [items, setItems] = useState(startingItems);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const nextPoint = useRef(0);
  const [newPointId, setNewPointId] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const isDirty = JSON.stringify(items) !== JSON.stringify(startingItems);
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  const cancel = () => {
    if (!isDirty) {
      onCancel();
      return;
    }
    Alert.alert('Discard changes?', 'Your unsaved edits will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', onPress: onCancel },
    ]);
  };

  const save = async () => {
    if (saving.current) return;
    const requestItems: SessionInsightsReviewRequest['items'] = [];
    for (const item of Object.values(items)) {
      const text = item.text.trim();
      if (item.originalText === null && item.removed) continue;
      if (!item.removed && !text) {
        setError('Enter text for each point, or remove the empty point.');
        return;
      }
      requestItems.push({
        item_id: item.itemId,
        disposition: item.originalText === null ? 'added' : item.removed ? 'removed' :
          text === item.originalText ? 'retained' : 'edited',
        displayed_text: item.removed ? null : text,
        ...(item.originalText === null ? { section_key: item.sectionKey } : {}),
      });
    }

    saving.current = true;
    setIsSaving(true);
    setError(null);
    try {
      await onSave({
        draft_id: insights.draft_id,
        source_version: insights.source_version,
        items: requestItems,
        operation: 'edit',
        expected_revision: review?.revision ?? 1,
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error && saveError.message
          ? saveError.message
          : 'The summary changes could not be saved.',
      );
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  function updateItem(itemId: string, updates: Partial<Pick<EditableItem, 'removed' | 'text'>>) {
    setItems(current => ({ ...current, [itemId]: { ...current[itemId], ...updates } }));
  }

  function addPoint(sectionKey: InsightSection['key']) {
    const itemId = `user-r${review?.revision ?? 1}-${nextPoint.current++}`;
    setItems(current => ({
      ...current,
      [itemId]: { itemId, sectionKey, originalText: null, text: '', removed: false },
    }));
    setNewPointId(itemId);
  }

  const content = (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[typography.title, styles.title]}>Edit summary</Text>
        <Text style={typography.body}>Add, edit, or remove points in each section.</Text>
      </View>

      {insights.result.review_flags.length ? (
        <View style={styles.reviewFlags}>
          <Text accessibilityRole="header" style={styles.reviewFlagsTitle}>Please check</Text>
          {insights.result.review_flags.map((flag, index) => (
            <Text key={`${flag.code}-${index}`} style={styles.reviewFlagText}>
              {flag.detail}
            </Text>
          ))}
        </View>
      ) : null}

      {insights.result.sections.map(section => {
        const points = Object.values(items).filter(item => item.sectionKey === section.key);
        return <View key={section.key} style={styles.section}>
          <Text accessibilityRole="header" style={typography.heading}>{section.heading}</Text>
          <Card>
            {points.map((item, index) => <SummaryPoint key={item.itemId} item={item}
              label={points.length === 1 ? section.heading : `${section.heading}, point ${index + 1}`}
              disabled={isSaving} autoFocus={item.itemId === newPointId} onChange={text => updateItem(item.itemId, { text })}
              onToggleRemoved={() => updateItem(item.itemId, { removed: !item.removed })} />)}
            <Pressable accessibilityRole="button" accessibilityLabel={`Add point to ${section.heading}`}
              disabled={isSaving} onPress={() => addPoint(section.key)}
              style={({ pressed }) => [styles.pointAction, (pressed || isSaving) && styles.dim]}>
              <Text style={styles.pointActionText}>Add point</Text>
            </Pressable>
          </Card>
        </View>;
      })}
    </View>
  );
  const footer = <View style={styles.footer}>
    {error ? <Text accessibilityRole="alert" aria-live="assertive" style={[styles.reviewFlags, styles.validation]}>{error}</Text> : null}
    <View style={styles.actions}>
      <Button secondary label="Cancel" disabled={isSaving} onPress={cancel} />
      <View style={styles.save}><Button label={isSaving ? 'Saving…' : 'Save changes'} disabled={isSaving || !isDirty} onPress={() => void save()} /></View>
    </View>
  </View>;

  return layout ? layout(content, footer) : <View style={styles.container}>{content}{footer}</View>;
}

export function SummaryPoint({ item, label, disabled, autoFocus, onChange, onToggleRemoved }: {
  item: Pick<EditableItem, 'originalText' | 'removed' | 'text'>;
  label: string;
  disabled: boolean;
  autoFocus: boolean;
  onChange: (text: string) => void;
  onToggleRemoved: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const control = item.removed ? 'Restore' : 'Remove';
  return <View style={styles.point}>
    {item.removed ? <View style={styles.removed}>
      <Text style={styles.removedLabel}>Removed</Text>
      <Text style={styles.removedText}>{item.text.trim() || item.originalText}</Text>
    </View> : <View style={[styles.field, focused && styles.fieldFocused]}>
      {/* Size the field from the wrapped text, including an empty final line. */}
      <Text aria-hidden accessible={false} style={[styles.fieldText, styles.sizeText]}>
        {item.text}{'\u200b'}
      </Text>
      <TextInput accessibilityLabel={label} autoFocus={autoFocus} editable={!disabled} multiline maxLength={4000}
        onChangeText={onChange} value={item.text} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.fieldText, styles.input]} />
    </View>}
    <Pressable accessibilityRole="button" accessibilityLabel={`${control} ${label}`} disabled={disabled}
      onPress={() => { setFocused(false); onToggleRemoved(); }}
      style={({ pressed }) => [styles.pointAction, (pressed || disabled) && styles.dim]}>
      <Text style={styles.pointActionText}>{control}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 20 },
  header: { gap: 4, paddingTop: 8 },
  title: { fontSize: 32, letterSpacing: -1.1 },
  reviewFlags: { backgroundColor: theme.colors.soft, borderLeftWidth: 2, borderLeftColor: theme.colors.accent, gap: 6, padding: 12 },
  reviewFlagsTitle: { color: theme.colors.ink, fontSize: 14, fontWeight: '700' },
  reviewFlagText: { color: theme.colors.muted, fontSize: 13, lineHeight: 19 },
  section: { gap: 8 },
  point: { gap: 2 },
  field: { minHeight: 64, maxHeight: 240, overflow: 'hidden', borderWidth: 1, borderRadius: 12,
    borderColor: theme.colors.muted, backgroundColor: theme.colors.background },
  fieldFocused: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface },
  fieldText: { color: theme.colors.ink, fontFamily: Platform.OS === 'web' ? 'system-ui' : undefined,
    fontSize: 16, lineHeight: 23, paddingHorizontal: 12, paddingVertical: 16 },
  sizeText: { opacity: 0 },
  input: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', textAlignVertical: 'top' },
  removed: { borderRadius: 12, backgroundColor: theme.colors.soft, padding: 12, gap: 4 },
  removedLabel: { color: theme.colors.accent, fontSize: 13, fontWeight: '700' },
  removedText: { color: theme.colors.muted, fontSize: 15, lineHeight: 21, textDecorationLine: 'line-through' },
  pointAction: { alignSelf: 'flex-end', minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 8 },
  pointActionText: { color: theme.colors.accent, fontSize: 14, fontWeight: '700' },
  validation: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
  footer: { gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  save: { flex: 1 },
  dim: { opacity: 0.6 },
});
