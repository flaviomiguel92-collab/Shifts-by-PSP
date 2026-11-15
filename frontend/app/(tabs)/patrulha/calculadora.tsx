import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PatrolPage } from '../../../src/components/PatrolPage';
import { useTheme } from '../../../src/theme/themes';
import { useDrugSettings } from '../../../src/store/narcoticsStore';
import { calculateTotal, formatDays } from '../../../src/utils/narcotics';

export default function NarcoticsCalculator() {
  const t = useTheme();
  const { drugs, ready, error, currentOwner } = useDrugSettings();
  const [weights, setWeights] = useState<Record<string, string>>({});
  useEffect(() => { setWeights({}); }, [currentOwner]);
  const result = calculateTotal(ready ? drugs : [], weights);
  const invalid = result.rows.some((row) => row.error);
  const traffic = result.status === 'Tráfico';
  const accent = result.status ? traffic ? t.warning : t.success : t.accentLight;
  return <PatrolPage title="Calculadora de estupefacientes">
    <View style={s.heading}>
      <View style={{ flex: 1, gap: 8 }}><Text style={[s.eyebrow, { color: t.accentLight }]}>PATRULHA · CÁLCULO RÁPIDO</Text>
        <Text style={[s.title, { color: t.textPrimary }]}>Do peso ao resultado.</Text>
        <Text style={[s.muted, { color: t.textMuted }]}>Introduza as gramas de cada substância. A soma é automática.</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Configurações de estupefacientes" onPress={() => router.push('/configuracao-estupefacientes')}
        style={[s.iconButton, { backgroundColor: t.surface, borderColor: t.borderStrong }]}><Ionicons name="options-outline" size={24} color={t.accentLight} /></Pressable>
    </View>
    {!ready ? <View style={s.loading}><ActivityIndicator color={t.accentLight} /><Text style={{ color: t.textMuted }}>{error || 'A carregar as substâncias…'}</Text></View> : <>
      <View style={[s.summary, { backgroundColor: t.surface, borderColor: accent }]}>
        <View style={s.heading}><Text style={[s.eyebrow, { color: t.textMuted }]}>TOTAL · DIAS EQUIVALENTES</Text>
          <Pressable accessibilityRole="button" onPress={() => setWeights({})}><Text style={{ color: t.accentLight }}>Limpar pesos</Text></Pressable></View>
        <Text accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.4} style={[s.total, { color: accent }]}>{invalid ? '—' : formatDays(result.total)}<Text style={s.totalUnit}> dias</Text></Text>
        <View style={[s.badge, { backgroundColor: t.accentSoft }]}><Ionicons name={traffic ? 'alert-circle-outline' : 'information-circle-outline'} size={19} color={accent} />
          <Text style={{ color: accent, fontWeight: '700', fontSize: 16 }}>{invalid ? 'Verifique os valores' : result.status || 'Introduza uma quantidade'}</Text></View>
        <Text style={[s.muted, { color: t.textSecondary }]}>Regra quantitativa: até 10 dias, inclusive, Consumo; acima de 10 dias, Tráfico.</Text>
        <Text style={[s.note, { color: t.textMuted }]}>Estimativa pelas fórmulas configuradas. A qualificação da ocorrência depende também dos restantes factos.</Text>
      </View>
      <View style={s.grid}>{result.rows.map(({ drug, days, error: rowError }, index) => <View key={drug.id} style={[s.card, { backgroundColor: t.surface, borderColor: rowError ? t.danger : t.borderStrong }]}>
        <View style={s.heading}><Text style={[s.number, { color: t.textFaint }]}>{String(index + 1).padStart(2, '0')}</Text>
          <Text style={[s.drugName, { color: t.textPrimary }]}>{drug.name}</Text></View>
        <Text style={[s.note, { color: t.textMuted }]}>{drug.assumption || 'Base personalizada no perfil.'}</Text>
        <Text style={[s.label, { color: t.textSecondary }]}>PESO LÍQUIDO</Text>
        <View style={[s.inputRow, { backgroundColor: t.bg, borderColor: rowError ? t.danger : t.borderStrong }]}>
          <TextInput accessibilityLabel={`Gramas de ${drug.name}`} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={t.textFaint}
            value={weights[drug.id] || ''} onChangeText={(value) => setWeights((old) => ({ ...old, [drug.id]: value }))}
            style={[s.input, { color: t.textPrimary }]} maxLength={25} selectTextOnFocus />
          <Text style={{ color: t.textMuted, fontSize: 16 }}>g</Text>
        </View>
        {rowError ? <Text accessibilityRole="alert" style={[s.note, { color: t.danger }]}>{rowError}</Text>
          : <Text style={[s.rowResult, { color: t.accentLight }]}>{days ? formatDays(days) : '0'} <Text style={s.note}>dias / doses médias diárias</Text></Text>}
        <Text style={[s.formula, { color: t.textMuted }]}>dias = {drug.formula.replace(/\*/g, '×').replace(/\//g, '÷').replace(/\./g, ',')}</Text>
      </View>)}</View>
      {!drugs.length && <Text style={[s.muted, { color: t.textMuted }]}>Adicione substâncias nas configurações do perfil.</Text>}
    </>}
  </PatrolPage>;
}
const s = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5 }, title: { fontSize: 28, fontWeight: '700' },
  muted: { fontSize: 13, lineHeight: 21 }, note: { fontSize: 11, lineHeight: 18 },
  iconButton: { padding: 13, borderRadius: 14, borderWidth: 1 }, loading: { gap: 16, padding: 32, alignItems: 'center' },
  summary: { borderRadius: 24, borderWidth: 1, padding: 24, gap: 14 }, total: { fontSize: 48, fontWeight: '700' }, totalUnit: { fontSize: 18, fontWeight: '400' },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', gap: 8, padding: 10, borderRadius: 10, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 }, card: { minWidth: 250, flexBasis: '45%', flexGrow: 1, borderWidth: 1, borderRadius: 20, padding: 20, gap: 12 },
  number: { fontSize: 12, fontWeight: '600' }, drugName: { flex: 1, fontSize: 17, fontWeight: '600' }, label: { fontSize: 10, letterSpacing: 1, marginTop: 6 },
  inputRow: { borderWidth: 1, borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  input: { flex: 1, fontSize: 26, paddingVertical: 14, minWidth: 0 }, rowResult: { fontSize: 22, fontWeight: '600' }, formula: { fontSize: 11, lineHeight: 18 },
});
