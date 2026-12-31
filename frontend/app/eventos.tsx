import React, { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Alert,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PatrolPage } from '../src/components/PatrolPage';
import { useDataStore } from '../src/store/dataStore';
import { useTheme } from '../src/theme/themes';
import type { CalendarEvent } from '../src/types';

function EventCard({
  event, isLight, th, onEdit, onDelete,
}: {
  event: CalendarEvent; isLight: boolean; th: any;
  onEdit: () => void; onDelete: () => void;
}) {
  return (
    <View style={[s.card, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
      <View style={s.cardHeader}>
        <View style={[s.dateBadge, { backgroundColor: isLight ? '#EEEDFE' : 'rgba(139,92,246,0.18)' }]}>
          <Text style={[s.dateBadgeText, { color: isLight ? '#534AB7' : '#A89EF8' }]}>{event.date}</Text>
        </View>
        <View style={s.cardActions}>
          <TouchableOpacity onPress={onEdit} hitSlop={8}>
            <Ionicons name="create-outline" size={18} color={isLight ? th.textMuted : '#6B7280'} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onDelete} hitSlop={8}>
            <Ionicons name="trash-outline" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>
      <Text style={[s.cardTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>{event.title}</Text>
      {(event.start_time || event.end_time) && (
        <View style={s.metaRow}>
          <Ionicons name="time-outline" size={14} color={isLight ? th.textMuted : '#6B7280'} />
          <Text style={[s.metaText, { color: isLight ? th.textMuted : '#94A3B8' }]}>
            {event.start_time || '—'} – {event.end_time || '—'}
          </Text>
        </View>
      )}
      {event.location ? (
        <View style={s.metaRow}>
          <Ionicons name="location-outline" size={14} color={isLight ? th.textMuted : '#6B7280'} />
          <Text style={[s.metaText, { color: isLight ? th.textMuted : '#94A3B8' }]}>{event.location}</Text>
        </View>
      ) : null}
      {event.note ? (
        <Text style={[s.noteText, { color: isLight ? th.textSecondary : '#CBD5DB' }]}>{event.note}</Text>
      ) : null}
    </View>
  );
}

function EventFormModal({
  visible, onClose, onSave, initial, isLight, th,
}: {
  visible: boolean; onClose: () => void;
  onSave: (data: Omit<CalendarEvent, 'id' | 'user_id' | 'created_at'>) => void;
  initial?: CalendarEvent | null; isLight: boolean; th: any;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [date, setDate] = useState(initial?.date || '');
  const [startTime, setStartTime] = useState(initial?.start_time || '');
  const [endTime, setEndTime] = useState(initial?.end_time || '');
  const [location, setLocation] = useState(initial?.location || '');
  const [note, setNote] = useState(initial?.note || '');

  React.useEffect(() => {
    if (visible) {
      setTitle(initial?.title || '');
      setDate(initial?.date || new Date().toISOString().slice(0, 10));
      setStartTime(initial?.start_time || '');
      setEndTime(initial?.end_time || '');
      setLocation(initial?.location || '');
      setNote(initial?.note || '');
    }
  }, [visible, initial]);

  const inputStyle = isLight ? { color: th.textPrimary, backgroundColor: th.bg, borderColor: th.borderStrong } : null;
  const ph = isLight ? th.textMuted : '#6B7280';

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={s.overlay}>
        <View style={[s.formContainer, isLight && { backgroundColor: th.surfaceAlt }]}>
          <View style={s.formHeader}>
            <Text style={[s.formTitle, isLight && { color: th.textPrimary }]}>
              {initial ? 'Editar Evento' : 'Novo Evento'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={isLight ? th.textSecondary : '#9CA3AF'} />
            </TouchableOpacity>
          </View>
          <TextInput style={[s.input, inputStyle]} placeholder="Título *" placeholderTextColor={ph} value={title} onChangeText={setTitle} />
          <TextInput style={[s.input, inputStyle]} placeholder="Data (YYYY-MM-DD) *" placeholderTextColor={ph} value={date} onChangeText={setDate} />
          <View style={s.row}>
            <TextInput style={[s.input, s.halfInput, inputStyle]} placeholder="Início (HH:MM)" placeholderTextColor={ph} value={startTime} onChangeText={setStartTime} />
            <TextInput style={[s.input, s.halfInput, inputStyle]} placeholder="Fim (HH:MM)" placeholderTextColor={ph} value={endTime} onChangeText={setEndTime} />
          </View>
          <TextInput style={[s.input, inputStyle]} placeholder="Local" placeholderTextColor={ph} value={location} onChangeText={setLocation} />
          <TextInput style={[s.input, s.noteInput, inputStyle]} placeholder="Nota" placeholderTextColor={ph} value={note} onChangeText={setNote} multiline />
          <TouchableOpacity
            style={[s.saveBtn, (!title.trim() || !date.trim()) && s.saveBtnDisabled]}
            disabled={!title.trim() || !date.trim()}
            onPress={() => onSave({ title: title.trim(), date: date.trim(), start_time: startTime || undefined, end_time: endTime || undefined, location: location || undefined, note: note || undefined })}
          >
            <Text style={s.saveBtnText}>Guardar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export default function EventosScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const { events, createEvent, updateEvent, deleteEvent } = useDataStore();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [creating, setCreating] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (events || []).slice().sort((a, b) => b.date.localeCompare(a.date));
    if (!q) return list;
    return list.filter(e =>
      e.title.toLowerCase().includes(q) ||
      (e.location || '').toLowerCase().includes(q) ||
      (e.note || '').toLowerCase().includes(q) ||
      e.date.includes(q),
    );
  }, [events, search]);

  const todayEvents = useMemo(() => filtered.filter(e => e.date === today), [filtered, today]);
  const upcoming = useMemo(() => filtered.filter(e => e.date > today), [filtered, today]);
  const past = useMemo(() => filtered.filter(e => e.date < today), [filtered, today]);

  const handleSave = async (data: Omit<CalendarEvent, 'id' | 'user_id' | 'created_at'>) => {
    try {
      if (editing) {
        await updateEvent(editing.id, data);
      } else {
        await createEvent(data);
      }
      setEditing(null);
      setCreating(false);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Erro desconhecido');
    }
  };

  const handleDelete = (e: CalendarEvent) => {
    Alert.alert('Eliminar evento', `Eliminar "${e.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => deleteEvent(e.id) },
    ]);
  };

  const renderSection = (title: string, items: CalendarEvent[], icon: string, emptyMsg: string) => (
    items.length > 0 || !search ? (
      <View style={s.section}>
        <View style={s.sectionHeader}>
          <Ionicons name={icon as any} size={16} color={isLight ? '#6B5BD9' : '#8B7FF8'} />
          <Text style={[s.sectionTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>{title}</Text>
          <Text style={[s.sectionCount, { color: isLight ? th.textMuted : '#6B7280' }]}>{items.length}</Text>
        </View>
        {items.length === 0 ? (
          <Text style={[s.emptyText, { color: isLight ? th.textMuted : '#475569' }]}>{emptyMsg}</Text>
        ) : (
          items.map(e => (
            <EventCard key={e.id} event={e} isLight={isLight} th={th}
              onEdit={() => setEditing(e)} onDelete={() => handleDelete(e)} />
          ))
        )}
      </View>
    ) : null
  );

  return (
    <PatrolPage title="Eventos">
      <View style={[s.searchBar, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
        <Ionicons name="search-outline" size={16} color={isLight ? th.textMuted : '#6B7280'} />
        <TextInput
          style={[s.searchInput, { color: isLight ? th.textPrimary : '#F1F5F9' }]}
          placeholder="Pesquisar eventos..."
          placeholderTextColor={isLight ? th.textMuted : '#6B7280'}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {renderSection('Hoje', todayEvents, 'today-outline', 'Sem eventos hoje.')}
      {renderSection('Próximos', upcoming, 'arrow-forward-outline', 'Sem eventos futuros.')}
      {renderSection('Passados', past, 'time-outline', 'Sem eventos passados.')}

      <TouchableOpacity
        style={[s.fab, { backgroundColor: isLight ? '#6B5BD9' : '#7C3AED' }]}
        onPress={() => setCreating(true)}
      >
        <Ionicons name="add" size={28} color="#FFFFFF" />
      </TouchableOpacity>

      <EventFormModal
        visible={creating || !!editing}
        onClose={() => { setCreating(false); setEditing(null); }}
        onSave={handleSave}
        initial={editing}
        isLight={isLight}
        th={th}
      />
    </PatrolPage>
  );
}

const s = StyleSheet.create({
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#111827', borderRadius: 12, paddingHorizontal: 12,
    borderWidth: 0.5, borderColor: 'rgba(148,163,184,0.18)',
  },
  searchInput: { flex: 1, paddingVertical: 10, color: '#F1F5F9', fontSize: 14 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  sectionCount: { fontSize: 12, fontWeight: '500' },
  emptyText: { fontSize: 13, fontStyle: 'italic', paddingLeft: 4 },
  card: {
    backgroundColor: 'rgba(11,17,32,0.75)', borderRadius: 14, padding: 14,
    borderWidth: 0.5, borderColor: 'rgba(59,130,246,0.1)', gap: 6,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  dateBadgeText: { fontSize: 11, fontWeight: '600' },
  cardActions: { flexDirection: 'row', gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '500' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12 },
  noteText: { fontSize: 12, marginTop: 2 },
  fab: {
    position: 'absolute', bottom: 100, right: 20,
    width: 54, height: 54, borderRadius: 27,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 8, elevation: 8,
  },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.7)' },
  formContainer: {
    backgroundColor: '#1F2937', padding: 20,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%',
  },
  formHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14,
  },
  formTitle: { color: '#F1F5F9', fontSize: 18, fontWeight: '500' },
  input: {
    backgroundColor: 'transparent', color: '#F1F5F9', padding: 12,
    borderRadius: 10, borderWidth: 0.5, borderColor: '#374151', marginBottom: 10,
  },
  row: { flexDirection: 'row', gap: 10 },
  halfInput: { flex: 1 },
  noteInput: { minHeight: 80, textAlignVertical: 'top' },
  saveBtn: {
    backgroundColor: '#7C3AED', padding: 14, borderRadius: 12,
    alignItems: 'center', marginTop: 4,
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#FFFFFF', fontWeight: '500', fontSize: 15 },
});
