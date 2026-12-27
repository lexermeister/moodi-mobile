import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeOut, interpolateColor, useAnimatedProps, useAnimatedReaction, useAnimatedStyle,
  useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { Button, IconButton } from '@/ui/components';
import { theme } from '@/ui/theme';
import { activateKeepAwakeAsync, deactivateKeepAwake } from '../recordings/recordingEnvironment';
import { ballAt, blobPath, BOX_ROOM, boxAngle, boxGeometry, breathAt, breathLabel, breathResult, CLOSING_MS, cueAt, fullness, phaseAt,
  progressDots, ROUND_MS, SETTLE_MS, SIDE_MS, type BoxGeometry, type BreathResult, type BreathSide } from './boxBreathing';
import { BreathSoundToggle, useBreathSound } from './BreathSoundToggle';
import { breathSpeaker, closeBreathSpeaker, openBreathSpeaker } from './breathSpeaker';
import { createBreathVoice } from './breathVoice';

export type BreathingGuide = {
  rounds: number; agreedMinutes: number | null;
  /** The session left breath-holding out, so the hold sides rest instead. */
  gentle: boolean;
  /** The practice is over. The guide stays up for a closing moment, then asks to close. */
  onFinish: (result: BreathResult) => void; onClose: () => void;
};
type Size = { width: number; height: number };
/** `clock` is the breath and stops with Pause. `life` keeps everything gently moving throughout. */
type Scene = { clock: SharedValue<number>; life: SharedValue<number>; total: number; still: boolean };

