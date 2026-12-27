import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming,
  type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { MoodiWave } from '@/ui/MoodiWave';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { THREAD_LANE, welcomeThread, type Box, type Strand, type Thread } from './threadPath';

export const TESTING_NOTICE = 'For testing only. Please use fictional information.';
const VERBS = ['Remember', 'Do', 'Reflect'] as const;
const DRAW_MS = 1700;
const AnimatedPath = Animated.createAnimatedComponent(Path);
type Part = 'screen' | 'heading' | 'actions' | typeof VERBS[number];

// The thread draws itself on arrival. Coming back from sign-in shows it finished.
let arrived = false;

/** The first screen. The demo is the one clear action, and invited people find their quiet link below it. */
export function WelcomeScreen({ onDemo, onSignIn, busy = false, error }: {
  onDemo: () => void; onSignIn: () => void; busy?: boolean; error?: string;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [boxes, setBoxes] = useState<Partial<Record<Part, Box>>>({});
  const fontSize = Math.min(60, Math.round(width * 0.155));
  const measure = (part: Part) => ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    setBoxes(current => ({ ...current, [part]: layout }));

  return <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
    <View onLayout={measure('screen')} style={[styles.screen,
      { paddingTop: insets.top + theme.spacing.large, paddingBottom: insets.bottom + theme.spacing.small }]}>
      <WelcomeThread thread={threadFor(boxes)} width={boxes.screen?.width} height={boxes.screen?.height} />
      <MoodiBrand />
      <View accessible accessibilityRole="header" onLayout={measure('heading')} style={styles.verbs}>
        {/* Already larger than any reading size, and the thread needs all three to match, so these stay as drawn. */}
        {VERBS.map(verb => <Text key={verb} maxFontSizeMultiplier={1} onLayout={measure(verb)}
          style={[styles.verb, { fontSize, lineHeight: Math.round(fontSize * 1.08) }]}>
          {verb}<Text style={styles.dot}>.</Text>
        </Text>)}
      </View>
      <Text style={styles.purpose}>Moodi connects your therapy sessions with daily life.</Text>
      <View onLayout={measure('actions')} style={styles.actions}>
        <Button label="Try the demo" onPress={onDemo} disabled={busy} />
        {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
        <Text style={styles.notice}>{TESTING_NOTICE}</Text>
        <Button label="Sign in with an invitation" variant="tertiary" onPress={onSignIn} disabled={busy} />
      </View>
    </View>
  </ScrollView>;
}

export function MoodiBrand() {
  return <View style={styles.brand}>
    <View style={styles.mark}><MoodiWave color={theme.colors.panelAccent} width={32} /></View>
    <Text style={styles.wordmark}>moodi<Text style={styles.dot}>.</Text></Text>
  </View>;
}

function threadFor({ screen, heading, actions, Remember, Do, Reflect }: Partial<Record<Part, Box>>) {
  if (!screen || !heading || !actions || !Remember || !Do || !Reflect) return null;
  const within = (box: Box) => ({ ...box, x: heading.x + box.x, y: heading.y + box.y });
  // A hair under the button's edge, so the two read as one piece.
  return welcomeThread(screen.width, actions.y + 1, within(Remember), within(Do), within(Reflect));
}

function WelcomeThread({ thread, width, height }: { thread: Thread | null; width?: number; height?: number }) {
  const reduceMotion = useReducedMotion();
  const [still] = useState(reduceMotion || arrived);
  const drawn = useSharedValue(still ? 1 : 0);
  const ready = !!thread;
  useEffect(() => {
    if (!ready || still) return;
    arrived = true;
    drawn.set(withDelay(150, withTiming(1, { duration: DRAW_MS, easing: Easing.inOut(Easing.quad) })));
  }, [drawn, ready, still]);

  if (!thread) return null;
  const { first, last, stroke } = thread;
  const total = first.length + last.length;
  // Measured, because a percentage leaves out the screen's padding on iOS and cuts the thread short.
  return <Svg aria-hidden pointerEvents="none" width={width} height={height} style={styles.thread}>
    <Defs>
      <LinearGradient id="moodi-thread" x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor="#A58CF3" />
        <Stop offset="0.4" stopColor={theme.colors.panelAccent} />
        <Stop offset="0.7" stopColor={theme.colors.lavender} />
      </LinearGradient>
    </Defs>
    <DrawnPath strand={first} from={0} total={total} drawn={drawn} stroke="url(#moodi-thread)" strokeWidth={stroke} round />
    {/* A gap in the page color lifts the thread over itself where the loop closes. */}
    <DrawnPath strand={last} from={first.length} total={total} drawn={drawn} stroke={theme.colors.background} strokeWidth={stroke * 1.8} />
    <DrawnPath strand={last} from={first.length} total={total} drawn={drawn} stroke="url(#moodi-thread)" strokeWidth={stroke} />
  </Svg>;
}

function DrawnPath({ strand: { d, length }, from, total, drawn, stroke, strokeWidth, round }: {
  strand: Strand; from: number; total: number; drawn: SharedValue<number>; stroke: string; strokeWidth: number; round?: boolean;
}) {
  // One pixel spare, so rounding never leaves a gap at the end or a dot at the start.
  const dash = length + 1;
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: dash * (1 - Math.max(0, Math.min(1, (drawn.get() * total - from) / length))),
  }));
  return <AnimatedPath animatedProps={animatedProps} d={d} fill="none" stroke={stroke} strokeWidth={strokeWidth}
    strokeDasharray={[dash, dash]} strokeLinecap={round ? 'round' : 'butt'} strokeLinejoin="round" />;
}

const styles = StyleSheet.create({
  page: { backgroundColor: theme.colors.background },
  scroll: { flexGrow: 1, alignItems: 'center' },
  screen: { flexGrow: 1, width: '100%', maxWidth: 500, paddingHorizontal: theme.spacing.large },
  thread: { position: 'absolute', left: 0, top: 0 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: theme.colors.panel, alignItems: 'center', justifyContent: 'center' },
  wordmark: { color: theme.colors.ink, ...theme.type.detail },
  dot: { color: theme.colors.accent },
  // On a tall phone the words spread out along the thread, and on a short one they close up.
  verbs: { flexGrow: 1, maxHeight: 440, marginVertical: 'auto', justifyContent: 'space-between', gap: theme.spacing.medium,
    paddingTop: theme.spacing.section, paddingBottom: theme.spacing.large },
  // The one piece of display type in the app. It is a picture of the idea as much as a title.
  verb: { alignSelf: 'flex-start', color: theme.colors.ink, fontWeight: '700', letterSpacing: -2.2 },
  purpose: { ...typography.heading, marginBottom: theme.spacing.large, paddingRight: THREAD_LANE - theme.spacing.large },
  actions: { gap: theme.spacing.small },
  notice: { ...typography.caption, textAlign: 'center' },
});
