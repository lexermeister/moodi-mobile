# Moodi interface

Start with the screen's job. Today holds pending work, Journey is a history of completed moments, and Me holds personal information. Keep reading and decisions on the light canvas. The dark sheet and lavender wave belong to work Moodi is coordinating, such as recording or a guided check-in.

## Build a screen

Use [theme.ts](src/ui/theme.ts) for values, [components.tsx](src/ui/components.tsx) for shared controls and text, and native system fonts. The role names below are the public vocabulary. Change a role at its source when the change should carry across the app.

| Use | Text style | Size / line height |
| --- | --- | --- |
| One page title | `typography.title` | 28 / 34 |
| Detail, sheet or review | `typography.detail` | 22 / 28 |
| Section | `typography.heading` | 18 / 24 |
| List item, card, summary topic | `typography.card` | 16 / 22 |
| Paragraph, note or input | `typography.body` | 16 / 24 |
| Control | `theme.type.label` | 15 / 20 |
| Supporting information | `typography.secondary` | 14 / 20 |
| Brief metadata | `typography.caption` | 13 / 18 |

Keep native font scaling enabled. Let titles, button text and dates wrap. Reserve truncation for a preview whose full contents are reachable. Use a heading role for navigable headings. Pair a color or icon with a word, action label or accessible name.

```tsx
import { Button, Card, Page, typography } from '@/ui/components';

<Page title="Today" subtitle={date}>
  <Card>
    <Text accessibilityRole="header" style={typography.card}>{title}</Text>
    <Text style={typography.body}>{description}</Text>
    <Button label="Continue" onPress={open} />
    <Button variant="tertiary" label="Cancel" onPress={cancel} />
  </Card>
</Page>
```

- **Layout** — `Page` provides a scrolling tab body. Pass `back={{ label: '‹ Back', onPress: goBack }}` for a standalone detail page with its own insets. Use `SessionReviewLayout` for a fixed navigation row and optional decision footer, and `EntrySheet` for a scrollable journal detail with Done always available. Each area should have one owner for scrolling.
- **Rhythm** — use `theme.spacing` from `tiny` (4), `small` (8), `compact` (12), `medium` (16), `large` (24) to `section` (32). Keep closely related lines together. Use a larger gap or divider between groups. Give related content one shared surface. Use `theme.radius` for small elements, buttons, cards, sheets and pills.
- **Color** — `background`, `surface`, `ink`, `muted` and `line` are the reading palette. Use `accent` for interactive text, `lavender` under dark primary labels and `selected` for the active tab. Preserve existing activity, practice, success and error meanings. On a dark sheet use the `panel*` roles and the `agent` prop on buttons. Reserve amber for demo choices.
- **Controls** — use one primary `Button` for the immediate decision. Use `secondary` for an alternative, `tertiary` for a quiet action or link, and `destructive` for removal. Keep confirmation and disabled states explicit. Give `IconButton` an action label. Standard controls are at least 48 high, with a minimum 44 × 44 target for compact controls. Preserve focus, pressed feedback and accessible names.
- **States** — loading, partial results, empty history and failure are distinct. Retain available content on partial failure. Place an alert and retry beside affected content. Never infer completion from a pending action or a missing response.

## Patterns to preserve