const KEEP_AWAKE = 'moodi-breathing';
const WORDS_ROOM = 104;
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Box breathing, full screen. The box turns a quarter with each breath, and the ball rolls inside it and swells. */
export function BreatheWithMoodi({ rounds, agreedMinutes, gentle, onFinish, onClose, reduceMotion, recording }: BreathingGuide & {
  reduceMotion: boolean;
  /** A session is being recorded, so the guide keeps silent and leaves the phone's audio alone. */
  recording: boolean;
}) {
  const insets = useSafeAreaInsets();
  const total = rounds * ROUND_MS;
  const [screen, measureScreen] = useSize();
  const [stage, measureStage] = useSize();
  const [second, setSecond] = useState(-SETTLE_MS / 1000);
  const [cue, setCue] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [fontReady, fontError] = useFonts({ Nunito_500Medium });
  const clock = useSharedValue(-SETTLE_MS);
  const life = useSharedValue(0);
  const running = useSharedValue(true);
  const root = useRef<ComponentRef<typeof View>>(null);
  const finished = useRef(false);
  const closed = useRef(false);
  const scene: Scene = { clock, life, total, still: reduceMotion };
  const audible = useBreathSound() && !recording;
  const [voice] = useState(() => createBreathVoice(breathSpeaker, { total, gentle, on: audible }));

  useFrameCallback(({ timeSincePreviousFrame }) => {
    // A long gap means the screen was hidden. Carry on from the same breath instead of skipping ahead.
    const elapsed = Math.min(timeSincePreviousFrame ?? 0, 100);
    life.set(life.get() + elapsed);
    if (running.get()) clock.set(Math.min(total + CLOSING_MS, clock.get() + elapsed));
  });

  function pause(next: boolean) {
    if (finished.current) return;
    running.set(!next);
    setPaused(next);
    if (next) { voice.pause(); return; }
    // A phone takes the sound away while it is locked. Resume is a press, so it can be asked for again.
    if (audible) openBreathSpeaker();
    voice.resume();
  }
  function finish(ms: number) {
    if (finished.current || closed.current) return;
    finished.current = true;
    onFinish(breathResult(Math.min(ms, total), rounds, agreedMinutes));
  }
  function tick(next: number) {
    if (closed.current) return;
    setSecond(next);
    // Hand over the result as the last round ends, so closing during the goodbye cannot lose it.
    if (next * 1000 >= total) finish(total);
  }
  useAnimatedReaction(() => Math.floor(clock.get() / 1000), (next, previous) => {
    if (next !== previous) scheduleOnRN(tick, next);
  });
  useAnimatedReaction(() => cueAt(clock.get(), total).cue, (next, previous) => {
    if (next !== previous) scheduleOnRN(setCue, next);
  });
  function enter(phase: number) { if (!closed.current) voice.enter(phase); }
  useAnimatedReaction(() => phaseAt(clock.get(), total), (next, previous) => {
    if (next !== previous) scheduleOnRN(enter, next);
  });
  function close() {
    if (closed.current) return;
    closed.current = true;
    running.set(false);
    voice.pause();
    onClose();
  }
  useAnimatedReaction(() => clock.get() >= total + CLOSING_MS, (over, before) => {
    if (over && !before) scheduleOnRN(close);
  });
  useLayoutEffect(() => {
    closed.current = false;
    return () => { closed.current = true; };
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' || finished.current) return;
      running.set(false);
      setPaused(true);
      voice.pause();
    });
    return () => subscription.remove();
  }, [running, voice]);
  useEffect(() => {
    voice.setOn(audible);
    if (audible) openBreathSpeaker();
  }, [audible, voice]);
  // However the guide goes away, its sound goes first.
  useEffect(() => closeBreathSpeaker, []);
  useEffect(() => {
    void activateKeepAwakeAsync(KEEP_AWAKE).catch(() => undefined);
    return () => { void Promise.resolve(deactivateKeepAwake(KEEP_AWAKE)).catch(() => undefined); };
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') (root.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, []);

  const settling = second < 0;
  const closing = second * 1000 >= total;
  const round = breathAt(second * 1000).round;
  const breathing = cue >= 0 && cue * SIDE_MS < total;
  const words = cue < 0 ? 'Settle in' : breathing ? breathLabel(cue % 4 as BreathSide, gentle) : 'Nicely done';
  const box = stage ? boxGeometry(stage.width, stage.height - WORDS_ROOM) : null;
  // A folded iPhone Duo keeps its status icons beside the page, so the drifting shapes leave that column free too.
  const sky = screen ? { width: screen.width - insets.left - insets.right, height: screen.height } : null;

  const backdrop = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(reduceMotion ? 0 : fullness(Math.min(clock.get(), total)), [0, 1], night) }));
  const fade = useAnimatedStyle(() => ({ opacity: cueAt(clock.get(), total).opacity }));

  return <Animated.View entering={FadeIn.duration(700)} exiting={FadeOut.duration(500)} style={StyleSheet.absoluteFill}>
    <StatusBar style="light" />
    <Animated.View onLayout={measureScreen} style={[styles.screen, backdrop]}>
      {sky ? <Drift screen={sky} left={insets.left} scene={scene} /> : null}
      <View ref={root} tabIndex={-1} accessibilityViewIsModal role="dialog" aria-label="Breathe with Moodi"
        style={[styles.content, { paddingTop: insets.top + theme.spacing.small, paddingBottom: insets.bottom + theme.spacing.large,
          paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={styles.header}>
          <IconButton label="Close breathing guide" onPress={close}>
            <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={22} tintColor={theme.colors.panelMuted} />
          </IconButton>
          <View accessible role="img" aria-label={settling ? `${rounds} rounds` : closing ? 'All rounds done' : `Round ${round + 1} of ${rounds}`}
            style={styles.dots}>
            {Array.from({ length: progressDots(rounds) }, (_, index) =>
              <Dot key={index} index={index} count={progressDots(rounds)} scene={scene} />)}
          </View>
          <View style={styles.headerEnd}>{recording ? null : <BreathSoundToggle guiding />}</View>
        </View>
        <View style={styles.stage} onLayout={measureStage}>
          {box ? <BreathingBox box={box} scene={scene} /> : null}
          <View pointerEvents="none" style={[styles.words, !fontReady && !fontError && styles.waiting]}>
            {paused ? <Animated.View key="paused" entering={FadeIn.duration(600)}>
              <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.25} style={styles.label}>Paused</Text>
            </Animated.View> : <Animated.View key="cue" entering={FadeIn.duration(600)}>
              <Animated.View style={[styles.cue, fade]}>
                {/* The words share a fixed space with the turning box, so their scaling is capped. */}
                <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.25} style={styles.label}>{words}</Text>
                {breathing ? <Text aria-hidden maxFontSizeMultiplier={1.25} style={styles.length}>{SIDE_MS / 1000} seconds</Text> : null}
              </Animated.View>
            </Animated.View>}
          </View>
        </View>
        <View style={styles.hintRoom}>
          {settling || round === 0 ? <Animated.Text exiting={FadeOut.duration(1200)} style={styles.hint}>
            {gentle ? 'Breathe normally while you rest.' : 'Keep it comfortable. Skip a hold any time.'}
          </Animated.Text> : null}
        </View>
        <View style={styles.controls}>
          {closing ? null : paused ? <>
            {settling ? null : <Button agent variant="tertiary" label="Finish here" onPress={() => { finish(clock.get()); close(); }} />}
            <View style={styles.control}><Button agent variant="secondary" label="Resume" onPress={() => pause(false)} /></View>
          </> : <View style={styles.control}><Button agent variant="secondary" label="Pause" onPress={() => pause(true)} /></View>}
        </View>
      </View>
    </Animated.View>
  </Animated.View>;
}

