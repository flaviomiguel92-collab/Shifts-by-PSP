import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PatrolPage } from '../src/components/PatrolPage';
import { useTheme } from '../src/theme/themes';
import { useDrugSettings, useNarcoticsStore } from '../src/store/narcoticsStore';
import { calculateFormula, DrugDefinition, formatDays, validateDrug } from '../src/utils/narcotics';

const blank = (): DrugDefinition => ({ id: '', name: '', formula: 'g / 0.1', assumption: '', source: '', reference: false });
export default function DrugSettingsScreen() {
  const t = useTheme();
  const { drugs, ready, error: loadError, currentOwner } = useDrugSettings();
  const [draft, setDraft] = useState<DrugDefinition | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const edit = (drug: DrugDefinition) => { setDraft({ ...drug }); setDeleting(null); setError(''); setNotice(''); };
  const commit = async (next: DrugDefinition[]) => {
    if (!currentOwner || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await useNarcoticsStore.getState().save(currentOwner, next);
      setDraft(null); setDeleting(null); setNotice('Configuração guardada neste dispositivo.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (!draft) return;
    try {
      const drug = { ...draft, id: draft.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, name: draft.name.trim(), reference: false };
      validateDrug(drug);
      if (drugs.some((item) => item.id !== drug.id && item.name.toLocaleLowerCase('pt-PT') === drug.name.toLocaleLowerCase('pt-PT'))) throw new Error('Já existe uma substância com esse nome.');
      void commit(draft.id ? drugs.map((item) => item.id === drug.id ? drug : item) : [...drugs, drug]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Verifique a fórmula.'); }
  };
  const preview = (() => {
    if (!draft) return '';
    try { return `1 g = ${formatDays(calculateFormula(draft.formula, '1'))} dias equivalentes`; }
    catch { return 'Verifique a fórmula antes de guardar.'; }
  })();
  return <PatrolPage title="Configurações de estupefacientes">
    <View style={s.top}>
      <View style={{ flex: 1, gap: 8 }}><Text style={[s.eyebrow, { color: t.accentLight }]}>PERFIL · FÓRMULAS E SUBSTÂNCIAS</Text>
        <Text style={[s.title, { color: t.textPrimary }]}>A sua base de cálculo.</Text>
        <Text style={[s.body, { color: t.textMuted }]}>Adicione substâncias e ajuste as fórmulas usadas na calculadora. Os pesos são sempre introduzidos em gramas.</Text></View>
      <Pressable accessibilityRole="button" disabled={busy || !ready} onPress={() => edit(blank())} style={[s.button, { backgroundColor: t.accent }]}>
        <Ionicons name="add" size={18} color="#FFF" /><Text style={s.buttonText}>Adicionar substância</Text>
      </Pressable>
    </View>
    {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: t.success }}>{notice}</Text>}
    {!!error && <Text accessibilityRole="alert" style={{ color: t.danger }}>{error}</Text>}
    {!ready ? <View style={s.panel}><ActivityIndicator color={t.accentLight} /><Text style={{ color: t.textMuted }}>{loadError || 'A carregar a configuração…'}</Text>
      {loadError && currentOwner && <Pressable onPress={() => { void useNarcoticsStore.getState().load(currentOwner); }}><Text style={{ color: t.accentLight }}>Tentar novamente</Text></Pressable>}</View> : <>
      {draft && <View style={[s.panel, { backgroundColor: t.surface, borderColor: t.accent }]}>
        <View style={s.top}><Text style={[s.subheading, { color: t.textPrimary }]}>{draft.id ? 'Editar substância' : 'Nova substância'}</Text>
          <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Cancelar edição" onPress={() => { setDraft(null); setError(''); }}><Ionicons name="close" size={24} color={t.textMuted} /></Pressable></View>
        {([
          ['name', 'NOME', 'Nome da substância', 80],
          ['formula', 'FÓRMULA DOS DIAS', 'Ex.: g / 0,5 ou g * 10 / 5', 120],
          ['assumption', 'BASE / PRESSUPOSTO', 'Ex.: produto com 10% de THC', 300],
          ['source', 'FONTE / REFERÊNCIA', 'Documento ou referência utilizada', 500],
        ] as const).map(([key, label, placeholder, maxLength]) => <View key={key} style={{ gap: 8 }}>
          <Text style={[s.label, { color: t.textSecondary }]}>{label}</Text>
          <TextInput accessibilityLabel={label} value={draft[key]} onChangeText={(value) => setDraft((old) => old ? { ...old, [key]: value } : null)}
            autoCapitalize={key === 'formula' ? 'none' : 'sentences'} autoCorrect={key !== 'formula'} editable={!busy} maxLength={maxLength}
            placeholder={placeholder} placeholderTextColor={t.textFaint} style={[s.input, { color: t.textPrimary, backgroundColor: t.bg, borderColor: t.borderStrong }]} />
        </View>)}
        <View style={[s.preview, { backgroundColor: t.accentSoft }]}><Text style={{ color: t.accentLight, fontWeight: '600' }}>{preview}</Text>
          <Text style={[s.body, { color: t.textMuted }]}>g = peso em gramas. Use +, −, *, / e parênteses. Não são aceites scripts ou funções.</Text></View>
        <Pressable disabled={busy} onPress={save} accessibilityRole="button" style={[s.button, { backgroundColor: t.accent }]}>
          <Text style={s.buttonText}>{busy ? 'A guardar…' : 'Guardar substância'}</Text></Pressable>
      </View>}
      <View style={[s.rule, { backgroundColor: t.accentSoft }]}><Ionicons name="information-circle-outline" size={22} color={t.accentLight} />
        <Text style={[s.body, { flex: 1, color: t.textSecondary }]}>Regra da calculadora: soma até 10 dias → Consumo; acima de 10 dias → Tráfico. Indicador quantitativo, sem substituir a apreciação dos restantes factos.</Text></View>
      {drugs.map((drug) => <View key={drug.id} style={[s.panel, { backgroundColor: t.surface, borderColor: t.borderStrong }]}>
        <View style={s.top}><View style={{ flex: 1, gap: 7 }}><Text style={[s.subheading, { color: t.textPrimary }]}>{drug.name}</Text>
          <Text style={[s.label, { color: drug.reference ? t.accentLight : t.warning }]}>{drug.reference ? 'REFERÊNCIA INICIAL' : 'PERSONALIZADO'}</Text></View>
          <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Editar ${drug.name}`} onPress={() => edit(drug)} style={s.action}><Ionicons name="create-outline" size={22} color={t.accentLight} /></Pressable>
          <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`Remover ${drug.name}`} onPress={() => { setDeleting(drug.id); setError(''); }} style={s.action}><Ionicons name="trash-outline" size={21} color={t.danger} /></Pressable>
        </View>
        <Text style={[s.formula, { color: t.textPrimary }]}>dias = {drug.formula.replace(/\*/g, '×').replace(/\//g, '÷').replace(/\./g, ',')}</Text>
        <Text style={[s.body, { color: t.accentLight }]}>1 g = {formatDays(calculateFormula(drug.formula, '1'))} dias / doses médias diárias</Text>
        {!!drug.assumption && <Text style={[s.body, { color: t.textSecondary }]}>{drug.assumption}</Text>}
        {!!drug.source && <Text style={[s.source, { color: t.textMuted }]}>{drug.source}</Text>}
        {deleting === drug.id && <View style={[s.preview, { backgroundColor: t.accentSoft }]}>
          <Text style={{ color: t.textPrimary }}>Remover esta substância da calculadora?</Text>
          <View style={s.top}><Pressable disabled={busy} onPress={() => setDeleting(null)} style={s.action}><Text style={{ color: t.textMuted }}>Cancelar</Text></Pressable>
            <Pressable disabled={busy} onPress={() => { void commit(drugs.filter((item) => item.id !== drug.id)); }} style={[s.button, { backgroundColor: t.danger }]}><Text style={s.buttonText}>Confirmar remoção</Text></Pressable></View>
        </View>}
      </View>)}
      {!drugs.length && <Text style={[s.body, { color: t.textMuted }]}>Ainda não existem substâncias. Use «Adicionar substância» para começar.</Text>}
    </>}
  </PatrolPage>;
}
const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  eyebrow: { fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }, title: { fontSize: 27, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 21 }, subheading: { fontSize: 18, fontWeight: '600' }, label: { fontSize: 10, letterSpacing: 1, fontWeight: '600' },
  panel: { padding: 22, borderWidth: 1, borderRadius: 20, gap: 16 }, button: { paddingHorizontal: 18, paddingVertical: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  buttonText: { color: '#FFF', fontWeight: '600', fontSize: 13 }, input: { borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 15 },
  preview: { borderRadius: 12, padding: 16, gap: 10 }, rule: { padding: 18, borderRadius: 16, flexDirection: 'row', gap: 12 },
  formula: { fontSize: 19, fontWeight: '500' }, source: { fontSize: 11, lineHeight: 18 }, action: { padding: 8 },
});
