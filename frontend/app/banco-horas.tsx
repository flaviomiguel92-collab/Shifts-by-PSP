import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  Modal, ScrollView, Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { PatrolPage } from '../src/components/PatrolPage';
import { useDataStore } from '../src/store/dataStore';
import { useTheme } from '../src/theme/themes';
import type { HourBankEntry, Compensatory } from '../src/types';
import * as api from '../src/services/api';

const REASONS = [
  'Prolongamento de serviço',
  'Ocorrência no final do turno',
  'Conclusão de expediente',
  'Serviço extraordinário',
  'Outro',
];

function fmtMin(m: number): string {
  const h = Math.floor(Math.abs(m) / 60);
  const mm = Math.abs(m) % 60;
  const sign = m < 0 ? '-' : '';
  return `${sign}${h}h${mm > 0 ? String(mm).padStart(2, '0') : ''}`;
}

function BalanceCard({ balance, isLight, th }: { balance: { balance_minutes: number; total_credited: number; total_used: number; compensatory_count: number }; isLight: boolean; th: any }) {
  return (
    <View style={[s.balanceCard, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
      <Text style={[s.balanceLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Saldo disponível</Text>
      <Text style={[s.balanceBig, { color: balance.balance_minutes >= 0 ? '#10B981' : '#EF4444' }]}>
        {fmtMin(balance.balance_minutes)}
      </Text>
      <View style={s.balanceRow}>
        <View style={s.balanceStat}>
          <Ionicons name="add-circle-outline" size={16} color="#10B981" />
          <Text style={[s.balanceStatText, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>
            {fmtMin(balance.total_credited)} acumuladas
          </Text>
        </View>
        <View style={s.balanceStat}>
          <Ionicons name="remove-circle-outline" size={16} color="#F59E0B" />
          <Text style={[s.balanceStatText, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>
            {fmtMin(balance.total_used)} utilizadas
          </Text>
        </View>
        <View style={s.balanceStat}>
          <Ionicons name="calendar-outline" size={16} color="#A78BFA" />
          <Text style={[s.balanceStatText, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>
            {balance.compensatory_count} comp.
          </Text>
        </View>
      </View>
    </View>
  );
}

function AddHoursModal({ visible, onClose, onSave, balance, prefillDate, isLight, th }: {
  visible: boolean; onClose: () => void;
  onSave: (data: { date: string; minutes: number; reason: string; observations?: string; movement_type: string }) => void;
  balance: number; prefillDate?: string; isLight: boolean; th: any;
}) {
  const [date, setDate] = useState(prefillDate || '');
  const [hours, setHours] = useState('');
  const [mins, setMins] = useState('');
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [obs, setObs] = useState('');
  const [isInitial, setIsInitial] = useState(false);

  useEffect(() => {
    if (visible) {
      setDate(prefillDate || '');
      setHours(''); setMins(''); setReason(''); setCustomReason(''); setObs('');
      setIsInitial(false);
    }
  }, [visible, prefillDate]);

  const totalMinutes = (parseInt(hours || '0') * 60) + parseInt(mins || '0');
  const finalReason = reason === 'Outro' ? customReason : reason;
  const canSave = date.length === 10 && totalMinutes > 0 && finalReason.trim().length > 0;

  const inp = isLight ? { color: th.textPrimary, backgroundColor: th.bg, borderColor: th.borderStrong } : null;
  const ph = isLight ? th.textMuted : '#6B7280';

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={s.overlay}>
        <View style={[s.formContainer, isLight && { backgroundColor: th.surfaceAlt }]}>
          <View style={s.formHeader}>
            <Text style={[s.formTitle, isLight && { color: th.textPrimary }]}>Adicionar Horas</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={isLight ? th.textSecondary : '#9CA3AF'} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <TextInput style={[s.input, inp]} placeholder="Data (YYYY-MM-DD)" placeholderTextColor={ph} value={date} onChangeText={setDate} />

            <Text style={[s.fieldLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Duração</Text>
            <View style={s.durationRow}>
              <TextInput style={[s.input, s.durationInput, inp]} placeholder="Horas" placeholderTextColor={ph} value={hours} onChangeText={setHours} keyboardType="number-pad" />
              <Text style={[s.durationSep, { color: isLight ? th.textMuted : '#6B7280' }]}>h</Text>
              <TextInput style={[s.input, s.durationInput, inp]} placeholder="Min" placeholderTextColor={ph} value={mins} onChangeText={setMins} keyboardType="number-pad" />
              <Text style={[s.durationSep, { color: isLight ? th.textMuted : '#6B7280' }]}>min</Text>
            </View>

            <Text style={[s.fieldLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Motivo</Text>
            <View style={s.reasonPills}>
              {REASONS.map(r => (
                <TouchableOpacity key={r} style={[s.reasonPill, reason === r && s.reasonPillActive]} onPress={() => setReason(r)}>
                  <Text style={[s.reasonPillText, reason === r && s.reasonPillTextActive]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {reason === 'Outro' && (
              <TextInput style={[s.input, inp]} placeholder="Motivo personalizado" placeholderTextColor={ph} value={customReason} onChangeText={setCustomReason} />
            )}

            <TextInput style={[s.input, inp]} placeholder="Observações (opcional)" placeholderTextColor={ph} value={obs} onChangeText={setObs} multiline />

            <TouchableOpacity style={s.initialToggle} onPress={() => setIsInitial(!isInitial)}>
              <Ionicons name={isInitial ? 'checkbox' : 'square-outline'} size={20} color={isInitial ? '#3B82F6' : '#6B7280'} />
              <Text style={[s.initialToggleText, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>Saldo inicial (não contabiliza nas estatísticas)</Text>
            </TouchableOpacity>

            {canSave && (
              <View style={[s.previewCard, isLight && { backgroundColor: th.bg, borderColor: th.borderStrong }]}>
                <View style={s.previewRow}>
                  <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Saldo atual</Text>
                  <Text style={[s.previewValue, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>{fmtMin(balance)}</Text>
                </View>
                <View style={s.previewRow}>
                  <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>A adicionar</Text>
                  <Text style={[s.previewValue, { color: '#10B981' }]}>+{fmtMin(totalMinutes)}</Text>
                </View>
                <View style={[s.previewRow, { borderTopWidth: 0.5, borderTopColor: isLight ? th.border : 'rgba(148,163,184,0.2)', paddingTop: 6 }]}>
                  <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8', fontWeight: '600' }]}>Novo saldo</Text>
                  <Text style={[s.previewValue, { color: '#10B981', fontWeight: '600' }]}>{fmtMin(balance + totalMinutes)}</Text>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[s.saveBtn, !canSave && s.saveBtnDisabled]}
              disabled={!canSave}
              onPress={() => onSave({
                date,
                minutes: totalMinutes,
                reason: finalReason.trim(),
                observations: obs.trim() || undefined,
                movement_type: isInitial ? 'initial_balance' : 'credit',
              })}
            >
              <Text style={s.saveBtnText}>Guardar</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function CompensatoryModal({ visible, onClose, onSave, balance, prefillDate, isLight, th }: {
  visible: boolean; onClose: () => void;
  onSave: (data: { date: string; minutes: number; is_full: boolean }) => void;
  balance: number; prefillDate?: string; isLight: boolean; th: any;
}) {
  const [date, setDate] = useState(prefillDate || '');
  const [hours, setHours] = useState('');
  const [mins, setMins] = useState('');
  const [isFull, setIsFull] = useState(true);

  useEffect(() => {
    if (visible) { setDate(prefillDate || ''); setHours('8'); setMins('0'); setIsFull(true); }
  }, [visible, prefillDate]);

  const totalMinutes = (parseInt(hours || '0') * 60) + parseInt(mins || '0');
  const canSave = date.length === 10 && totalMinutes > 0 && totalMinutes <= balance;

  const inp = isLight ? { color: th.textPrimary, backgroundColor: th.bg, borderColor: th.borderStrong } : null;
  const ph = isLight ? th.textMuted : '#6B7280';

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={s.overlay}>
        <View style={[s.formContainer, isLight && { backgroundColor: th.surfaceAlt }]}>
          <View style={s.formHeader}>
            <Text style={[s.formTitle, isLight && { color: th.textPrimary }]}>Marcar Compensatória</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={isLight ? th.textSecondary : '#9CA3AF'} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <TextInput style={[s.input, inp]} placeholder="Data (YYYY-MM-DD)" placeholderTextColor={ph} value={date} onChangeText={setDate} />

            <Text style={[s.fieldLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Horas a descontar</Text>
            <View style={s.durationRow}>
              <TextInput style={[s.input, s.durationInput, inp]} placeholder="Horas" placeholderTextColor={ph} value={hours} onChangeText={setHours} keyboardType="number-pad" />
              <Text style={[s.durationSep, { color: isLight ? th.textMuted : '#6B7280' }]}>h</Text>
              <TextInput style={[s.input, s.durationInput, inp]} placeholder="Min" placeholderTextColor={ph} value={mins} onChangeText={setMins} keyboardType="number-pad" />
              <Text style={[s.durationSep, { color: isLight ? th.textMuted : '#6B7280' }]}>min</Text>
            </View>

            <TouchableOpacity style={s.initialToggle} onPress={() => setIsFull(!isFull)}>
              <Ionicons name={isFull ? 'checkbox' : 'square-outline'} size={20} color={isFull ? '#A78BFA' : '#6B7280'} />
              <Text style={[s.initialToggleText, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>Compensatória integral (substitui o turno)</Text>
            </TouchableOpacity>

            <View style={[s.previewCard, isLight && { backgroundColor: th.bg, borderColor: th.borderStrong }]}>
              <View style={s.previewRow}>
                <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Saldo disponível</Text>
                <Text style={[s.previewValue, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>{fmtMin(balance)}</Text>
              </View>
              <View style={s.previewRow}>
                <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8' }]}>Compensatória</Text>
                <Text style={[s.previewValue, { color: '#F59E0B' }]}>-{fmtMin(totalMinutes)}</Text>
              </View>
              <View style={[s.previewRow, { borderTopWidth: 0.5, borderTopColor: isLight ? th.border : 'rgba(148,163,184,0.2)', paddingTop: 6 }]}>
                <Text style={[s.previewLabel, { color: isLight ? th.textMuted : '#94A3B8', fontWeight: '600' }]}>Novo saldo</Text>
                <Text style={[s.previewValue, { color: balance - totalMinutes >= 0 ? '#10B981' : '#EF4444', fontWeight: '600' }]}>{fmtMin(balance - totalMinutes)}</Text>
              </View>
              {totalMinutes > balance && (
                <Text style={{ color: '#EF4444', fontSize: 12, marginTop: 4 }}>Saldo insuficiente</Text>
              )}
            </View>

            <TouchableOpacity
              style={[s.saveBtn, { backgroundColor: '#A78BFA' }, !canSave && s.saveBtnDisabled]}
              disabled={!canSave}
              onPress={() => onSave({ date, minutes: totalMinutes, is_full: isFull })}
            >
              <Text style={s.saveBtnText}>Marcar Compensatória</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function EntryCard({ entry, isLight, th, onDelete }: { entry: HourBankEntry; isLight: boolean; th: any; onDelete: () => void }) {
  const isCredit = entry.minutes > 0;
  const color = entry.movement_type === 'compensatory' ? '#A78BFA'
    : entry.movement_type === 'initial_balance' ? '#3B82F6'
    : entry.movement_type === 'correction' ? '#94A3B8'
    : '#10B981';
  return (
    <View style={[s.entryCard, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
      <View style={s.entryHeader}>
        <View style={[s.entryDot, { backgroundColor: color }]} />
        <Text style={[s.entryDate, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>{entry.date}</Text>
        <Text style={[s.entryMinutes, { color }]}>{isCredit ? '+' : ''}{fmtMin(entry.minutes)}</Text>
      </View>
      <Text style={[s.entryReason, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>{entry.reason}</Text>
      {entry.observations && <Text style={[s.entryObs, { color: isLight ? th.textMuted : '#6B7280' }]}>{entry.observations}</Text>}
      <View style={s.entryFooter}>
        <Text style={[s.entryBalance, { color: isLight ? th.textMuted : '#6B7280' }]}>Saldo: {fmtMin(entry.balance_after)}</Text>
        {entry.movement_type !== 'compensatory' && (
          <TouchableOpacity onPress={onDelete} hitSlop={8}>
            <Ionicons name="trash-outline" size={16} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function CompCard({ comp, isLight, th, onDelete }: { comp: Compensatory; isLight: boolean; th: any; onDelete: () => void }) {
  return (
    <View style={[s.entryCard, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }, { borderLeftWidth: 3, borderLeftColor: '#A78BFA' }]}>
      <View style={s.entryHeader}>
        <Ionicons name="calendar-outline" size={16} color="#A78BFA" />
        <Text style={[s.entryDate, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>{comp.date}</Text>
        <Text style={[s.entryMinutes, { color: '#A78BFA' }]}>-{fmtMin(comp.minutes)}</Text>
      </View>
      <Text style={[s.entryReason, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>
        {comp.is_full ? 'Compensatória integral' : 'Compensatória parcial'}
        {comp.original_shift_type ? ` (turno: ${comp.original_shift_type})` : ''}
      </Text>
      <View style={s.entryFooter}>
        <Text style={[s.entryBalance, { color: isLight ? th.textMuted : '#6B7280' }]}>
          {comp.is_full ? 'Dia completo' : `${comp.work_start_time || ''}–${comp.work_end_time || ''}`}
        </Text>
        <TouchableOpacity onPress={onDelete} hitSlop={8}>
          <Ionicons name="trash-outline" size={16} color="#EF4444" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ConfirmModal({ visible, title, message, confirmLabel, onCancel, onConfirm, isLight, th }: {
  visible: boolean; title: string; message: string; confirmLabel?: string;
  onCancel: () => void; onConfirm: () => void; isLight: boolean; th: any;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={[s.overlay, { justifyContent: 'center' }]} onPress={onCancel}>
        <Pressable style={[s.confirmBox, isLight && { backgroundColor: th.surfaceAlt }]} onPress={() => {}}>
          <Text style={[s.confirmTitle, isLight && { color: th.textPrimary }]}>{title}</Text>
          <Text style={[s.confirmMsg, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>{message}</Text>
          <View style={s.confirmBtns}>
            <TouchableOpacity style={[s.confirmBtn, s.confirmBtnCancel, isLight && { backgroundColor: th.borderStrong }]} onPress={onCancel}>
              <Text style={[s.confirmBtnText, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.confirmBtn, s.confirmBtnDestructive]} onPress={onConfirm}>
              <Text style={[s.confirmBtnText, { color: '#FFFFFF' }]}>{confirmLabel || 'Eliminar'}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function formatAuditEntry(a: any): { label: string; description: string; icon: keyof typeof Ionicons.glyphMap; color: string } {
  const op = String(a.operation || '');
  const balBefore = fmtMin(a.balance_before ?? 0);
  const balAfter = fmtMin(a.balance_after ?? 0);
  const sDate = a.service_date || '';
  const fDate = sDate ? sDate.split('-').reverse().join('/') : '';

  if (op === 'create_credit') {
    const mins = a.new_data?.minutes ?? 0;
    const reason = a.new_data?.reason || '';
    return {
      label: 'Horas adicionadas',
      description: `Foram adicionadas ${fmtMin(mins)}${fDate ? ` referentes ao serviço de ${fDate}` : ''}.${reason ? `\nMotivo: ${reason}.` : ''}\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'add-circle-outline',
      color: '#10B981',
    };
  }
  if (op === 'create_compensatory') {
    const mins = a.new_data?.minutes ?? 0;
    return {
      label: 'Compensatória marcada',
      description: `Foram descontadas ${fmtMin(mins)} pela marcação de uma folga compensatória${fDate ? ` para o dia ${fDate}` : ''}.\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'calendar-outline',
      color: '#A78BFA',
    };
  }
  if (op === 'create_initial_balance') {
    const mins = a.new_data?.minutes ?? 0;
    return {
      label: 'Saldo inicial',
      description: `Foi registado um saldo inicial de ${fmtMin(mins)}.`,
      icon: 'flag-outline',
      color: '#3B82F6',
    };
  }
  if (op === 'update_entry') {
    const oldMins = a.old_data?.minutes;
    const newMins = a.new_data?.minutes;
    return {
      label: 'Registo alterado',
      description: `As horas${fDate ? ` referentes ao dia ${fDate}` : ''} foram alteradas${oldMins != null && newMins != null ? ` de ${fmtMin(oldMins)} para ${fmtMin(newMins)}` : ''}.\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'create-outline',
      color: '#F59E0B',
    };
  }
  if (op === 'delete_entry') {
    const mins = a.old_data?.minutes ?? 0;
    const reason = a.old_data?.reason || '';
    return {
      label: 'Horas eliminadas',
      description: `Foram eliminadas ${fmtMin(mins)}${fDate ? ` referentes ao serviço de ${fDate}` : ''}.${reason ? `\nMotivo original: ${reason}.` : ''}\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'trash-outline',
      color: '#EF4444',
    };
  }
  if (op === 'delete_compensatory') {
    const mins = a.old_data?.minutes ?? 0;
    return {
      label: 'Compensatória cancelada',
      description: `Foram devolvidas ${fmtMin(mins)} ao banco pelo cancelamento da compensatória${fDate ? ` de ${fDate}` : ''}.\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'close-circle-outline',
      color: '#EC4899',
    };
  }
  if (op === 'update_compensatory') {
    return {
      label: 'Compensatória alterada',
      description: `A compensatória${fDate ? ` de ${fDate}` : ''} foi alterada.\nSaldo: ${balBefore} → ${balAfter}.`,
      icon: 'create-outline',
      color: '#F59E0B',
    };
  }
  return {
    label: op.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()),
    description: `Saldo: ${balBefore} → ${balAfter}.`,
    icon: 'document-text-outline',
    color: '#94A3B8',
  };
}

type TabKey = 'movements' | 'compensatories' | 'audit';

export default function BancoHorasScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const params = useLocalSearchParams<{ date?: string; action?: string }>();
  const {
    hourBankBalance, hourBankEntries, compensatories,
    fetchHourBankBalance, fetchHourBankEntries, fetchCompensatories,
    createHourBankEntry, deleteHourBankEntry, createCompensatory, deleteCompensatory,
  } = useDataStore();

  const [tab, setTab] = useState<TabKey>('movements');
  const [showAddHours, setShowAddHours] = useState(false);
  const [showAddComp, setShowAddComp] = useState(false);
  const [audit, setAudit] = useState<any[]>([]);
  const [prefillDate, setPrefillDate] = useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'entry' | 'comp'; id: string; label: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchHourBankBalance();
    fetchHourBankEntries();
    fetchCompensatories();
  }, []);

  useEffect(() => {
    if (params.date) setPrefillDate(params.date);
    if (params.action === 'add') setShowAddHours(true);
    else if (params.action === 'comp') setShowAddComp(true);
  }, [params.date, params.action]);

  useEffect(() => {
    if (tab === 'audit') {
      api.getHourBankAudit().then(setAudit).catch(() => {});
    }
  }, [tab]);

  const handleSaveHours = async (data: any) => {
    try {
      await createHourBankEntry(data);
      setShowAddHours(false);
      setPrefillDate(undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro desconhecido');
    }
  };

  const handleSaveComp = async (data: { date: string; minutes: number; is_full: boolean }) => {
    try {
      await createCompensatory(data);
      setShowAddComp(false);
      setPrefillDate(undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro desconhecido');
    }
  };

  const handleDeleteEntry = (entry: HourBankEntry) => {
    const dateFormatted = entry.date.split('-').reverse().join('/');
    setConfirmDelete({
      type: 'entry',
      id: entry.id,
      label: `Pretende eliminar as ${fmtMin(Math.abs(entry.minutes))} adicionadas ao Banco de Horas em ${dateFormatted}?`,
    });
  };

  const handleDeleteComp = (comp: Compensatory) => {
    const dateFormatted = comp.date.split('-').reverse().join('/');
    setConfirmDelete({
      type: 'comp',
      id: comp.id,
      label: `Pretende cancelar a compensatória de ${dateFormatted}? As ${fmtMin(comp.minutes)} serão devolvidas ao banco.`,
    });
  };

  const executeDelete = useCallback(async () => {
    if (!confirmDelete) return;
    const { type, id } = confirmDelete;
    setConfirmDelete(null);
    try {
      if (type === 'entry') {
        await deleteHourBankEntry(id);
      } else {
        await deleteCompensatory(id);
      }
      if (tab === 'audit') {
        api.getHourBankAudit().then(setAudit).catch(() => {});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível eliminar');
    }
  }, [confirmDelete, deleteHourBankEntry, deleteCompensatory, tab]);

  const TABS: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'movements', label: 'Movimentos', icon: 'swap-vertical-outline' },
    { key: 'compensatories', label: 'Comp.', icon: 'calendar-outline' },
    { key: 'audit', label: 'Histórico', icon: 'time-outline' },
  ];

  return (
    <PatrolPage title="Banco de Horas">
      <BalanceCard balance={hourBankBalance} isLight={isLight} th={th} />

      <View style={s.actionRow}>
        <TouchableOpacity style={[s.actionBtn, { backgroundColor: 'rgba(16,185,129,0.12)', borderColor: '#10B981' }]} onPress={() => setShowAddHours(true)}>
          <Ionicons name="add-circle-outline" size={20} color="#10B981" />
          <Text style={[s.actionBtnText, { color: '#10B981' }]}>Adicionar horas</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.actionBtn, { backgroundColor: 'rgba(167,139,250,0.12)', borderColor: '#A78BFA' }]} onPress={() => setShowAddComp(true)}>
          <Ionicons name="calendar-outline" size={20} color="#A78BFA" />
          <Text style={[s.actionBtnText, { color: '#A78BFA' }]}>Compensatória</Text>
        </TouchableOpacity>
      </View>

      <View style={s.tabs}>
        {TABS.map(t => (
          <TouchableOpacity key={t.key} style={[s.tab, tab === t.key && s.tabActive]} onPress={() => setTab(t.key)}>
            <Ionicons name={t.icon} size={14} color={tab === t.key ? '#3B82F6' : (isLight ? th.textMuted : '#6B7280')} />
            <Text style={[s.tabText, tab === t.key && s.tabTextActive, isLight && tab !== t.key && { color: th.textMuted }]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'movements' && (
        hourBankEntries.length > 0 ? (
          hourBankEntries.map(e => (
            <EntryCard key={e.id} entry={e} isLight={isLight} th={th} onDelete={() => handleDeleteEntry(e)} />
          ))
        ) : (
          <Text style={[s.empty, { color: isLight ? th.textMuted : '#6B7280' }]}>Sem movimentos registados</Text>
        )
      )}

      {tab === 'compensatories' && (
        compensatories.length > 0 ? (
          compensatories.map(c => (
            <CompCard key={c.id} comp={c} isLight={isLight} th={th} onDelete={() => handleDeleteComp(c)} />
          ))
        ) : (
          <Text style={[s.empty, { color: isLight ? th.textMuted : '#6B7280' }]}>Sem compensatórias registadas</Text>
        )
      )}

      {tab === 'audit' && (
        audit.length > 0 ? (
          audit.map((a: any) => {
            const fmt = formatAuditEntry(a);
            return (
              <View key={a.id} style={[s.auditCard, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }, { borderLeftWidth: 3, borderLeftColor: fmt.color }]}>
                <View style={s.entryHeader}>
                  <Ionicons name={fmt.icon} size={16} color={fmt.color} />
                  <Text style={[s.auditOp, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>{fmt.label}</Text>
                  <Text style={[s.auditTs, { color: isLight ? th.textMuted : '#6B7280' }]}>
                    {a.timestamp ? new Date(a.timestamp).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                  </Text>
                </View>
                <Text style={[s.auditDesc, { color: isLight ? th.textSecondary : '#CBD5E1' }]}>{fmt.description}</Text>
                {a.correction_reason && <Text style={[s.entryObs, { color: '#F59E0B' }]}>{a.correction_reason}</Text>}
              </View>
            );
          })
        ) : (
          <Text style={[s.empty, { color: isLight ? th.textMuted : '#6B7280' }]}>Sem histórico de alterações</Text>
        )
      )}

      <AddHoursModal
        visible={showAddHours}
        onClose={() => { setShowAddHours(false); setPrefillDate(undefined); }}
        onSave={handleSaveHours}
        balance={hourBankBalance.balance_minutes}
        prefillDate={prefillDate}
        isLight={isLight} th={th}
      />
      <CompensatoryModal
        visible={showAddComp}
        onClose={() => { setShowAddComp(false); setPrefillDate(undefined); }}
        onSave={handleSaveComp}
        balance={hourBankBalance.balance_minutes}
        prefillDate={prefillDate}
        isLight={isLight} th={th}
      />

      <ConfirmModal
        visible={!!confirmDelete}
        title={confirmDelete?.type === 'comp' ? 'Cancelar compensatória?' : 'Eliminar movimento?'}
        message={confirmDelete?.label || ''}
        confirmLabel={confirmDelete?.type === 'comp' ? 'Cancelar comp.' : 'Eliminar'}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={executeDelete}
        isLight={isLight} th={th}
      />

      <Modal visible={!!errorMsg} transparent animationType="fade" onRequestClose={() => setErrorMsg(null)}>
        <Pressable style={[s.overlay, { justifyContent: 'center' }]} onPress={() => setErrorMsg(null)}>
          <Pressable style={[s.confirmBox, isLight && { backgroundColor: th.surfaceAlt }]} onPress={() => {}}>
            <Text style={[s.confirmTitle, isLight && { color: th.textPrimary }]}>Erro</Text>
            <Text style={[s.confirmMsg, { color: '#EF4444' }]}>{errorMsg}</Text>
            <TouchableOpacity style={[s.confirmBtn, s.confirmBtnCancel, isLight && { backgroundColor: th.borderStrong }, { alignSelf: 'stretch' }]} onPress={() => setErrorMsg(null)}>
              <Text style={[s.confirmBtnText, { color: isLight ? th.textPrimary : '#E2E8F0' }]}>Fechar</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </PatrolPage>
  );
}

const s = StyleSheet.create({
  balanceCard: {
    backgroundColor: '#111827',
    borderRadius: 20,
    padding: 20,
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.18)',
    marginBottom: 16,
  },
  balanceLabel: { fontSize: 12, fontWeight: '500', marginBottom: 4 },
  balanceBig: { fontSize: 36, fontWeight: '700', marginBottom: 12 },
  balanceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  balanceStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  balanceStatText: { fontSize: 12, fontWeight: '500' },
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: 12, borderWidth: 0.5,
  },
  actionBtnText: { fontSize: 13, fontWeight: '600' },
  tabs: {
    flexDirection: 'row', gap: 4, marginBottom: 14,
    backgroundColor: 'rgba(148,163,184,0.06)', borderRadius: 10, padding: 3,
  },
  tab: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: 8, borderRadius: 8,
  },
  tabActive: { backgroundColor: 'rgba(59,130,246,0.15)' },
  tabText: { color: '#6B7280', fontSize: 12, fontWeight: '500' },
  tabTextActive: { color: '#3B82F6' },
  entryCard: {
    backgroundColor: '#111827', borderRadius: 14, padding: 14,
    borderWidth: 0.5, borderColor: 'rgba(148,163,184,0.18)', marginBottom: 8,
  },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  entryDot: { width: 8, height: 8, borderRadius: 4 },
  entryDate: { fontSize: 14, fontWeight: '500', flex: 1 },
  entryMinutes: { fontSize: 15, fontWeight: '600' },
  entryReason: { fontSize: 12, marginBottom: 2 },
  entryObs: { fontSize: 11, marginTop: 2 },
  entryFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  entryBalance: { fontSize: 11 },
  auditCard: {
    backgroundColor: '#111827', borderRadius: 12, padding: 12,
    borderWidth: 0.5, borderColor: 'rgba(148,163,184,0.18)', marginBottom: 6,
  },
  auditOp: { fontSize: 13, fontWeight: '600', flex: 1 },
  auditTs: { fontSize: 10 },
  auditDesc: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  empty: { textAlign: 'center', paddingVertical: 24, fontSize: 13 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.7)' },
  formContainer: {
    backgroundColor: '#1F2937', padding: 20,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%',
  },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  formTitle: { color: 'white', fontSize: 18, fontWeight: '500' },
  fieldLabel: { fontSize: 12, fontWeight: '500', marginTop: 10, marginBottom: 4 },
  input: {
    backgroundColor: 'transparent', color: 'white', padding: 12, borderRadius: 10,
    borderWidth: 0.5, borderColor: '#374151', marginBottom: 8,
  },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  durationInput: { flex: 1, marginBottom: 0 },
  durationSep: { fontSize: 13, fontWeight: '500' },
  reasonPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  reasonPill: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
    backgroundColor: 'rgba(148,163,184,0.08)', borderWidth: 0.5, borderColor: 'rgba(148,163,184,0.18)',
  },
  reasonPillActive: { backgroundColor: 'rgba(16,185,129,0.18)', borderColor: '#10B981' },
  reasonPillText: { color: '#94A3B8', fontSize: 12, fontWeight: '500' },
  reasonPillTextActive: { color: '#10B981' },
  initialToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 },
  initialToggleText: { fontSize: 12, flex: 1 },
  previewCard: {
    backgroundColor: '#0F172A', borderRadius: 12, padding: 12,
    borderWidth: 0.5, borderColor: 'rgba(148,163,184,0.18)', marginVertical: 8, gap: 4,
  },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between' },
  previewLabel: { fontSize: 12 },
  previewValue: { fontSize: 13, fontWeight: '500' },
  saveBtn: {
    marginTop: 8, backgroundColor: '#10B981', padding: 14, borderRadius: 12, alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#FFFFFF', fontWeight: '500', fontSize: 15 },
  confirmBox: {
    backgroundColor: '#1F2937', borderRadius: 20, padding: 24,
    marginHorizontal: 24, maxWidth: 400, alignSelf: 'center', width: '100%',
  },
  confirmTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '600', marginBottom: 8 },
  confirmMsg: { fontSize: 14, lineHeight: 20, marginBottom: 20 },
  confirmBtns: { flexDirection: 'row', gap: 10 },
  confirmBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  confirmBtnCancel: { backgroundColor: '#374151' },
  confirmBtnDestructive: { backgroundColor: '#EF4444' },
  confirmBtnText: { fontWeight: '500', fontSize: 15 },
});
