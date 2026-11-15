import { ReactNode } from 'react';
import { ScrollView, SafeAreaView, StyleSheet, View } from 'react-native';
import { HeaderWithBack } from './HeaderWithBack';
import { useTheme } from '../theme/themes';

export function PatrolPage({ title, children, back = true }: { title: string; children: ReactNode; back?: boolean }) {
  const t = useTheme();
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
    <HeaderWithBack title={title} showBackButton={back} />
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll}>
      <View style={styles.content}>{children}</View>
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 120, alignItems: 'center' },
  content: { width: '100%', maxWidth: 960, gap: 20 },
});
