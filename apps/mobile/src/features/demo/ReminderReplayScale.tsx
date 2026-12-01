import { MoodScale } from '../actions/MoodScale';

export type ReminderReplayScaleProps = {
  value: number | null;
  onChange: (value: number) => void;
};

export function ReminderReplayScale({ value, onChange }: ReminderReplayScaleProps) {
  return <MoodScale label="Mood" value={value} onChange={onChange} low="Very low" high="Very good" />;
}
