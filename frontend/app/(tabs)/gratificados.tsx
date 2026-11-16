import React, { useEffect, useMemo, useState, ReactNode } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ScrollView,
  TouchableOpacity, Platform, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDataStore, GratifiedEntry } from '../../src/store/dataStore';
import { useAuthStore } from '../../src/store/authStore';
import { formatCurrency, formatMonth } from '../../src/utils/helpers';
import { getHolidaysMap } from '../../src/utils/holidays';
import { GratifiedModal } from '../../src/components/GratifiedModal';
import { FAB } from '../../src/components/ui/FAB';
import { toast } from '../../src/utils/toast';
import { useTheme } from '../../src/theme/themes';

function GlassCard({ children, style }: { children: ReactNode; style?: object }) {
  const th = useTheme();
  const isLight = !th.isDark;
  return <View style={[cardStyle.card, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong, shadowOpacity: 0.08 }, style]}>{children}</View>;
}

const cardStyle = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(11, 17, 32, 0.75)',
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.1)',
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
});

export default function GratificadosScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const { gratifiedEntries, gratifiedEntriesByYear, fetchGratifiedYearEntries, currentMonth, setCurrentMonth } = useDataStore();
  const authStatus = useAuthStore((state) => state.status);
  const currentYear = currentMonth.slice(0, 4);

  const [showModal, setShowModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [yearAttempt, setYearAttempt] = useState(0);
  const [yearError, setYearError] = useState<{ year: string; message: string } | null>(null);
  const annualError = yearError?.year === currentYear ? yearError.message : '';

  useEffect(() => {
    let active = true;
    setYearError(null);
    if (authStatus === 'authenticated') {
      void fetchGratifiedYearEntries(currentYear).catch(() => {
        if (active) setYearError({ year: currentYear, message: 'Não foi possível atualizar o resumo anual. Tente novamente.' });
      });
    }
    return () => { active = false; };
  }, [currentYear, authStatus, fetchGratifiedYearEntries, gratifiedEntries, yearAttempt]);
  const today = new Date().toISOString().slice(0, 10);
  const year = parseInt(today.slice(0, 4));
  const holidaysMap = useMemo(() => getHolidaysMap(year), [year]);
  const todayIsHolidayOrWeekend = useMemo(() => {
    const d = new Date(today + 'T12:00:00');
    return d.getDay() === 0 || d.getDay() === 6 || holidaysMap.has(today);
  }, [today, holidaysMap]);

  const monthEntries = useMemo(() =>
    (gratifiedEntries || [])
      .filter((g: GratifiedEntry) => String(g?.date || '').startsWith(currentMonth))
      .sort((a: GratifiedEntry, b: GratifiedEntry) => String(b?.date || '').localeCompare(String(a?.date || ''))),
    [gratifiedEntries, currentMonth]);

  const monthTotal = useMemo(() =>
    monthEntries.reduce((sum: number, g: GratifiedEntry) => sum + Number(g?.value || 0), 0),
    [monthEntries]);

  const hasYearData = Array.isArray(gratifiedEntriesByYear[currentYear]);
  const yearEntries = useMemo(() =>
    (gratifiedEntriesByYear[currentYear] || []).filter((g: GratifiedEntry) => String(g?.date || '').startsWith(`${currentYear}-`)),
    [gratifiedEntriesByYear, currentYear]);

  const yearTotal = useMemo(() =>
    yearEntries.reduce((sum: number, g: GratifiedEntry) => sum + Number(g?.value || 0), 0),
    [yearEntries]);

  const byMonth = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    yearEntries.forEach((g: GratifiedEntry) => {
      const month = String(g?.date || '').slice(0, 7);
      if (!month) return;
      const prev = map.get(month) || { total: 0, count: 0 };
      map.set(month, { total: prev.total + Number(g?.value || 0), count: prev.count + 1 });
    });
    return Array.from(map.entries())
      .map(([month, data]) => ({ month, total: data.total, count: data.count }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [yearEntries]);

  const goPrevMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    setCurrentMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const goNextMonth = () => {
    const [y, m] = currentMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    setCurrentMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <SafeAreaView style={[styles.root, isLight && { backgroundColor: th.bg }]}>
      <View style={[styles.pageHeader, isLight && { borderBottomColor: th.border }]}>
        <View>
          <Text style={[styles.pageTitle, isLight && { color: th.textPrimary }]}>Gratificados</Text>
          <Text style={[styles.pageSubtitle, isLight && { color: th.textMuted }]}>{currentYear}</Text>
        </View>
        <View style={styles.totalPill}>
          <Ionicons name="cash-outline" size={14} color="#10B981" />
          <Text style={styles.totalPillText}>{hasYearData ? formatCurrency(yearTotal) : '—'}</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Month summary */}
        <GlassCard>
          <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Resumo do mês</Text>
          <View style={[styles.monthNav, isLight && { backgroundColor: th.bg }]}>
            <TouchableOpacity style={styles.navBtn} onPress={goPrevMonth}>
              <Ionicons name="chevron-back" size={18} color="#60A5FA" />
            </TouchableOpacity>
            <Text style={[styles.monthLabel, isLight && { color: th.textPrimary }]}>{formatMonth(currentMonth)}</Text>
            <TouchableOpacity style={styles.navBtn} onPress={goNextMonth}>
              <Ionicons name="chevron-forward" size={18} color="#60A5FA" />
            </TouchableOpacity>
          </View>
          <View style={styles.kpiRow}>
            <View style={styles.kpiBox}>
              <Ionicons name="list-outline" size={18} color="#94A3B8" style={{ marginBottom: 6 }} />
              <Text style={[styles.kpiLabel, isLight && { color: th.textMuted }]}>Qtd. gratificados</Text>
              <Text style={[styles.kpiValue, isLight && { color: th.textPrimary }]}>{monthEntries.length}</Text>
            </View>
            <View style={[styles.kpiDivider, isLight && { backgroundColor: th.border }]} />
            <View style={styles.kpiBox}>
              <Ionicons name="cash-outline" size={18} color="#10B981" style={{ marginBottom: 6 }} />
              <Text style={[styles.kpiLabel, isLight && { color: th.textMuted }]}>Total ganho</Text>
              <Text style={[styles.kpiValue, { color: '#10B981' }]}>{formatCurrency(monthTotal)}</Text>
            </View>
          </View>
        </GlassCard>

        {/* Month entries */}
        <GlassCard>
          <View style={styles.cardTitleRow}>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Gratificados do mês</Text>
            <TouchableOpacity
              style={styles.xlsxBtn}
              onPress={async () => {
                setIsExporting(true);
                try {
                  await fetchGratifiedYearEntries(currentYear);
                  const entries = useDataStore.getState().gratifiedEntriesByYear[currentYear];
                  if (!Array.isArray(entries)) throw new Error('Resumo anual indisponível.');
                  const { exportGratifiedToXLSX } = await import('../../src/utils/exportUtils');
                  await exportGratifiedToXLSX(entries.filter((entry) => String(entry.date || '').startsWith(`${currentYear}-`)), currentYear);
                  toast.success('Excel exportado');
                } catch {
                  toast.error('Erro ao exportar Excel');
                } finally {
                  setIsExporting(false);
                }
              }}
              disabled={isExporting}
              activeOpacity={0.7}
            >
              <Ionicons name="download-outline" size={13} color="#10B981" />
              <Text style={styles.xlsxBtnText}>Excel</Text>
            </TouchableOpacity>
          </View>

          {/* Search bar */}
          <View style={[styles.searchRow, isLight && { backgroundColor: th.bg, borderColor: th.border }]}>
            <Ionicons name="search-outline" size={15} color="#475569" style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.searchInput, isLight && { color: th.textPrimary }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Pesquisar por nome…"
              placeholderTextColor={isLight ? th.textMuted : '#334155'}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={16} color="#475569" />
              </TouchableOpacity>
            )}
          </View>

          {(() => {
            const q = searchQuery.trim().toLowerCase();
            const filtered = q
              ? monthEntries.filter((g: GratifiedEntry) => String(g?.name || '').toLowerCase().includes(q))
              : monthEntries;
            if (filtered.length === 0) {
              return (
                <View style={styles.emptyState}>
                  <Ionicons name="cash-outline" size={28} color="#1E293B" />
                  <Text style={[styles.emptyText, isLight && { color: th.textMuted }]}>
                    {q ? 'Nenhum resultado para esta pesquisa.' : 'Sem gratificados no mês selecionado.'}
                  </Text>
                </View>
              );
            }
            return filtered.map((g: GratifiedEntry, i: number) => (
              <View key={g.id} style={[styles.entryRow, isLight && { borderBottomColor: th.border }, i === filtered.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={styles.entryLeft}>
                  <Text style={[styles.entryName, isLight && { color: th.textPrimary }]}>{g.name || 'Gratificado'}</Text>
                  <View style={styles.entryMeta}>
                    <Ionicons name="calendar-outline" size={11} color="#475569" />
                    <Text style={[styles.entryMetaText, isLight && { color: th.textMuted }]}>{g.date}</Text>
                    {g.start_time && (
                      <>
                        <Ionicons name="time-outline" size={11} color="#475569" />
                        <Text style={[styles.entryMetaText, isLight && { color: th.textMuted }]}>{g.start_time}–{g.end_time}</Text>
                      </>
                    )}
                  </View>
                  {!!g.note && <Text style={[styles.entryNote, isLight && { color: th.textMuted }]}>{g.note}</Text>}
                </View>
                <View style={styles.entryValueWrap}>
                  <Text style={styles.entryValue}>{formatCurrency(Number(g.value || 0))}</Text>
                </View>
              </View>
            ));
          })()}
        </GlassCard>

        {/* Annual summary */}
        <GlassCard>
          <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Resumo anual</Text>
          <View style={styles.kpiRow}>
            <View style={styles.kpiBox}>
              <Ionicons name="list-outline" size={18} color="#94A3B8" style={{ marginBottom: 6 }} />
              <Text style={[styles.kpiLabel, isLight && { color: th.textMuted }]}>Qtd. anual</Text>
              <Text style={[styles.kpiValue, isLight && { color: th.textPrimary }]}>{hasYearData ? yearEntries.length : '—'}</Text>
            </View>
            <View style={[styles.kpiDivider, isLight && { backgroundColor: th.border }]} />
            <View style={styles.kpiBox}>
              <Ionicons name="trending-up-outline" size={18} color="#10B981" style={{ marginBottom: 6 }} />
              <Text style={[styles.kpiLabel, isLight && { color: th.textMuted }]}>Total anual</Text>
              <Text style={[styles.kpiValue, { color: '#10B981' }]}>{hasYearData ? formatCurrency(yearTotal) : '—'}</Text>
            </View>
          </View>

          {!!annualError && <View style={styles.annualNotice}>
            <Text accessibilityRole="alert" style={styles.annualError}>{annualError}</Text>
            <TouchableOpacity onPress={() => setYearAttempt((attempt) => attempt + 1)} accessibilityRole="button">
              <Text style={styles.retryText}>Tentar novamente</Text>
            </TouchableOpacity>
          </View>}
          <View style={{ marginTop: 16 }}>
            {!hasYearData ? (
              <Text style={[styles.emptyText, isLight && { color: th.textMuted }]}>
                {annualError ? 'Resumo anual indisponível.' : 'A carregar resumo anual…'}
              </Text>
            ) : byMonth.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="bar-chart-outline" size={24} color="#1E293B" />
                <Text style={[styles.emptyText, isLight && { color: th.textMuted }]}>Sem gratificados no ano selecionado.</Text>
              </View>
            ) : (
              byMonth.map((m, i) => {
                const pct = yearTotal > 0 ? Math.max((m.total / yearTotal) * 100, 2) : 2;
                return (
                  <View key={m.month} style={[styles.monthRow, isLight && { borderBottomColor: th.border }, i === byMonth.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={[styles.monthRowLabel, isLight && { color: th.textMuted }]}>{formatMonth(m.month)}</Text>
                    <View style={[styles.monthBarWrap, isLight && { backgroundColor: th.border }]}>
                      <View style={[styles.monthBar, { width: `${pct}%` as any }]} />
                    </View>
                    <Text style={styles.monthRowCount}>{m.count}×</Text>
                    <Text style={styles.monthRowTotal}>{formatCurrency(m.total)}</Text>
                  </View>
                );
              })
            )}
          </View>
        </GlassCard>

      </ScrollView>

      <GratifiedModal
        visible={showModal}
        onClose={() => setShowModal(false)}
        date={today}
        isHolidayOrWeekend={todayIsHolidayOrWeekend}
      />

      <FAB
        actions={[
          {
            icon: 'cash-outline',
            label: 'Novo Gratificado',
            color: '#10B981',
            onPress: () => setShowModal(true),
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  annualNotice: { marginTop: 12, gap: 8 },
  annualError: { color: '#EF4444', fontSize: 13 },
  retryText: { color: '#60A5FA', fontSize: 13, fontWeight: '500' },
  root: { flex: 1, backgroundColor: '#050816' },
  pageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 40 : 14,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
  },
  pageTitle: { fontSize: 24, fontWeight: '500', color: '#F1F5F9', letterSpacing: -0.3 },
  pageSubtitle: { fontSize: 12, color: '#475569', marginTop: 2 },
  totalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 0.5,
    borderColor: 'rgba(16, 185, 129, 0.2)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  totalPillText: { color: '#10B981', fontWeight: '500', fontSize: 13 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 120,
    gap: 12,
    maxWidth: 800,
    width: '100%',
    alignSelf: 'center',
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 14,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  xlsxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 0.5,
    borderColor: 'rgba(16,185,129,0.2)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  xlsxBtnText: { color: '#10B981', fontSize: 11, fontWeight: '500' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(5,8,22,0.5)',
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    color: '#F1F5F9',
    fontSize: 13,
    padding: 0,
    backgroundColor: 'transparent',
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    backgroundColor: 'rgba(5, 8, 22, 0.5)',
    borderRadius: 12,
    padding: 4,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: { color: '#F1F5F9', fontWeight: '500', fontSize: 15 },
  kpiRow: { flexDirection: 'row' },
  kpiBox: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  kpiDivider: { width: 1, backgroundColor: 'rgba(148,163,184,0.18)', marginVertical: 4 },
  kpiLabel: { color: '#475569', fontSize: 11, marginBottom: 4, textAlign: 'center' },
  kpiValue: { fontSize: 22, fontWeight: '500', color: '#F1F5F9', textAlign: 'center' },
  emptyState: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  emptyText: { color: '#334155', fontSize: 13 },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
    gap: 12,
  },
  entryLeft: { flex: 1 },
  entryName: { color: '#E2E8F0', fontWeight: '500', fontSize: 14, marginBottom: 4 },
  entryMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  entryMetaText: { color: '#475569', fontSize: 11 },
  entryNote: { color: '#475569', fontSize: 11, marginTop: 3, fontStyle: 'italic' },
  entryValueWrap: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  entryValue: { color: '#10B981', fontWeight: '500', fontSize: 14 },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
    gap: 8,
  },
  monthRowLabel: { color: '#94A3B8', fontSize: 12, width: 88 },
  monthBarWrap: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(148,163,184,0.18)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  monthBar: { height: 4, backgroundColor: '#10B981', borderRadius: 2, minWidth: 4 },
  monthRowCount: { color: '#475569', fontSize: 12, width: 28, textAlign: 'right' },
  monthRowTotal: { color: '#10B981', fontWeight: '500', fontSize: 13, width: 88, textAlign: 'right' },
});