- **Home** — pass only pending work to Today: `pendingTodos` for tasks and [`isAttemptPending`](src/features/actions/pendingAttempts.ts) for activities and practices. [`homeRows`](src/features/actions/homeRows.ts) keeps it to one list of at most five rows. What is open now comes first. A day with fewer than three rows is topped up with the nearest planned actions, never with placeholders. One quiet word on the row says Tomorrow, Later or Overdue. A repeat’s later row opens its plan, because only today can be logged. A confirmed check-in leaves today’s rows until the next day, and something agreed once leaves when it is completed. Both stay reachable from Skills in Me. The original history feeds Journey, including the saved detail of completed tasks. Say “all caught up” only when the latest session has settled too. In the mood chart every day keeps its pale full-height track, and only a rated day is filled.
- **Actions** — every surface uses the same name, icon and agreed facts for an action. Take them from [actionPresentation.ts](src/features/actions/actionPresentation.ts), `practiceTitle` and [`ActionIcon`](src/ui/ActionIcon.tsx). Use `AgreedDetails` for label and value rows. Quote the session's words, and keep internal transcript ids like S46 out of the patient's view.
- **Dock** — tabs overlay the page. `dockLayout(fontScale, bottomInset)` supplies the bottom offset and the clearance for the last scrollable item. `Page` reads `DockClearance` inside tabs. Apply the same value to the content padding of any custom tab scroll view. Keep the header and workspace controls in the safe area.
- **Motion** — [useMoodiDockMotion](src/features/shell/useMoodiDockMotion.ts) drives the tabs, launcher, backdrop and sheet with one reversible timeline. Let the tabs move down before the launcher crosses their path. Measure the launcher lane inside the app frame. Retain one wave button with an expanded state and a clear action label. Reduced motion goes straight to the destination.
- **Agent** — size every sheet to its current step, with the footer on its bottom edge. It scrolls once the step is taller than the screen. Keep consent and start together, with the demo choice separate and the composer out of the way. Reserve the top of a sheet for contextual actions like Back and Save draft. Keep longer check-ins scrollable with the keyboard up.
- **Breathing** — a breathing practice opens on its agreed step and length only, with “Breathe with Moodi” as the one primary action and “I already did it” for practising without the app. [`BreatheWithMoodi`](src/features/actions/BreatheWithMoodi.tsx) fills the app frame, dark, with box breathing: four seconds a side, whole rounds only. The box turns a quarter on each side, the ball rolls down inside it, and its size is the breath. The box never stops while the practice runs. Words sit under the box in Nunito, the one place the app leaves the system font, and fade over about a second, starting just before their breath so the cue is never late. One dot a round shows progress; there is no ticking clock. Timing and shape live in [boxBreathing.ts](src/features/actions/boxBreathing.ts). When the session left breath-holding out, the hold sides say “Rest”. Reduced motion keeps only the ball's change in size, because it is the instruction, and stops the turning, rolling and drifting. Finishing prefills the check-in and never confirms it. A logged practice says one length wherever it is shown, from `practiceDuration`: the timer's exact time, or the reported minutes without it. Minutes the person really changed lead, with the timer beside them in the saved entry and its review. A before rating given afterward says “Recalled”. The same guide opens from the chat's “Start” and returns there.
- **Launcher** — tapping Moodi opens the chat: a composer with two or three suggestions above it. The suggestions come from saved actions, the next session's date and an unreviewed summary, chosen by [`waveSuggestions`](src/features/shell/waveSuggestions.ts) without an AI call. Say each one in the person's voice (“Log my five-minute walk”). With nothing waiting, offer “Record a session” alone. A session that is starting comes first. Loading or failed check-ins never block recording. `openRecordingPrompt` still goes straight to consent.
- **Chat** — [`WaveChat`](src/features/shell/WaveChat.tsx) is one surface. At rest its suggestions and composer float over Today, and it becomes a panel once there is something to read. Suggestions leave when the conversation starts. The person's words sit in `panelSelected` bubbles, and Moodi's are plain text beside the small wave. There is no title or close icon, because the launcher already does both. New messages scroll into view only when the person is at the end, otherwise “Latest” appears. Keep the composer mounted through every change so its words, focus and keyboard survive.
- **Chat tools** — the + button holds every guided tool in a fixed order, then what is waiting today, then the amber demo choice. It works when the chat is offline. Add new entry points here instead of adding buttons to the chat.
- **Check-ins in the chat** — mood, practice and to-do have one set of logic and two presentations. The hooks in `features/actions` (`useMoodCheckIn`, `useMoodReflection`, `usePracticeCheckIn`, `useTodoCheckIn`) own steps, drafts, dates and saving. The focused screens use them from Home, Journey and Me. From the chat, a suggestion, the + menu, a reply or a reminder, [`WaveToolTurn`](src/features/shell/WaveToolTurn.tsx) mounts them as a turn of the conversation. Never copy a rule into a view. The practice card offers the focused screen's two tension ratings; both can stay unset, and Clear unsets them. To add a tool, write its hook, a small view made of the pieces in [`WaveTurn`](src/features/shell/WaveTurn.tsx), and its receipt.
  - Only the open question has a control. What was answered becomes ordinary bubbles, and the controls go when it is saved. Opening one sends nothing to the model. A question that needs words is answered in the message box.
  - One check-in is open at a time. When the person talks about something else it folds to one row with “Continue” and keeps its answers. “Not now” leaves an untouched one, “Finish later” keeps the draft. Moodi saving the same entry from typed words takes its place. A changed reminder or another day's entry does not.
  - Answers to a check-in belong to that entry. They show in the chat and are never sent as its history.
  - The focused screen opens instead when the chat is offline, or when a check-in has steps the chat doesn't show: moods described in words, older entries without follow-up questions, and a repeating to-do with no day to report.
