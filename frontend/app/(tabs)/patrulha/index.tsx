import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PatrolPage } from '../../../src/components/PatrolPage';
import { useTheme } from '../../../src/theme/themes';

export default function PatrolScreen() {
  const t = useTheme();
  const tools = [
    { title: 'Ocorrências', subtitle: 'Registos, pessoas envolvidas e fotografias.', icon: 'document-text-outline' as const, route: '/(tabs)/patrulha/ocorrencias' as const, color: t.accentLight },
    { title: 'Estupefacientes', subtitle: 'Calculadora de doses médias diárias e dias equivalentes.', icon: 'calculator-outline' as const, route: '/(tabs)/patrulha/calculadora' as const, color: t.purple },
    { title: 'Eventos', subtitle: 'Agenda pessoal sincronizada com o calendário.', icon: 'calendar-outline' as const, route: '/eventos' as any, color: '#A78BFA' },
    { title: 'Notas', subtitle: 'Anotações com ou sem data associada.', icon: 'create-outline' as const, route: '/notas' as any, color: '#F59E0B' },
  ];
  return <PatrolPage title="Patrulha" back={false}>
    <View style={[s.hero, { backgroundColor: t.accentSoft, borderColor: t.border }]}>
      <Ionicons name="shield-checkmark-outline" size={32} color={t.accentLight} />
      <Text style={[s.eyebrow, { color: t.accentLight }]}>APOIO À PATRULHA</Text>
      <Text style={[s.title, { color: t.textPrimary }]}>As suas ferramentas, num só lugar.</Text>
      <Text style={[s.description, { color: t.textSecondary }]}>Aceda rapidamente aos registos e aos cálculos de apoio ao serviço.</Text>
    </View>
    <View style={s.grid}>{tools.map((tool) => <Pressable key={tool.title} accessibilityRole="button"
      onPress={() => router.push(tool.route)} style={({ pressed }) => [s.card, { backgroundColor: t.surface, borderColor: t.borderStrong, opacity: pressed ? 0.75 : 1 }]}>
      <View style={[s.icon, { backgroundColor: t.accentSoft }]}><Ionicons name={tool.icon} size={28} color={tool.color} /></View>
      <Text style={[s.cardTitle, { color: t.textPrimary }]}>{tool.title}</Text>
      <Text style={[s.description, { color: t.textMuted }]}>{tool.subtitle}</Text>
      <View style={s.open}><Text style={{ color: tool.color, fontWeight: '600' }}>Abrir ferramenta</Text><Ionicons name="arrow-forward" color={tool.color} size={18} /></View>
    </Pressable>)}</View>
  </PatrolPage>;
}
const s = StyleSheet.create({
  hero: { borderRadius: 24, padding: 28, borderWidth: 1, gap: 14 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 2 }, title: { fontSize: 28, fontWeight: '700', lineHeight: 36 },
  description: { fontSize: 14, lineHeight: 23 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { flexGrow: 1, flexBasis: '45%', minWidth: 250, padding: 24, borderRadius: 20, borderWidth: 1, gap: 14 },
  icon: { padding: 14, alignSelf: 'flex-start', borderRadius: 16 }, cardTitle: { fontSize: 21, fontWeight: '600' },
  open: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
});