function useSize() {
  const [size, setSize] = useState<Size | null>(null);
  return [size, ({ nativeEvent: { layout } }: LayoutChangeEvent) => setSize({ width: layout.width, height: layout.height })] as const;
}

function BreathingBox({ box, scene: { clock, life, total, still } }: { box: BoxGeometry; scene: Scene }) {
  const room = box.side * BOX_ROOM;
  const turning = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fullness(Math.min(clock.get(), total)), [0, 1], walls),
    transform: [{ rotate: `${still ? 0 : boxAngle(clock.get(), total)}rad` }],
  }));
  const ball = useAnimatedProps(() => {
    const now = clock.get();
    if (still) {
      // With less motion nothing turns or rolls. The ball's size alone carries the breath.
      const radius = box.small + (box.large * 1.3 - box.small) * fullness(Math.min(now, total));
      return { d: blobPath(room / 2, room / 2, radius, 0, { heading: 0, stretch: 0, wobble: 0.6, quiver: 0 }) };
    }
    const { x, y, radius, heading, speed, spin } = ballAt(now, total, box);
    const { side, progress } = breathAt(Math.min(now, total));
    return { d: blobPath(room / 2 + x, room / 2 + y, radius, life.get(), { heading, stretch: 0.13 * speed, wobble: 1,
      quiver: side === 1 ? Math.sin(Math.PI * progress) : 0, spin,
      inside: { x: room / 2, y: room / 2, angle: boxAngle(now, total), side: box.side, corner: box.corner } }) };
  });

  return <View aria-hidden style={{ width: room, height: room, alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[{ width: box.side, height: box.side, borderRadius: box.corner }, turning]} />
    <Svg width={room} height={room} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="moodi-breath" cx="36%" cy="30%" r="78%">
          <Stop offset="0" stopColor="#F1EBFF" />
          <Stop offset="0.55" stopColor={theme.colors.panelAccent} />
          <Stop offset="1" stopColor="#A58CF3" />
        </RadialGradient>
      </Defs>
      <AnimatedPath animatedProps={ball} fill="url(#moodi-breath)" />
    </Svg>
  </View>;
}

function Dot({ index, count, scene: { clock, total } }: { index: number; count: number; scene: Scene }) {
  const filled = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, clock.get() / total * count - index)) }));
  return <View style={styles.dot}><Animated.View style={[StyleSheet.absoluteFill, styles.dotFill, filled]} /></View>;
}

/** Quiet shapes floating up behind everything, so no part of the picture stands still. */
function Drift({ screen, left, scene }: { screen: Size; left: number; scene: Scene }) {
  const breath = useAnimatedStyle(() => ({
    transform: [{ scale: scene.still ? 1 : 1 + 0.06 * fullness(Math.min(scene.clock.get(), scene.total)) }] }));
  return <Animated.View aria-hidden pointerEvents="none" style={[styles.drift, screen, { left }, breath]}>
    {floaters.map((floater, index) => <Floater key={index} floater={floater} screen={screen} scene={scene} />)}
  </Animated.View>;
}

