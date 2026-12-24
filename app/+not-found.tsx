import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/src/context/ThemeContext';

export default function NotFoundScreen() {
  const { theme } = useTheme();
  return (
    <>
      <Stack.Screen options={{ title: 'Nie znaleziono strony' }} />
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>
          Ten ekran nie istnieje.
        </Text>
        <Link href="/(tabs)" style={[styles.link, { color: theme.colors.primary }]}>
          Wróć do ekranu głównego
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  link: {
    marginTop: 15,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
  },
});
