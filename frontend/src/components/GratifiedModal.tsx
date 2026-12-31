import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDataStore } from '../store/dataStore';
import { calcGratifiedValue } from '../utils/gratifiedCalc';
import { useTheme } from '../theme/themes';

interface GratifiedModalProps {
  visible: boolean;
  onClose: () => void;
  date: string; // YYYY-MM-DD
  isHolidayOrWeekend: boolean;
}

export const GratifiedModal: React.FC<GratifiedModalProps> = ({
  visible,
  onClose,
  date,
  isHolidayOrWeekend,
}) => {
  const th = useTheme();
  const isLight = !th.isDark;
  const inputLight = isLight ? { color: th.textPrimary, backgroundColor: th.bg, borderColor: th.borderStrong } : null;
  const placeholderLight = isLight ? th.textMuted : '#6B7280';
  const {
    gratifiedConfig,
    gratifiedTemplates,
    createGratifiedEntry,
    upsertGratifiedTemplate,
  } = useDataStore();

  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName('');
    setStartTime('');
    setEndTime('');
    setShowSuggestions(false);
  }, [visible]);

  const filteredTemplates = useMemo(() => {
    if (!gratifiedTemplates?.length) return [];
    const q = name.trim();
    if (!q) return gratifiedTemplates.slice(0, 6);
    const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nq = normalize(q);
    return gratifiedTemplates.filter(t => {
      const nt = normalize(t.name);
      if (nt.includes(nq)) return true;
      let qi = 0;
      for (let ti = 0; ti < nt.length && qi < nq.length; ti++) {
        if (nt[ti] === nq[qi]) qi++;
      }
      return qi === nq.length;
    }).slice(0, 6);
  }, [gratifiedTemplates, name]);

  const calc = useMemo(() => {
    if (!startTime || !endTime) return null;
    return calcGratifiedValue({
      date,
      startTime,
      endTime,
      isHolidayOrWeekend,
      config: gratifiedConfig,
    });
  }, [date, startTime, endTime, isHolidayOrWeekend, gratifiedConfig]);

  const canSave = useMemo(() => {
    return (name || '').trim().length > 0 && !!calc;
  }, [name, calc]);

  const handleSave = async () => {
    const trimmed = (name || '').trim();
    if (!trimmed) {
      Alert.alert('Erro', 'Escolhe ou escreve um nome para o gratificado.');
      return;
    }
    if (!startTime || !endTime || !calc) {
      Alert.alert('Erro', 'Preenche a hora de início e fim.');
      return;
    }

    try {
      await createGratifiedEntry({
        date,
        name: trimmed,
        start_time: startTime,
        end_time: endTime,
        value: calc.total,
        subtotal: calc.subtotal,
        discount_percent: calc.discountPercent,
        is_holiday_or_weekend: isHolidayOrWeekend,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      Alert.alert('Erro ao guardar', msg);
      return;
    }

    await upsertGratifiedTemplate({ name: trimmed });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.overlay}>
        <View style={[styles.container, isLight && { backgroundColor: th.surfaceAlt }]}>
          <View style={styles.header}>
            <Text style={[styles.title, isLight && { color: th.textPrimary }]}>Adicionar Gratificado</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={isLight ? th.textSecondary : '#9CA3AF'} />
            </TouchableOpacity>
          </View>

          <ScrollView>
            <Text style={[styles.sectionTitle, isLight && { color: th.textMuted }]}>Nome</Text>
            <View>
              <View style={styles.searchRow}>
                <Ionicons name="search-outline" size={16} color={isLight ? th.textMuted : '#6B7280'} style={styles.searchIcon} />
                <TextInput
                  style={[styles.input, styles.searchInput, inputLight]}
                  placeholder="Pesquisar ou escrever nome..."
                  placeholderTextColor={placeholderLight}
                  value={name}
                  onChangeText={(t) => { setName(t); setShowSuggestions(true); }}
                  onFocus={() => setShowSuggestions(true)}
                />
              </View>
              {showSuggestions && filteredTemplates.length > 0 && (
                <View style={[styles.suggestionsBox, isLight && { backgroundColor: th.bg, borderColor: th.borderStrong }]}>
                  {filteredTemplates.map((t, i) => (
                    <TouchableOpacity
                      key={t.name}
                      style={[
                        styles.suggestionItem,
                        i < filteredTemplates.length - 1 && styles.suggestionBorder,
                        isLight && { borderBottomColor: th.border },
                        name === t.name && styles.suggestionActive,
                      ]}
                      onPress={() => { setName(t.name); setShowSuggestions(false); }}
                    >
                      <Ionicons name="time-outline" size={14} color={isLight ? th.textMuted : '#6B7280'} />
                      <Text style={[styles.suggestionText, isLight && { color: th.textPrimary }]} numberOfLines={1}>{t.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <Text style={[styles.sectionTitle, isLight && { color: th.textMuted }]}>Hora</Text>
            <View style={styles.row}>
              <TextInput
                style={[styles.input, inputLight]}
                placeholder="Início (HH:MM)"
                placeholderTextColor={placeholderLight}
                value={startTime}
                onChangeText={setStartTime}
              />
              <TextInput
                style={[styles.input, inputLight]}
                placeholder="Fim (HH:MM)"
                placeholderTextColor={placeholderLight}
                value={endTime}
                onChangeText={setEndTime}
              />
            </View>

            <Text style={[styles.sectionTitle, isLight && { color: th.textMuted }]}>Valor</Text>
            <View style={[styles.valueCard, isLight && { backgroundColor: th.bg, borderColor: th.borderStrong }]}>
              <Text style={[styles.valueBig, isLight && { color: th.textPrimary }]}>
                {calc ? `${calc.total.toFixed(2)} €` : '—'}
              </Text>
              {calc && (
                <>
                  <Text style={[styles.valueMeta, isLight && { color: th.textMuted }]}>
                    Subtotal: {calc.subtotal.toFixed(2)} € | Desconto: {calc.discountPercent}%
                  </Text>
                  <View style={styles.breakdown}>
                    {calc.lines.map((l, idx) => (
                      <View key={idx} style={styles.breakLine}>
                        <Text style={[styles.breakText, isLight && { color: th.textSecondary }]}>
                          {l.kind === 'base' ? 'Gratificado' : 'Fração'} {l.gratifiedKind} ({l.start}–{l.end})
                        </Text>
                        <Text style={[styles.breakValue, isLight && { color: th.textPrimary }]}>{l.value.toFixed(2)} €</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
              {!calc && (
                <Text style={[styles.valueHint, isLight && { color: th.textMuted }]}>Preenche início e fim para calcular automaticamente.</Text>
              )}
            </View>
          </ScrollView>

          <TouchableOpacity
            style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!canSave}
          >
            <Text style={styles.saveText}>Guardar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  container: {
    backgroundColor: '#1F2937',
    padding: 20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    color: 'white',
    fontSize: 18,
    fontWeight: '500',
  },
  sectionTitle: {
    color: '#9CA3AF',
    marginTop: 12,
    marginBottom: 6,
    fontWeight: '500',
  },
  input: {
    backgroundColor: 'transparent',
    color: 'white',
    padding: 12,
    borderRadius: 10,
    flex: 1,
    borderWidth: 0.5,
    borderColor: '#374151',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchIcon: {
    position: 'absolute',
    left: 12,
    zIndex: 1,
  },
  searchInput: {
    paddingLeft: 36,
  },
  suggestionsBox: {
    backgroundColor: '#111827',
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: '#374151',
    marginTop: 4,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  suggestionBorder: {
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(55,65,81,0.5)',
  },
  suggestionActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  suggestionText: {
    color: '#D1D5DB',
    fontSize: 13,
    flex: 1,
  },
  valueCard: {
    backgroundColor: '#111827',
    borderRadius: 14,
    padding: 14,
    borderWidth: 0.5,
    borderColor: '#374151',
  },
  valueBig: {
    color: '#10B981',
    fontSize: 28,
    fontWeight: '500',
  },
  valueMeta: {
    color: '#9CA3AF',
    marginTop: 6,
    fontSize: 12,
  },
  valueHint: {
    color: '#6B7280',
    marginTop: 8,
    fontSize: 12,
  },
  breakdown: {
    marginTop: 10,
    gap: 8,
  },
  breakLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  breakText: {
    color: '#D1D5DB',
    fontSize: 12,
    flex: 1,
  },
  breakValue: {
    color: '#FFFFFF',
    fontWeight: '500',
    fontSize: 12,
  },
  saveBtn: {
    marginTop: 12,
    backgroundColor: '#10B981',
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.5,
  },
  saveText: {
    color: '#FFFFFF',
    fontWeight: '500',
    fontSize: 15,
  },
});