function Floater({ floater: { shape, x, y, size, rise, spin, color }, screen, scene: { life, still } }: {
  floater: typeof floaters[number]; screen: Size; scene: Scene;
}) {
  const floating = useAnimatedStyle(() => {
    const seconds = still ? 0 : life.get() / 1000;
    const span = screen.height + size * 3;
    const top = (((y * span - rise * seconds) % span) + span) % span;
    // They come and go before the edges, so they never mix with the dots, the words or the buttons.
    const clear = Math.min(top - size * 1.5 - 70, screen.height - 250 - top) / 90;
    return { opacity: Math.max(0, Math.min(1, clear)), transform: [{ translateX: x * screen.width - size / 2 + 9 * Math.sin(seconds * 0.35 + x * 9) },
      { translateY: top - size * 1.5 }, { rotate: `${y * 6 + seconds * spin}rad` }] };
  });
  return <Animated.View style={[styles.floater, { width: size, height: size }, floating]}>
    {shape === 'wave' ? <Svg width={size} height={size} viewBox="0 0 40 40">
      <Path d="M5 23C10 13 15 13 20 20S30 27 35 17" fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" />
    </Svg> : <View style={[StyleSheet.absoluteFill, shape === 'ring'
      ? { borderRadius: size, borderWidth: size * 0.28, borderColor: color }
      : { borderRadius: size * (shape === 'dot' ? 0.5 : 0.3), backgroundColor: color }]} />}
  </Animated.View>;
}

// Moodi's own dark panel and lavender, with a trace of its activity plum and practice teal.
const night = [theme.colors.panel, '#2C273D'];
const walls = ['#3C3652', '#4D4471'];
const floaters = [
  { shape: 'wave', x: 0.18, y: 0.2, size: 58, rise: 9, spin: 0.09, color: '#35404B' },
  { shape: 'pebble', x: 0.72, y: 0.12, size: 13, rise: 14, spin: -0.22, color: '#5A5179' },
  { shape: 'ring', x: 0.87, y: 0.32, size: 30, rise: 7, spin: 0, color: '#38444F' },
  { shape: 'dot', x: 0.07, y: 0.42, size: 9, rise: 16, spin: 0, color: '#655A87' },
  { shape: 'pebble', x: 0.93, y: 0.55, size: 22, rise: 10, spin: 0.16, color: '#503E57' },
  { shape: 'pebble', x: 0.1, y: 0.66, size: 17, rise: 12, spin: 0.2, color: '#4D4569' },
  { shape: 'wave', x: 0.8, y: 0.8, size: 42, rise: 11, spin: -0.12, color: '#483A50' },
  { shape: 'dot', x: 0.2, y: 0.9, size: 7, rise: 18, spin: 0, color: '#655A87' },
] as const;
const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  drift: { position: 'absolute', top: 0, overflow: 'visible' },
  floater: { position: 'absolute', left: 0, top: 0 },
  content: { flex: 1, ...Platform.select({ web: { outlineStyle: 'none' as 'solid' } }) },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.small },
  headerEnd: { width: theme.control.target },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.colors.panelLine, overflow: 'hidden' },
  dotFill: { backgroundColor: theme.colors.panelAccent },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  words: { height: WORDS_ROOM, paddingTop: theme.spacing.large },
  waiting: { display: 'none' },
  cue: { alignItems: 'center', gap: 2 },
  // Rounded and light, only here: these words are heard as a voice, not read as interface.
  label: { fontFamily: 'Nunito_500Medium', fontSize: 30, lineHeight: 38, textAlign: 'center', color: '#F1EBFF' },
  length: { fontFamily: 'Nunito_500Medium', fontSize: 17, lineHeight: 24, textAlign: 'center', color: '#A9A0C2' },
  hintRoom: { minHeight: theme.type.secondary.lineHeight * 2, paddingHorizontal: theme.spacing.large },
  hint: { ...theme.type.secondary, textAlign: 'center', color: theme.colors.panelMuted },
  control: { minWidth: 136 },
  controls: { minHeight: theme.control.button, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: theme.spacing.compact, paddingHorizontal: theme.spacing.medium },
});
