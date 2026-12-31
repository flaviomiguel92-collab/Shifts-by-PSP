import React, { useMemo, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Alert,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { PatrolPage } from '../src/components/PatrolPage';
import { useDataStore } from '../src/store/dataStore';
import { useTheme } from '../src/theme/themes';
import type { Note } from '../src/types';

function NoteCard({
  note, isLight, th, onEdit, onDelete,
}: {
  note: Note; isLight: boolean; th: any;
  onEdit: () => void; onDelete: () => void;
}) {
  return (
    <View style={[s.card, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
      <View style={s.cardHeader}>
        {note.date ? (
          <View style={[s.dateBadge, { backgroundColor: isLight ? '#FAEEDA' : 'rgba(245,158,11,0.18)' }]}>
            <Text style={[s.dateBadgeText, { color: isLight ? '#854F0B' : '#FBBF24' }]}>{note.date}</Text>
          </View>
        ) : (
          <View style={[s.dateBadge, { backgroundColor: isLight ? '#E6F1FB' : 'rgba(59,130,246,0.18)' }]}>
            <Text style={[s.dateBadgeText, { color: isLight ? '#185FA5' : '#60A5FA' }]}>Geral</Text>
          </View>
        )}
        <View style={s.cardActions}>
          <TouchableOpacity onPress={onEdit} hitSlop={8}>
            <Ionicons name="create-outline" size={18} color={isLight ? th.textMuted : '#6B7280'} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onDelete} hitSlop={8}>
            <Ionicons name="trash-outline" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>
      {note.title ? (
        <Text style={[s.cardTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>{note.title}</Text>
      ) : null}
      <Text style={[s.cardContent, { color: isLight ? th.textSecondary : '#CBD5DB' }]} numberOfLines={6}>
        {note.content}
      </Text>
    </View>
  );
}

function NoteFormModal({
  visible, onClose, onSave, initial, isLight, th,
}: {
  visible: boolean; onClose: () => void;
  onSave: (data: { date?: string; title?: string; content: string }) => void;
  initial?: Note | null; isLight: boolean; th: any;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [date, setDate] = useState(initial?.date || '');
  const [content, setContent] = useState(initial?.content || '');

  React.useEffect(() => {
    if (visible) {
      setTitle(initial?.title || '');
      setDate(initial?.date || '');
      setContent(initial?.content || '');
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
              {initial ? 'Editar Nota' : 'Nova Nota'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={isLight ? th.textSecondary : '#9CA3AF'} />
            </TouchableOpacity>
          </View>
          <TextInput style={[s.input, inputStyle]} placeholder="Título (opcional)" placeholderTextColor={ph} value={title} onChangeText={setTitle} />
          <TextInput style={[s.input, inputStyle]} placeholder="Data (YYYY-MM-DD, opcional)" placeholderTextColor={ph} value={date} onChangeText={setDate} />
          <TextInput
            style={[s.input, s.contentInput, inputStyle]}
            placeholder="Conteúdo *"
            placeholderTextColor={ph}
            value={content}
            onChangeText={setContent}
            multiline
          />
          <TouchableOpacity
            style={[s.saveBtn, !content.trim() && s.saveBtnDisabled]}
            disabled={!content.trim()}
            onPress={() => onSave({
              content: content.trim(),
              title: title.trim() || undefined,
              date: date.trim() || undefined,
            })}
          >
            <Text style={s.saveBtnText}>Guardar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export default function NotasScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const { notes, createNote, updateNote, deleteNote } = useDataStore();
  const params = useLocalSearchParams<{ date?: string; editId?: string }>();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Note | null>(null);
  const [creating, setCreating] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (params.editId) {
      const n = (notes || []).find(n => n.id === params.editId);
      if (n) setEditing(n);
    } else if (params.date) {
      setPrefillDate(params.date);
      setCreating(true);
    }
  }, [params.date, params.editId, notes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (notes || []).slice().sort((a, b) => {
      if (a.date && b.date) return b.date.localeCompare(a.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return (b.created_at || '').localeCompare(a.created_at || '');
    });
    if (!q) return list;
    return list.filter(n =>
      (n.title || '').toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      (n.date || '').includes(q),
    );
  }, [notes, search]);

  const dated = useMemo(() => filtered.filter(n => n.date), [filtered]);
  const general = useMemo(() => filtered.filter(n => !n.date), [filtered]);

  const handleSave = async (data: { date?: string; title?: string; content: string }) => {
    try {
      if (editing) {
        await updateNote(editing.id, data);
      } else {
        await createNote(data);
      }
      setEditing(null);
      setCreating(false);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Erro desconhecido');
    }
  };

  const handleDelete = (n: Note) => {
    Alert.alert('Eliminar nota', `Eliminar esta nota?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => deleteNote(n.id) },
    ]);
  };

  return (
    <PatrolPage title="Notas">
      <View style={[s.searchBar, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
        <Ionicons name="search-outline" size={16} color={isLight ? th.textMuted : '#6B7280'} />
        <TextInput
          style={[s.searchInput, { color: isLight ? th.textPrimary : '#F1F5F9' }]}
          placeholder="Pesquisar notas..."
          placeholderTextColor={isLight ? th.textMuted : '#6B7280'}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {dated.length > 0 && (
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="calendar-outline" size={16} color={isLight ? '#854F0B' : '#FBBF24'} />
            <Text style={[s.sectionTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>Com data</Text>
            <Text style={[s.sectionCount, { color: isLight ? th.textMuted : '#6B7280' }]}>{dated.length}</Text>
          </View>
          {dated.map(n => (
            <NoteCard key={n.id} note={n} isLight={isLight} th={th}
              onEdit={() => setEditing(n)} onDelete={() => handleDelete(n)} />
          ))}
        </View>
      )}

      {general.length > 0 && (
        <View style={s.section}>
          <View style={s.sectionHeader}>
            <Ionicons name="document-text-outline" size={16} color={isLight ? '#185FA5' : '#60A5FA'} />
            <Text style={[s.sectionTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>Gerais</Text>
            <Text style={[s.sectionCount, { color: isLight ? th.textMuted : '#6B7280' }]}>{general.length}</Text>
          </View>
          {general.map(n => (
            <NoteCard key={n.id} note={n} isLight={isLight} th={th}
              onEdit={() => setEditing(n)} onDelete={() => handleDelete(n)} />
          ))}
        </View>
      )}

      {filtered.length === 0 && (
        <View style={s.emptyState}>
          <Ionicons name="document-text-outline" size={40} color={isLight ? th.textMuted : '#475569'} />
          <Text style={[s.emptyTitle, { color: isLight ? th.textPrimary : '#F1F5F9' }]}>
            {search ? 'Sem resultados' : 'Sem notas'}
          </Text>
          <Text style={[s.emptySubtitle, { color: isLight ? th.textMuted : '#6B7280' }]}>
            {search ? 'Tente outro termo de pesquisa.' : 'Toque em + para criar a primeira nota.'}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[s.fab, { backgroundColor: isLight ? '#D97706' : '#F59E0B' }]}
        onPress={() => setCreating(true)}
      >
        <Ionicons name="add" size={28} color="#FFFFFF" />
      </TouchableOpacity>

      <NoteFormModal
        visible={creating || !!editing}
        onClose={() => { setCreating(false); setEditing(null); setPrefillDate(undefined); }}
        onSave={(data) => { handleSave(data); setPrefillDate(undefined); }}
        initial={editing || (prefillDate ? { id: '', date: prefillDate, content: '', created_at: '', updated_at: '' } as Note : null)}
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
  card: {
    backgroundColor: 'rgba(11,17,32,0.75)', borderRadius: 14, padding: 14,
    borderWidth: 0.5, borderColor: 'rgba(245,158,11,0.1)', gap: 6,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  dateBadgeText: { fontSize: 11, fontWeight: '600' },
  cardActions: { flexDirection: 'row', gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '500' },
  cardContent: { fontSize: 13, lineHeight: 19 },
  emptyState: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '500' },
  emptySubtitle: { fontSize: 13 },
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
  contentInput: { minHeight: 120, textAlignVertical: 'top' },
  saveBtn: {
    backgroundColor: '#F59E0B', padding: 14, borderRadius: 12,
    alignItems: 'center', marginTop: 4,
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#FFFFFF', fontWeight: '500', fontSize: 15 },
});
