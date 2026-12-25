import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Alert } from '@/ui/alert';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { SummaryPoint } from '../recordings/SessionInsightsEditor';
import { SessionReviewLayout } from './SessionReviewLayout';
import { briefHeadings, briefSectionPoints, generatedBriefPoints, MAX_BRIEF_SECTION_POINTS,
  type BriefEdits, type PreSessionBrief } from './preSessionBrief';

type Point = { text: string; removed: boolean };

export function PreSessionInsightsEditor({ brief, periodLabel, suggestedDiscussion, onCancel, onSave }: {
  brief: PreSessionBrief;
  periodLabel: string;
  suggestedDiscussion?: string;
  onCancel: () => void;
  onSave: (edits: BriefEdits, signal: AbortSignal) => Promise<void>;
}) {
  const [startingPoints] = useState(() => brief.sections.map(section =>
    briefSectionPoints(brief, section).map(text => ({ text, removed: false }))));
  const [sections, setSections] = useState(startingPoints);
  const [focus, setFocus] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const dirty = JSON.stringify(sections) !== JSON.stringify(startingPoints);

  useEffect(() => () => request.current?.abort(), []);

  function cancel() {
    if (request.current) return;
    if (!dirty) return onCancel();
    Alert.alert('Discard changes?', 'Your unsaved edits will be lost.', [
      { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', onPress: onCancel },
    ]);
  }

  function updatePoint(section: number, index: number, patch: Partial<Point>) {
    setSections(current => current.map((points, position) => position === section
      ? points.map((point, i) => i === index ? { ...point, ...patch } : point) : points));
  }

  async function save() {
    if (request.current || !dirty) return;
    const edits: BriefEdits = {};
    for (const [index, section] of brief.sections.entries()) {
      const points = sections[index].filter(point => !point.removed).map(point => point.text.trim());
      if (section.key === 'last_session' && points.length > 3) {
        setError('Keep up to three points in the last-session recap.');
        return;
      }
      if (points.some(text => !text)) {
        setError('Enter text for each point, or remove the empty point.');
        return;
      }
      if (JSON.stringify(points) !== JSON.stringify(generatedBriefPoints(section))) edits[section.key] = points;
    }

    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setSaving(true);
    setError(null);
    try {
      await onSave(edits, controller.signal);
    } catch (cause) {
      setError(controller.signal.aborted ? 'Saving took too long. Try again.' :
        cause instanceof Error ? cause.message : 'The changes could not be saved.');
    } finally {
      clearTimeout(timeout);
      request.current = null;
      setSaving(false);
    }
  }

  return <Modal visible animationType="slide" onRequestClose={cancel}>
    <SafeAreaView style={styles.screen}>
      <View style={styles.editor} accessibilityViewIsModal>
        <SessionReviewLayout avoidKeyboard footer={<>
          {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Button secondary label="Cancel" disabled={saving} onPress={cancel} />
            <View style={styles.save}><Button label={saving ? 'Saving…' : 'Save changes'} disabled={saving || !dirty}
              onPress={() => void save()} /></View>
          </View>
        </>}>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={typography.detail}>Edit pre-session insights</Text>
            <Text style={typography.secondary}>{periodLabel}</Text>
          </View>
          {brief.sections.map((section, index) => {
            const heading = briefHeadings[section.key];
            const points = sections[index];
            const canAdd = points.filter(point => !point.removed).length < (section.key === 'last_session' ? 3 : MAX_BRIEF_SECTION_POINTS);
            return <View key={section.key} style={styles.section}>
              <Card>
                <Text accessibilityRole="header" style={typography.card}>{heading}</Text>
                {points.map((point, position) => {
                  const id = `${section.key}-${position}`;
                  return <SummaryPoint key={id} item={{ ...point, originalText: null }}
                    label={points.length === 1 ? heading : `${heading}, point ${position + 1}`}
                    disabled={saving || (point.removed && !canAdd)} autoFocus={focus === id}
                    onChange={text => updatePoint(index, position, { text })}
                    onToggleRemoved={() => updatePoint(index, position, { removed: !point.removed })} />;
                })}
                {canAdd ? <Pressable accessibilityRole="button" accessibilityLabel={`Add point to ${heading}`}
                  disabled={saving} style={styles.add} onPress={() => {
                    setFocus(`${section.key}-${points.length}`);
                    setSections(current => current.map((items, position) => position === index
                      ? [...items, { text: '', removed: false }] : items));
                  }}><Text style={styles.addText}>Add point</Text></Pressable> : null}
                {section.key === 'carry_forward' && suggestedDiscussion ? <Button variant="tertiary"
                  label="Use sample discussion question" disabled={saving}
                  onPress={() => setSections(current => current.map((items, position) => position === index
                    ? [{ text: suggestedDiscussion, removed: false }] : items))} /> : null}
                {brief.reviewed_sections?.[section.key] !== undefined ? <Pressable accessibilityRole="button"
                  accessibilityLabel={`Restore original points in ${heading}`} disabled={saving} style={styles.add}
                  onPress={() => setSections(current => current.map((items, position) => position === index
                    ? generatedBriefPoints(section).map(text => ({ text, removed: false })) : items))}>
                  <Text style={styles.addText}>Restore original points</Text>
                </Pressable> : null}
              </Card>
            </View>;
          })}
        </SessionReviewLayout>
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  editor: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  section: { gap: theme.spacing.tiny },
  actions: { flexDirection: 'row', gap: theme.spacing.small },
  save: { flex: 1 },
  add: { alignSelf: 'flex-end', minHeight: theme.control.target, justifyContent: 'center', paddingHorizontal: theme.spacing.small },
  addText: { color: theme.colors.accent, ...theme.type.label },
});