- **Replies and receipts** — show buttons under a reply only for an `offer` the backend sent with it, and only while that question is open. Never build choices from the reply's words. State what will be saved next to a consent choice. Show a green receipt only for a record the server has stored: the `receipt` in a reply, or the confirmed record a check-in in the chat got back. “View” appears only when Journey can open that exact entry.
- **Opened reminders** — a reminder opens the chat with its name, its one-line reason and the buttons that fit. Lead with the guided action when there is something to do now (“Check in”, “Practice now”, “Prepare for session”). Put it last when the question is how it went. The guided action opens in the chat for the reminder's own day. Opening one never saves anything, and the focused screen opens by itself when the chat can't.
- **Dismissal** — tap the launcher or backdrop, press Escape or use Android Back. The backdrop consumes the tap and the page stays out of the focus order until the sheet is gone. Restore the initiating control. Keep unfinished forms mounted while minimized and ask before switching tasks. A check-in in the chat stores its draft and gives way without asking, except a to-do, which has no draft. In the chat, Escape and Android Back close the tools first, then Moodi. A check-in with nothing entered closes, so the launcher opens the chat again. Only explicit decisions may start or stop recording, confirm a check-in, complete a to-do or approve an action.
- **Journal** — use one continuous rail. Each completed item gets one row with time, a single-line saved preview if available and an affordance when it opens. The detail keeps the original note. Session waypoints carry the review state. Scheduling and preparation remain distinct.
- **Review** — keep the transcript, editor and original text accessible. The summary and each action review link to the transcript once, at the top right of the navigation row. A setup card shown without that row keeps its own source. `SummaryPoints` shows short summaries in full and expands the first section of longer summaries. Keep coverage warnings visible. Summary review and each action decision are independent. Reuse `ActionReviewButtons` for explicit add and skip decisions.

## Guided actions and fields

- Use `GuidedActionNavigation` and `GuidedActionFooter` for the fixed controls of the agent's check-ins. Wrap a flow in `guidedStyles.sheet` and place content in a scroll view using `guidedStyles.scroll` and `guidedStyles.content`. Open an agreed action with `GuidedAgreement`. Ask for the outcome before optional detail, and make the question being asked now the heading. Answered questions step back to supporting text. Keep an inline submit beside a reply or an activity idea when the field and action are one exchange.
- Show step progress when the flow has a known sequence. Mood progress follows the current steps. Reflection replies, optional timers, and branching activity paths use contextual headings. A single confirmation needs no progress indicator.
- Use `FieldRow` for compact label/value rows and `fieldStyles` or `webFieldControl` for the control. Label each actual input or picker trigger. Preserve native picker behavior, the web session calendar and its keyboard navigation, and the browser’s segmented date and time fields. Calendar day cells use a narrower width so seven columns fit on a small phone.
- Use the interval and sections returned by the brief service. The public brief contains prose and reviewed edits. Its underlying series and counts stay server-side.

## Exceptions and checks

A running timer, score, chart tick, icon or calendar cell can require its own geometry. Keep ordinary text and controls on the scale. Document the constraint beside an exception and check it on a narrow screen. A new role belongs in the theme when several screens need the same thing.

Run `npm run typecheck`, `npm run lint` and `npm test`. [Design tests](tests/designSystem.test.mjs) check reading hierarchy, contrast pairs and dock space. For visible changes, use fictional data through the real web entry at 320, 390–402 and desktop widths. Inspect larger text, keyboard navigation, reduced motion, the last scrollable row, empty and populated states, and both paths of consequential decisions. Verify hardware keyboard and safe-area behavior on devices before a native release.
