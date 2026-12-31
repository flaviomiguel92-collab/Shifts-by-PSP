import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { dateToString } from '../../utils/helpers';
import { Holiday } from '../../utils/holidays';
import { Shift, CalendarEvent, Note, Compensatory, HourBankEntry } from '../../types';
import { GratifiedEntry } from '../../store/dataStore';
import { getThemeColors } from '../../theme/themes';

interface CalendarGridProps {
  weeks: (Date | null)[][];
  isGridTheme: boolean;
  isLight: boolean;
  t: ReturnType<typeof getThemeColors>;
  today: string;
  holidaysMap: Map<string, Holiday>;
  gratifiedByDateMap: Map<string, GratifiedEntry[]>;
  eventsByDateMap: Map<string, CalendarEvent[]>;
  notesByDateMap: Map<string, Note[]>;
  compensatoriesByDateMap: Map<string, Compensatory[]>;
  hourBankByDateMap: Map<string, HourBankEntry[]>;
  editMode: string;
  selectedDates: Set<string>;
  cycleStartDate: string | null;
  loading: boolean;
  getShiftForDay: (dateStr: string) => Shift | undefined;
  getShiftDisplayColor: (shiftType: string) => string;
  getShiftDisplayName: (shiftType: string) => string;
  isInCycleRange: (dateStr: string) => boolean;
  onDayPress: (dateStr: string, pageX: number, pageY: number) => void;
  onDayLongPress: (dateStr: string) => void;
}

