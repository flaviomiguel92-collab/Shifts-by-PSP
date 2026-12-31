import React, { useMemo } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ScrollView,
  Platform, TouchableOpacity, Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { BarChart, LineChart, PieChart } from 'react-native-gifted-charts';
import { useDataStore } from '../../src/store/dataStore';
import { formatCurrency, formatMonth, resolveShiftColor } from '../../src/utils/helpers';
import { StatCard, StatCardRow } from '../../src/components/ui/StatCard';
import { SectionHeader } from '../../src/components/ui/SectionHeader';
import { COLORS } from '../../src/theme/colors';
import { useTheme } from '../../src/theme/themes';

const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CHART_W = Math.min(Dimensions.get('window').width - 64, 740);

function shiftDurationMins(st: any): number {
  const start = String(st?.start_time || '');
  const end = String(st?.end_time || '');
  if (!start || !end) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const startMins = sh * 60 + (sm || 0);
  let endMins = eh * 60 + (em || 0);
  if (endMins <= startMins) endMins += 1440;
  return endMins - startMins;
}

function GlassCard({ children, style }: any) {
  const th = useTheme();
  const isLight = !th.isDark;
  return <View style={[styles.card, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong, shadowOpacity: 0.08 }, style]}>{children}</View>;
}

export default function StatsScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const { gratifiedEntries, shifts, shiftTypes, currentMonth, setCurrentMonth, compensatories, hourBankEntries } = useDataStore() as any;

  const statsYear = currentMonth.slice(0, 4);

  const handleYearChange = (delta: number) => {
    const newYear = String(parseInt(statsYear) + delta);
    const mm = currentMonth.slice(5, 7);
    setCurrentMonth(`${newYear}-${mm}`);
  };

  const handleMonthTap = (monthIndex: number) => {
    setCurrentMonth(`${statsYear}-${String(monthIndex + 1).padStart(2, '0')}`);
  };

  // ── Gratificados ─────────────────────────────────────────────
  const yearGrats = useMemo(() =>
    (gratifiedEntries || []).filter((g: any) => String(g.date || '').startsWith(statsYear)),
    [gratifiedEntries, statsYear]);

  const yearlyTotal = useMemo(() =>
    yearGrats.reduce((sum: number, g: any) => sum + (g.value || 0), 0),
    [yearGrats]);

  const monthlyMap = useMemo(() => {
    const map: Record<string, number> = {};
    yearGrats.forEach((g: any) => {
      const month = String(g.date || '').slice(0, 7);
      if (!month) return;
      if (!map[month]) map[month] = 0;
      map[month] += g.value || 0;
    });
    return map;
  }, [yearGrats]);

  const chartData = Object.entries(monthlyMap).map(([month, total]) => ({
    value: total as number,
    label: month.slice(5, 7),
    frontColor: '#3B82F6',
    gradientColor: '#1D4ED8',
  }));

  const selectedMonthItems = useMemo(() =>
    (gratifiedEntries || [])
      .filter((g: any) => String(g.date || '').startsWith(currentMonth))
      .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || ''))),
    [gratifiedEntries, currentMonth]);

  const totalSelectedMonth = useMemo(() =>
    selectedMonthItems.reduce((sum: number, g: any) => sum + (g.value || 0), 0),
    [selectedMonthItems]);

  const avgMonth = yearGrats.length > 0
    ? yearlyTotal / Math.max(Object.keys(monthlyMap).length, 1)
    : 0;

  // ── Year comparison data ──────────────────────────────────────
  const prevYear = useMemo(() => String(parseInt(statsYear) - 1), [statsYear]);

  const prevYearMonthlyMap = useMemo(() => {
    const map: Record<string, number> = {};
    (gratifiedEntries || [])
      .filter((g: any) => String(g.date || '').startsWith(prevYear))
      .forEach((g: any) => {
        const monthKey = String(g.date || '').slice(5, 7);
        if (!monthKey) return;
        map[monthKey] = (map[monthKey] || 0) + (g.value || 0);
      });
    return map;
  }, [gratifiedEntries, prevYear]);

  const areaChartData = useMemo(() =>
    MONTHS_SHORT.map((label, i) => {
      const key = `${statsYear}-${String(i + 1).padStart(2, '0')}`;
      return { value: monthlyMap[key] || 0, label };
    }),
    [statsYear, monthlyMap]);

  const prevAreaChartData = useMemo(() =>
    MONTHS_SHORT.map((_, i) => {
      const key = String(i + 1).padStart(2, '0');
      return { value: prevYearMonthlyMap[key] || 0 };
    }),
    [prevYearMonthlyMap]);

  const hasAreaData = areaChartData.some(d => d.value > 0);
  const hasPrevData = prevAreaChartData.some(d => d.value > 0);
  const areaMaxValue = Math.max(
    ...areaChartData.map(d => d.value),
    ...(hasPrevData ? prevAreaChartData.map(d => d.value) : [0]),
    100,
  );

  // ── Shift KPIs ───────────────────────────────────────────────
  const yearShifts = useMemo(() =>
    (shifts || []).filter((s: any) => String(s.date || '').startsWith(statsYear)),
    [shifts, statsYear]);

  const monthShifts = useMemo(() =>
    (shifts || []).filter((s: any) => String(s.date || '').startsWith(currentMonth)),
    [shifts, currentMonth]);

  const nightShiftNames = useMemo(() => {
    const names = new Set<string>();
    (shiftTypes || []).forEach((st: any) => {
      const name = String(st.name || '').toLowerCase();
      const start = String(st.start_time || st.startTime || '');
      if (name.includes('noit') || name.includes('night') || name.includes('24h')) {
        names.add(st.name);
      } else if (start >= '18:00' || start < '06:00') {
        if (start) names.add(st.name);
      }
    });
    return names;
  }, [shiftTypes]);

  const nightShiftsMonth = useMemo(() =>
    monthShifts.filter((s: any) => nightShiftNames.has(s.shift_type)).length,
    [monthShifts, nightShiftNames]);

  const offNames = useMemo(() => {
    const names = new Set<string>();
    (shiftTypes || []).forEach((st: any) => {
      const name = String(st.name || '').toLowerCase();
      if (name.includes('folga') || name.includes('off') || name.includes('descanso') || st.is_working === false) {
        names.add(st.name);
      }
    });
    return names;
  }, [shiftTypes]);

  const daysOffMonth = useMemo(() =>
    monthShifts.filter((s: any) => offNames.has(s.shift_type)).length,
    [monthShifts, offNames]);


  const totalHoursMonth = useMemo(() => {
    let total = 0;
    monthShifts.forEach((s: any) => {
      const st = (shiftTypes || []).find((t: any) => t.name === s.shift_type);
      total += shiftDurationMins(st) / 60;
    });
    return Math.round(total);
  }, [monthShifts, shiftTypes]);

  const gratifiedHoursMonth = useMemo(() => {
    let total = 0;
    selectedMonthItems.forEach((g: any) => { total += shiftDurationMins(g) / 60; });
    return Math.round(total);
  }, [selectedMonthItems]);

  // ── Compensatórias & Banco de Horas KPIs ─────────────────────
  const monthCompensatories = useMemo(() =>
    (compensatories || []).filter((c: any) => String(c.date || '').startsWith(currentMonth)),
    [compensatories, currentMonth]);

  const compFullDates = useMemo(() => {
    const dates = new Set<string>();
    monthCompensatories.forEach((c: any) => { if (c.is_full) dates.add(c.date); });
    return dates;
  }, [monthCompensatories]);

  const compCount = monthCompensatories.length;
  const compMinutesUsed = useMemo(() =>
    monthCompensatories.reduce((sum: number, c: any) => sum + (c.minutes || 0), 0),
    [monthCompensatories]);

  const monthHBEntries = useMemo(() =>
    (hourBankEntries || []).filter((e: any) => String(e.date || '').startsWith(currentMonth)),
    [hourBankEntries, currentMonth]);

  const hbCreditMinutes = useMemo(() =>
    monthHBEntries
      .filter((e: any) => e.movement_type === 'credit' || e.movement_type === 'initial_balance' || e.movement_type === 'correction')
      .reduce((sum: number, e: any) => sum + Math.max(e.minutes || 0, 0), 0),
    [monthHBEntries]);

  const shiftTypeBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    monthShifts.forEach((s: any) => {
      const name = String(s.shift_type || '');
      map.set(name, (map.get(name) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => {
        const st = (shiftTypes || []).find((t: any) => t.name === name);
        return { name, count, color: resolveShiftColor(name, st?.color) };
      })
      .sort((a, b) => b.count - a.count);
  }, [monthShifts, shiftTypes]);

  const donutData = useMemo(() =>
    shiftTypeBreakdown.filter(item => item.count > 0).map(item => ({
      value: item.count,
      color: item.color,
      text: '',
    })),
    [shiftTypeBreakdown]);

  // ── Hours comparison (service vs gratificados) ────────────────
  const hoursComparisonData = useMemo(() => {
    const normalByMonth: Record<string, number> = {};
    const gratByMonth: Record<string, number> = {};
    yearShifts.forEach((s: any) => {
      if (offNames.has(s.shift_type)) return;
      const month = String(s.date || '').slice(0, 7);
      const st = (shiftTypes || []).find((t: any) => t.name === s.shift_type);
      normalByMonth[month] = (normalByMonth[month] || 0) + shiftDurationMins(st) / 60;
    });
    yearGrats.forEach((g: any) => {
      const month = String(g.date || '').slice(0, 7);
      gratByMonth[month] = (gratByMonth[month] || 0) + shiftDurationMins(g) / 60;
    });
    return MONTHS_SHORT.map((label, i) => {
      const key = `${statsYear}-${String(i + 1).padStart(2, '0')}`;
      return {
        stacks: [
          { value: Math.round(normalByMonth[key] || 0), color: '#3B82F6' },
          { value: Math.round(gratByMonth[key] || 0), color: '#10B981' },
        ],
        label,
      };
    });
  }, [yearShifts, yearGrats, shiftTypes, offNames, statsYear]);

  const hasHoursData = hoursComparisonData.some(d => d.stacks[0].value > 0 || d.stacks[1].value > 0);
  const hoursMaxValue = Math.max(
    ...hoursComparisonData.map(d => d.stacks[0].value + d.stacks[1].value), 10,
  );

  // ── Yearly heatmap ────────────────────────────────────────────
  const heatmapData = useMemo(() => {
    const shiftMap = new Map<string, string>();
    yearShifts.forEach((s: any) => {
      const st = (shiftTypes || []).find((t: any) => t.name === s.shift_type);
      shiftMap.set(s.date, resolveShiftColor(s.shift_type, st?.color));
    });
    const months: { monthStr: string; cells: (string | null)[] }[] = [];
    for (let m = 1; m <= 12; m++) {
      const monthStr = `${statsYear}-${String(m).padStart(2, '0')}`;
      const daysInMonth = new Date(parseInt(statsYear), m, 0).getDate();
      const firstDayOfWeek = new Date(`${monthStr}-01T12:00:00`).getDay();
      const cells: (string | null)[] = [];
      for (let pad = 0; pad < firstDayOfWeek; pad++) cells.push(null);
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${monthStr}-${String(d).padStart(2, '0')}`;
        cells.push(shiftMap.get(dateStr) ?? '');
      }
      months.push({ monthStr, cells });
    }
    return months;
  }, [yearShifts, shiftTypes, statsYear]);

  const MONTH_ABBR: Record<string, string> = {
    '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr',
    '05': 'Mai', '06': 'Jun', '07': 'Jul', '08': 'Ago',
    '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez',
  };

  const consecutiveWorkingDays = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const workDates = new Set<string>();
    monthShifts.forEach((s: any) => {
      if (!offNames.has(s.shift_type) && s.date <= today) workDates.add(s.date);
    });
    selectedMonthItems.forEach((g: any) => {
      if (g.date && g.date <= today) workDates.add(g.date);
    });
    const sorted = Array.from(workDates).sort();
    if (sorted.length === 0) return 0;
    let maxStreak = 1;
    let streak = 1;
    for (let i = 1; i < sorted.length; i++) {
      const prev = new Date(sorted[i - 1] + 'T12:00:00');
      const curr = new Date(sorted[i] + 'T12:00:00');
      if ((curr.getTime() - prev.getTime()) / 86400000 === 1) {
        streak++;
        if (streak > maxStreak) maxStreak = streak;
      } else {
        streak = 1;
      }
    }
    return maxStreak;
  }, [monthShifts, selectedMonthItems, offNames]);

  const lineSpacing = Math.floor(CHART_W / 13);

  return (
    <SafeAreaView style={[styles.root, isLight && { backgroundColor: th.bg }]}>
      <View style={[styles.pageHeader, isLight && { borderBottomColor: th.border }]}>
        <View>
          <Text style={[styles.pageTitle, isLight && { color: th.textPrimary }]}>Painel</Text>
          <Text style={[styles.pageSubtitle, isLight && { color: th.textMuted }]}>Estatísticas · {formatMonth(currentMonth)}</Text>
        </View>
        <View style={[styles.yearNav, isLight && { backgroundColor: th.bgAlt, borderColor: th.border }]}>
          <TouchableOpacity onPress={() => handleYearChange(-1)} hitSlop={8}>
            <Ionicons name="chevron-back" size={16} color="#60A5FA" />
          </TouchableOpacity>
          <Text style={[styles.yearNavText, isLight && { color: th.textPrimary }]}>{statsYear}</Text>
          <TouchableOpacity onPress={() => handleYearChange(1)} hitSlop={8}>
            <Ionicons name="chevron-forward" size={16} color="#60A5FA" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Month selector pills */}
        <View style={styles.monthPills}>
          {MONTHS_SHORT.map((label, i) => {
            const isActive = currentMonth === `${statsYear}-${String(i + 1).padStart(2, '0')}`;
            return (
              <TouchableOpacity
                key={label}
                style={[
                  styles.monthPill,
                  isLight && { backgroundColor: th.bgAlt, borderColor: th.border },
                  isActive && styles.monthPillActive,
                ]}
                onPress={() => handleMonthTap(i)}
              >
                <Text style={[
                  styles.monthPillText,
                  isLight && { color: th.textMuted },
                  isActive && styles.monthPillTextActive,
                ]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Hero total card */}
        <LinearGradient
          colors={['#0F2850', '#1D4ED8', '#3B82F6']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroGlow} />
          <Text style={styles.heroLabel}>Total Anual (Gratificados)</Text>
          <Text style={styles.heroValue}>{formatCurrency(yearlyTotal)}</Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatVal}>{yearGrats.length}</Text>
              <Text style={styles.heroStatLabel}>Entradas</Text>
            </View>
            <View style={styles.heroStatDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatVal}>{formatCurrency(avgMonth)}</Text>
              <Text style={styles.heroStatLabel}>Média/mês</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Monthly KPI cards — 3 rows of 2 */}
        <SectionHeader
          title={`Resumo de ${formatMonth(currentMonth)}`}
          style={{ paddingHorizontal: 4 }}
        />
        <StatCardRow>
          <StatCard label="Turnos este mês" value={monthShifts.length} icon="calendar-outline" color={COLORS.primary} size="sm" />
          <StatCard label="Noites" value={nightShiftsMonth} icon="moon-outline" color={COLORS.secondary} size="sm" />
        </StatCardRow>
        <StatCardRow style={{ marginTop: 10 }}>
          <StatCard label="Folgas" value={daysOffMonth} icon="bed-outline" color={COLORS.textTertiary} size="sm" />
          <StatCard label="Dias consecutivos" value={consecutiveWorkingDays} icon="flame-outline" color={COLORS.warning} size="sm" />
        </StatCardRow>
        <StatCardRow style={{ marginTop: 10 }}>
          <StatCard label="Horas de serviço" value={`${totalHoursMonth}h`} icon="time-outline" color={COLORS.success} size="sm" />
          <StatCard label="Horas gratificados" value={`${gratifiedHoursMonth}h`} icon="cash-outline" color="#3B82F6" size="sm" />
        </StatCardRow>
        <StatCardRow style={{ marginTop: 10 }}>
          <StatCard label="Compensatórias" value={compCount} icon="swap-horizontal-outline" color="#8B5CF6" size="sm" />
          <StatCard label="B.Horas crédito" value={`${Math.floor(hbCreditMinutes / 60)}h${hbCreditMinutes % 60 ? String(hbCreditMinutes % 60).padStart(2, '0') : ''}`} icon="hourglass-outline" color="#14B8A6" size="sm" />
        </StatCardRow>
        <StatCardRow style={{ marginTop: 10 }}>
          <StatCard label="B.Horas utilizado" value={`${Math.floor(compMinutesUsed / 60)}h${compMinutesUsed % 60 ? String(compMinutesUsed % 60).padStart(2, '0') : ''}`} icon="log-out-outline" color="#F59E0B" size="sm" />
          <StatCard label="Comp. integrais" value={compFullDates.size} icon="today-outline" color="#EC4899" size="sm" />
        </StatCardRow>

        {/* Donut chart — shift type distribution */}
        {donutData.length > 0 && (
          <GlassCard>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Distribuição · {formatMonth(currentMonth)}</Text>
            <View style={styles.donutRow}>
              <PieChart
                donut
                data={donutData}
                radius={68}
                innerRadius={44}
                centerLabelComponent={() => (
                  <View style={styles.donutCenter}>
                    <View style={{
                      backgroundColor: isLight ? th.border : 'rgba(5, 8, 22, 0.85)',
                      borderRadius: 30,
                      width: 60,
                      height: 60,
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}>
                      <Text style={[styles.donutCenterValue, { color: isLight ? th.textPrimary : '#FFFFFF', lineHeight: 22 }]}>{monthShifts.length}</Text>
                      <Text style={[styles.donutCenterLabel, isLight && { color: th.textMuted }]}>dias</Text>
                    </View>
                  </View>
                )}
              />
              <View style={styles.donutLegend}>
                {shiftTypeBreakdown.map(item => (
                  <View key={item.name} style={styles.donutLegendItem}>
                    <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                    <Text style={[styles.legendName, isLight && { color: th.textPrimary }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={[styles.legendCount, isLight && { color: th.textMuted }]}>{item.count}×</Text>
                  </View>
                ))}
              </View>
            </View>
          </GlassCard>
        )}

        {/* Hours comparison — service vs gratificados */}
        {hasHoursData && (
          <GlassCard>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Horas: Serviço vs Gratificados · {statsYear}</Text>
            <View style={styles.chartLegendRow}>
              <View style={[styles.chartLegendDot, { backgroundColor: '#3B82F6' }]} />
              <Text style={[styles.chartLegendText, isLight && { color: th.textMuted }]}>Serviço</Text>
              <View style={[styles.chartLegendDot, { backgroundColor: '#10B981' }]} />
              <Text style={[styles.chartLegendText, isLight && { color: th.textMuted }]}>Gratificados</Text>
            </View>
            <BarChart
              stackData={hoursComparisonData}
              barWidth={20}
              spacing={14}
              roundedTop
              xAxisThickness={0}
              yAxisThickness={0}
              noOfSections={4}
              maxValue={hoursMaxValue}
              isAnimated
              barBorderRadius={4}
              hideRules
              yAxisTextStyle={{ color: '#475569', fontSize: 10 }}
              xAxisLabelTextStyle={{ color: '#475569', fontSize: 9 }}
            />
          </GlassCard>
        )}

        {/* Shift type breakdown — horizontal bars */}
        {shiftTypeBreakdown.length > 0 && (
          <GlassCard>
            <SectionHeader title="Turnos do mês por tipo" />
            {shiftTypeBreakdown.map((item, i) => {
              const pct = monthShifts.length > 0 ? (item.count / monthShifts.length) * 100 : 0;
              return (
                <View key={item.name} style={[styles.tableRow, i === shiftTypeBreakdown.length - 1 && { borderBottomWidth: 0 }, isLight && { borderBottomColor: th.border }]}>
                  <View style={[styles.typeDot, { backgroundColor: item.color }]} />
                  <Text style={[styles.tableMonth, isLight && { color: th.textPrimary }]}>{item.name}</Text>
                  <View style={[styles.tableBarWrap, isLight && { backgroundColor: th.border }]}>
                    <View style={[styles.tableBar, { width: `${Math.max(pct, 2)}%` as any, backgroundColor: item.color }]} />
                  </View>
                  <Text style={styles.tableValue}>{item.count}×</Text>
                </View>
              );
            })}
          </GlassCard>
        )}

        {/* Area chart — monthly gratificados evolution */}
        {hasAreaData && (
          <GlassCard>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Evolução mensal · {statsYear}</Text>
            {hasPrevData && (
              <View style={styles.chartLegendRow}>
                <View style={[styles.chartLegendDot, { backgroundColor: '#3B82F6' }]} />
                <Text style={[styles.chartLegendText, isLight && { color: th.textMuted }]}>{statsYear}</Text>
                <View style={[styles.chartLegendDot, { backgroundColor: '#8B5CF6' }]} />
                <Text style={[styles.chartLegendText, isLight && { color: th.textMuted }]}>{prevYear}</Text>
              </View>
            )}
            <LineChart
              areaChart
              data={areaChartData}
              data2={hasPrevData ? prevAreaChartData : undefined}
              width={CHART_W}
              height={140}
              spacing={lineSpacing}
              initialSpacing={8}
              color1="#3B82F6"
              color2="#8B5CF6"
              startFillColor="rgba(59,130,246,0.28)"
              endFillColor="rgba(59,130,246,0.02)"
              startFillColor2="rgba(139,92,246,0.18)"
              endFillColor2="rgba(139,92,246,0.01)"
              dataPointsColor1="#3B82F6"
              dataPointsColor2="#8B5CF6"
              dataPointsRadius={3}
              curved
              noOfSections={3}
              maxValue={areaMaxValue}
              xAxisThickness={0}
              yAxisThickness={0}
              yAxisTextStyle={{ color: '#475569', fontSize: 9 }}
              xAxisLabelTextStyle={{ color: '#475569', fontSize: 9 }}
              hideRules
              isAnimated
            />
          </GlassCard>
        )}

        {/* Yearly comparison — two-line chart */}
        {hasAreaData && hasPrevData && (
          <GlassCard>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Comparação anual</Text>
            <View style={styles.chartLegendRow}>
              <View style={[styles.chartLegendDot, { backgroundColor: '#3B82F6' }]} />
              <Text style={styles.chartLegendText}>{statsYear}</Text>
              <View style={[styles.chartLegendDot, { backgroundColor: '#8B5CF6', borderStyle: 'dashed' }]} />
              <Text style={styles.chartLegendText}>{prevYear}</Text>
            </View>
            <LineChart
              data={areaChartData}
              data2={prevAreaChartData}
              width={CHART_W}
              height={130}
              spacing={lineSpacing}
              initialSpacing={8}
              color1="#3B82F6"
              color2="#8B5CF6"
              dataPointsColor1="#3B82F6"
              dataPointsColor2="#8B5CF6"
              dataPointsRadius={3}
              curved
              noOfSections={3}
              maxValue={areaMaxValue}
              xAxisThickness={0}
              yAxisThickness={0}
              yAxisTextStyle={{ color: '#475569', fontSize: 9 }}
              xAxisLabelTextStyle={{ color: '#475569', fontSize: 9 }}
              hideRules
              isAnimated
            />
          </GlassCard>
        )}

        {/* Yearly heatmap */}
        <GlassCard>
          <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Calendário anual de turnos · {statsYear}</Text>
          <View style={styles.heatmapGrid}>
            {heatmapData.map((month) => (
              <View key={month.monthStr} style={styles.heatmapMonth}>
                <Text style={[styles.heatmapMonthLabel, isLight && { color: th.textMuted }]}>{MONTH_ABBR[month.monthStr.slice(5, 7)]}</Text>
                <View style={styles.heatmapDayGrid}>
                  {month.cells.map((color, i) => (
                    <View
                      key={i}
                      style={[
                        styles.heatmapDay,
                        color === null
                          ? { backgroundColor: 'transparent' }
                          : color
                          ? { backgroundColor: color, opacity: 0.85 }
                          : { backgroundColor: 'rgba(148,163,184,0.18)' },
                      ]}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        </GlassCard>

        {/* Bar chart — gratificados by month */}
        {chartData.length > 0 && (
          <GlassCard>
            <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Gratificados por mês</Text>
            <BarChart
              data={chartData}
              barWidth={26}
              spacing={14}
              roundedTop
              xAxisThickness={0}
              yAxisThickness={0}
              noOfSections={4}
              maxValue={Math.max(...chartData.map((d) => d.value), 100)}
              isAnimated
              barBorderRadius={6}
              hideRules
              yAxisTextStyle={{ color: '#475569', fontSize: 10 }}
              xAxisLabelTextStyle={{ color: '#475569', fontSize: 10 }}
              renderTooltip={(item: any) => (
                <View style={styles.tooltip}>
                  <Text style={styles.tooltipText}>{formatCurrency(item.value)}</Text>
                </View>
              )}
            />
          </GlassCard>
        )}

        {/* Monthly breakdown table */}
        <GlassCard>
          <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Breakdown mensal</Text>
          {Object.entries(monthlyMap).length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="bar-chart-outline" size={28} color="#1E293B" />
              <Text style={[styles.emptyText, isLight && { color: th.textSecondary }]}>Sem dados anuais.</Text>
            </View>
          ) : (
            Object.entries(monthlyMap)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([month, total], i, arr) => {
                const max = Math.max(...Object.values(monthlyMap) as number[]);
                const pct = max > 0 ? Math.max(((total as number) / max) * 100, 2) : 2;
                return (
                  <View key={month} style={[styles.tableRow, i === arr.length - 1 && { borderBottomWidth: 0 }, isLight && { borderBottomColor: th.border }]}>
                    <Text style={[styles.tableMonth, isLight && { color: th.textPrimary }]}>{formatMonth(month)}</Text>
                    <View style={[styles.tableBarWrap, isLight && { backgroundColor: th.border }]}>
                      <View style={[styles.tableBar, { width: `${pct}%` as any }]} />
                    </View>
                    <Text style={styles.tableValue}>{formatCurrency(total as number)}</Text>
                  </View>
                );
              })
          )}
        </GlassCard>

        {/* Month detail */}
        <GlassCard>
          <Text style={[styles.cardTitle, isLight && { color: th.textPrimary }]}>Detalhe do mês</Text>
          <View style={[styles.monthNav, isLight && { backgroundColor: th.bgAlt, borderWidth: 0.5, borderColor: th.border }]}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                const [y, m] = currentMonth.split('-').map(Number);
                const d = new Date(y, m - 2, 1);
                setCurrentMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
              }}
            >
              <Ionicons name="chevron-back" size={18} color="#60A5FA" />
            </TouchableOpacity>
            <Text style={[styles.monthLabel, isLight && { color: th.textPrimary }]}>{formatMonth(currentMonth)}</Text>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                const [y, m] = currentMonth.split('-').map(Number);
                const d = new Date(y, m, 1);
                setCurrentMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
              }}
            >
              <Ionicons name="chevron-forward" size={18} color="#60A5FA" />
            </TouchableOpacity>
          </View>

          <View style={[styles.monthTotalRow, isLight && { borderBottomColor: th.border }]}>
            <Ionicons name="cash-outline" size={16} color="#10B981" />
            <Text style={[styles.monthTotalLabel, isLight && { color: th.textSecondary }]}>Total</Text>
            <Text style={styles.monthTotalValue}>{formatCurrency(totalSelectedMonth)}</Text>
          </View>

          {selectedMonthItems.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={[styles.emptyText, isLight && { color: th.textSecondary }]}>Sem gratificados neste mês.</Text>
            </View>
          ) : (
            selectedMonthItems.map((g: any, i: number) => (
              <View key={g.id} style={[styles.tableRow, i === selectedMonthItems.length - 1 && { borderBottomWidth: 0 }, isLight && { borderBottomColor: th.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.entryName, isLight && { color: th.textPrimary }]}>{g.name}</Text>
                  <Text style={[styles.entryMeta, isLight && { color: th.textMuted }]}>{g.date} · {g.start_time}–{g.end_time}</Text>
                </View>
                <Text style={styles.entryValue}>{formatCurrency(Number(g.value || 0))}</Text>
              </View>
            ))
          )}
        </GlassCard>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  yearNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(5, 8, 22, 0.5)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.18)',
  },
  yearNavText: { color: '#F1F5F9', fontWeight: '500', fontSize: 14 },
  monthPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  monthPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(148,163,184,0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.18)',
  },
  monthPillActive: {
    backgroundColor: 'rgba(59,130,246,0.2)',
    borderColor: '#3B82F6',
  },
  monthPillText: { color: '#94A3B8', fontSize: 11, fontWeight: '500' },
  monthPillTextActive: { color: '#60A5FA' },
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
  heroCard: {
    borderRadius: 20,
    padding: 22,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 12,
  },
  heroGlow: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(148,163,184,0.18)',
    right: -60,
    top: -60,
  },
  heroLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, letterSpacing: 0.5, marginBottom: 6 },
  heroValue: { color: '#fff', fontSize: 36, fontWeight: '500', letterSpacing: -1, marginBottom: 18 },
  heroStats: { flexDirection: 'row', alignItems: 'center' },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatVal: { color: '#fff', fontWeight: '500', fontSize: 16 },
  heroStatLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 2 },
  heroStatDivider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.15)', marginHorizontal: 12 },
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
  cardTitle: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 14,
  },
  // Donut chart
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  donutCenter: { alignItems: 'center' },
  donutCenterValue: { color: '#F1F5F9', fontWeight: '500', fontSize: 20 },
  donutCenterLabel: { color: '#475569', fontSize: 10 },
  donutLegend: { flex: 1, gap: 10 },
  donutLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  legendName: { flex: 1, color: '#94A3B8', fontSize: 12 },
  legendCount: { color: '#475569', fontSize: 12, fontWeight: '500' },
  // Line/area chart legend
  chartLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  chartLegendDot: { width: 8, height: 8, borderRadius: 4 },
  chartLegendText: { color: '#475569', fontSize: 11, marginRight: 10 },
  // Tooltip
  tooltip: {
    backgroundColor: '#0B1120',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 0.5,
    borderColor: 'rgba(59,130,246,0.3)',
  },
  tooltipText: { color: '#60A5FA', fontSize: 10, fontWeight: '500' },
  // Table rows
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
    gap: 10,
  },
  tableMonth: { color: '#94A3B8', fontSize: 12, width: 88 },
  tableBarWrap: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(148,163,184,0.18)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  tableBar: { height: 4, backgroundColor: '#3B82F6', borderRadius: 2, minWidth: 4 },
  tableValue: { color: '#10B981', fontWeight: '500', fontSize: 13, width: 90, textAlign: 'right' },
  typeDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  // Month nav
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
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
  monthTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.22)',
  },
  monthTotalLabel: { color: '#94A3B8', fontSize: 13, flex: 1 },
  monthTotalValue: { color: '#10B981', fontWeight: '500', fontSize: 16 },
  emptyState: { alignItems: 'center', paddingVertical: 20, gap: 8 },
  emptyText: { color: '#334155', fontSize: 13 },
  entryName: { color: '#E2E8F0', fontWeight: '500', fontSize: 14 },
  entryMeta: { color: '#475569', fontSize: 11, marginTop: 2 },
  entryValue: { color: '#10B981', fontWeight: '500', fontSize: 14 },
  // Heatmap
  heatmapGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  heatmapMonth: { width: '46%' },
  heatmapMonthLabel: {
    color: '#475569',
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  heatmapDayGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  heatmapDay: { width: 12, height: 12, borderRadius: 2 },
});
