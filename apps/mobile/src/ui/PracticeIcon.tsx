import { SymbolView } from 'expo-symbols';
import { theme } from './theme';
import { View } from 'react-native';
export function PracticeIcon() {
  return <View style={{ width: 36, height: 36, borderRadius: theme.radius.small, backgroundColor: theme.colors.practiceSurface, alignItems: 'center', justifyContent: 'center' }}>
    <SymbolView name={{ ios: 'wind', android: 'air', web: 'air' }} size={22} tintColor={theme.colors.practice} />
  </View>;
}
