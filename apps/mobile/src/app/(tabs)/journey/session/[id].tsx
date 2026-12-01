import { Redirect, useLocalSearchParams } from 'expo-router';

export default function JourneySessionRedirect() {
  const { id, activityCandidateId } = useLocalSearchParams<{ id: string; activityCandidateId?: string }>();
  return <Redirect href={{ pathname: '/session/[id]', params: { id, activityCandidateId } }} />;
}