export function CalendarGrid({
  weeks, isGridTheme, isLight, t, today, holidaysMap,
  gratifiedByDateMap, eventsByDateMap, notesByDateMap, compensatoriesByDateMap, hourBankByDateMap, editMode, selectedDates,
  cycleStartDate, loading, getShiftForDay, getShiftDisplayColor,
  getShiftDisplayName, isInCycleRange, onDayPress, onDayLongPress,
}: CalendarGridProps) {
  return (
    <View style={[styles.daysGrid, loading && { opacity: 0 }]}>
      {weeks.map((week, wi) => (
        <View key={wi} style={styles.weekRow}>
          {week.map((day, di) => {
            if (!day) {
              return (
                <View
                  key={`empty-${wi}-${di}`}
                  style={isGridTheme ? styles.gridDayCellEmpty : styles.dayCell}
                />
              );
            }

            const dateStr = dateToString(day);
            const shift = getShiftForDay(dateStr);
            const isToday = dateStr === today;
            const holiday = holidaysMap.get(dateStr);
            const dayGratifiedEntries = gratifiedByDateMap.get(dateStr) || [];
            const hasGratification = dayGratifiedEntries.length > 0;
            const gratifiedCount = dayGratifiedEntries.length;
            const hasEvent = (eventsByDateMap.get(dateStr) || []).length > 0;
            const hasNote = (notesByDateMap.get(dateStr) || []).length > 0;
            const hasComp = (compensatoriesByDateMap.get(dateStr) || []).length > 0;
            const compFull = hasComp && (compensatoriesByDateMap.get(dateStr) || [])[0]?.is_full;
            const hasHourBank = (hourBankByDateMap.get(dateStr) || []).filter(e => e.minutes > 0).length > 0;
            const isCycleStart = cycleStartDate === dateStr;
            const inCycleRange = isInCycleRange(dateStr);
            const isMultiSelected = editMode === 'multi_select' && selectedDates.has(dateStr);

            if (isGridTheme) {
              const shiftColor = compFull ? '#A78BFA' : (shift ? getShiftDisplayColor(shift.shift_type) : null);
              const numColor = isToday
                ? '#FFFFFF'
                : shiftColor || (holiday ? '#EF4444' : (isLight ? t.textPrimary : '#E2E8F0'));
              return (
                <TouchableOpacity
                  key={dateStr}
                  style={[
                    styles.gridDayCell,
                    isLight && { backgroundColor: t.bgAlt, borderColor: t.border },
                    shiftColor && !isMultiSelected && {
                      borderColor: shiftColor + '66',
                      backgroundColor: shiftColor + (isLight ? '1F' : '14'),
                    },
                    isToday && styles.gridTodayCell,
                    isMultiSelected && styles.multiSelectedCell,
                    isCycleStart && styles.cycleStartCell,
                    inCycleRange && styles.inCycleRangeCell,
                    editMode !== 'none' && styles.selectableCell,
                  ]}
                  onPress={(e) => {
                    const { pageX, pageY } = e.nativeEvent;
                    onDayPress(dateStr, pageX, pageY);
                  }}
                  onLongPress={() => onDayLongPress(dateStr)}
                  delayLongPress={350}
                >
                  <View style={[styles.gridDayNumWrap, isToday && styles.todayNumWrap]}>
                    <Text style={[styles.gridDayNum, { color: numColor }, isToday && styles.todayNumText]}>
                      {format(day, 'd')}
                    </Text>
                  </View>

                  {isMultiSelected ? (
                    <View style={styles.multiCheckWrap}>
                      <Ionicons name="checkmark-circle" size={16} color="#3B82F6" />
                    </View>
                  ) : (
                    <>
                      {hasGratification && (
                        <View style={styles.gratifiedChip}>
                          <Text style={styles.gratifiedChipText}>
                            {gratifiedCount > 1 ? `€${gratifiedCount}` : '€'}
                          </Text>
                        </View>
                      )}
                      {compFull ? (
                        <View style={styles.gridBody}>
                          <Text style={[styles.gridShiftLabel, { color: '#A78BFA' }]} numberOfLines={1}>COMP.</Text>
                        </View>
                      ) : shift ? (
                        <View style={styles.gridBody}>
                          <Text
                            style={[styles.gridShiftLabel, { color: shiftColor || (isLight ? t.textPrimary : '#E2E8F0') }]}
                            numberOfLines={1}
                          >
                            {getShiftDisplayName(shift.shift_type).toUpperCase()}
                          </Text>
                          {!!shift.note && (
                            <Text style={styles.gridNoteText} numberOfLines={1}>
                              {shift.note.toUpperCase()}
                            </Text>
                          )}
                        </View>
                      ) : holiday ? (
                        <View style={styles.gridBody}>
                          <Text style={styles.gridHolidayText} numberOfLines={1}>
                            FERIADO
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.gridDotRow}>
                        {hasHourBank && <Ionicons name="time-outline" size={10} color="#0D9488" />}
                        {hasEvent && <Ionicons name="calendar-outline" size={10} color="#A78BFA" />}
                        {hasNote && <Ionicons name="document-text-outline" size={10} color="#FBBF24" />}
                      </View>
                    </>
                  )}
                </TouchableOpacity>
              );
            }

            return (
              <TouchableOpacity
                key={dateStr}
                style={[
                  styles.dayCell,
                  isToday && styles.todayCell,
                  isMultiSelected && styles.multiSelectedCell,
                  compFull && !isMultiSelected && {
                    backgroundColor: '#A78BFA',
                    opacity: 0.8,
                  },
                  shift && !compFull && !isMultiSelected && {
                    backgroundColor: getShiftDisplayColor(shift.shift_type),
                    opacity: 0.8,
                  },
                  isCycleStart && styles.cycleStartCell,
                  inCycleRange && styles.inCycleRangeCell,
                  editMode !== 'none' && styles.selectableCell,
                ]}
                onPress={(e) => {
                  const { pageX, pageY } = e.nativeEvent;
                  onDayPress(dateStr, pageX, pageY);
                }}
                onLongPress={() => onDayLongPress(dateStr)}
                delayLongPress={350}
              >
                <View style={[styles.dayNumWrap, isToday && styles.todayNumWrap]}>
                  <Text style={[
                    styles.dayText,
                    holiday && styles.holidayText,
                    isCycleStart && styles.cycleStartText,
                    shift && !isMultiSelected && styles.shiftDayText,
                    isMultiSelected && styles.multiSelectedDayText,
                    isToday && styles.todayNumText,
                  ]}>
                    {format(day, 'd')}
                  </Text>
                </View>

                {isMultiSelected && (
                  <View style={styles.multiCheckWrap}>
                    <Ionicons name="checkmark-circle" size={14} color="#3B82F6" />
                  </View>
                )}

                {hasGratification && !isMultiSelected && (
                  <View style={styles.gratifiedChip}>
                    <Text style={styles.gratifiedChipText}>
                      {gratifiedCount > 1 ? `€${gratifiedCount}` : '€'}
                    </Text>
                  </View>
                )}

                {(hasEvent || hasNote || hasHourBank) && !isMultiSelected && (
                  <View style={styles.indicatorRow}>
                    {hasHourBank && (
                      <View style={styles.eventBadge}>
                        <Ionicons name="time-outline" size={9} color="#0D9488" />
                      </View>
                    )}
                    {hasEvent && (
                      <View style={styles.eventBadge}>
                        <Ionicons name="calendar-outline" size={9} color="#A78BFA" />
                      </View>
                    )}
                    {hasNote && (
                      <View style={styles.noteBadge}>
                        <Ionicons name="document-text-outline" size={9} color="#FBBF24" />
                      </View>
                    )}
                  </View>
                )}

                {!isMultiSelected && (compFull ? (
                  <View style={styles.shiftNameBadge}>
                    <Text style={[styles.shiftNameText, { color: '#FFFFFF' }]} numberOfLines={1}>Comp.</Text>
                  </View>
                ) : shift ? (
                  <View style={styles.shiftNameBadge}>
                    <Text style={styles.shiftNameText} numberOfLines={1}>
                      {getShiftDisplayName(shift.shift_type)}
                    </Text>
                    {shift.start_time ? (
                      <Text style={styles.shiftTimeText} numberOfLines={1}>
                        {shift.start_time}
                      </Text>
                    ) : null}
                  </View>
                ) : holiday ? (
                  <View style={styles.holidayBadge}>
                    <Text style={styles.holidayBadgeText}>Feriado</Text>
                  </View>
                ) : (
                  <View style={styles.emptyBadge} />
                ))}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  daysGrid: {},
  weekRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
    minHeight: 58,
    borderRadius: 10,
    position: 'relative',
  },
  todayCell: {
    borderWidth: 1.5,
    borderColor: 'rgba(59, 130, 246, 0.9)',
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  gratifiedChip: {
    position: 'absolute',
    top: 3,
    right: 3,
    minWidth: 16,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: '#10B981',
    borderWidth: 0.5,
    borderColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gratifiedChipText: {
    fontSize: 9,
    fontWeight: '500',
    color: '#FFFFFF',
    lineHeight: 11,
  },
  gridDayCell: {
    flex: 1,
    margin: 2,
    minHeight: 64,
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.22)',
    backgroundColor: 'rgba(148,163,184,0.08)',
    padding: 6,
    position: 'relative',
  },
  gridDayCellEmpty: {
    flex: 1,
    margin: 2,
    minHeight: 64,
  },
  gridTodayCell: {
    borderColor: '#3B82F6',
    borderWidth: 1.5,
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  gridDayNumWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  dayNumWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  todayNumWrap: {
    backgroundColor: '#3B82F6',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
    shadowColor: '#3B82F6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 3,
  },
  gridDayNum: {
    fontSize: 13,
    fontWeight: '500',
  },
  gridBody: {
    marginTop: 6,
  },
  gridShiftLabel: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
  gridNoteText: {
    fontSize: 8,
    fontWeight: '500',
    color: '#94A3B8',
    letterSpacing: 0.4,
    marginTop: 2,
  },
  gridHolidayText: {
    fontSize: 9,
    fontWeight: '500',
    color: '#EF4444',
    letterSpacing: 0.4,
  },
  gridDotRow: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    flexDirection: 'row',
    gap: 3,
  },
  gridEventDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#A78BFA',
  },
  gridNoteDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FBBF24',
  },
  cycleStartCell: {
    backgroundColor: 'rgba(245, 158, 11, 0.3)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  inCycleRangeCell: {
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  selectableCell: {
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    margin: 1,
  },
  dayText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  shiftDayText: {
    color: '#FFFFFF',
    fontWeight: '500',
  },
  todayNumText: {
    color: '#FFFFFF',
    fontWeight: '500',
  },
  holidayText: {
    color: '#EF4444',
    fontWeight: '500',
  },
  cycleStartText: {
    color: '#F59E0B',
    fontWeight: '500',
  },
  shiftNameBadge: {
    paddingHorizontal: 2,
    paddingVertical: 1,
    borderRadius: 2,
    maxWidth: '95%',
    marginTop: 2,
  },
  shiftNameText: {
    fontSize: 7,
    fontWeight: '500',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  shiftTimeText: {
    fontSize: 6,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    marginTop: 1,
  },
  holidayBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
  },
  holidayBadgeText: {
    fontSize: 7,
    fontWeight: '500',
    color: '#EF4444',
  },
  emptyBadge: {
    height: 18,
  },
  indicatorRow: {
    flexDirection: 'row',
    gap: 2,
    alignSelf: 'center',
    marginTop: 1,
  },
  eventBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#A78BFA',
    backgroundColor: 'rgba(139,92,246,0.12)',
  },
  eventBadgeText: {
    fontSize: 7,
    fontWeight: '500',
    color: '#A78BFA',
  },
  noteBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#FBBF24',
    backgroundColor: 'rgba(245,158,11,0.12)',
  },
  noteBadgeText: {
    fontSize: 7,
    fontWeight: '500',
    color: '#FBBF24',
  },
  multiSelectedCell: {
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  multiSelectedDayText: {
    color: '#93C5FD',
    fontWeight: '500',
  },
  multiCheckWrap: {
    position: 'absolute',
    top: 2,
    right: 2,
  },
});
