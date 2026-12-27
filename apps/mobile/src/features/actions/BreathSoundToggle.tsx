import { SymbolView } from 'expo-symbols';
import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '@/ui/theme';
import { openBreathSpeaker, soundMemory } from './breathSpeaker';

const listeners = new Set<() => void>();
let on: boolean | undefined;
export function breathSoundOn() {
  on ??= soundMemory.read();
  return on;
}
function setBreathSound(next: boolean) {
  on = next;
  soundMemory.write(next);
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useBreathSound() {
  return useSyncExternalStore(subscribe, breathSoundOn, breathSoundOn);
}

/** Turns the breathing sounds on or off, before the guide starts and at any moment in it. The choice is remembered. */
export function BreathSoundToggle({ guiding = false }: { guiding?: boolean }) {
  const sound = useBreathSound();
  const label = sound ? 'Sound on' : 'Sound off';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${sound ? 'Turn off' : 'Turn on'}`} onPress={() => {
    setBreathSound(!sound);
    // Turned on in the middle of the guide, it is ready for the next breath.
    if (guiding && !sound) openBreathSpeaker();
  }} style={({ pressed }) => [styles.toggle, guiding && styles.icon, pressed && styles.pressed]}>
    <SymbolView name={sound ? { ios: 'speaker.wave.2', android: 'volume_up', web: 'volume_up' }
      : { ios: 'speaker.slash', android: 'volume_off', web: 'volume_off' }} size={guiding ? 22 : 18} tintColor={theme.colors.panelMuted} />
    {guiding ? null : <Text style={styles.label}>{label}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  toggle: { minHeight: theme.control.target, minWidth: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small,
    alignSelf: 'flex-start' },
  icon: { justifyContent: 'center' },
  label: { ...theme.type.secondary, color: theme.colors.panelMuted },
  pressed: { opacity: 0.65 },
});
