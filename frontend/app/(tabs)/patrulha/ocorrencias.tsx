import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Platform,
  RefreshControl,
  Modal,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { PhotoGallery } from '../../../src/components/occurrence/PhotoGallery';
import { getOccurrence } from '../../../src/services/api';
import { useAuthStore } from '../../../src/store/authStore';
import { photoUri } from '../../../src/utils/photos';
import { useDataStore } from '../../../src/store/dataStore';
import { formatDate } from '../../../src/utils/helpers';
import { HeaderWithBack } from '../../../src/components/HeaderWithBack';
import { PersonFormModal } from '../../../src/components/occurrence/PersonFormModal';
import { CreateOccurrenceModal } from '../../../src/components/occurrence/CreateOccurrenceModal';
import { useTheme } from '../../../src/theme/themes';
import {
  Occurrence,
  Person,
  OCCURRENCE_STATUS_LABELS,
  OCCURRENCE_STATUS_COLORS,
  DOCUMENT_TYPE_LABELS,
  DocumentType,
} from '../../../src/types/occurrence';

const API_URL = process.env.EXPO_PUBLIC_API_URL || process.env.EXPO_PUBLIC_BACKEND_URL || '';

export default function OcorrenciasScreen() {
  const th = useTheme();
  const isLight = !th.isDark;
  const occurrences = useDataStore((state) => state.occurrences);
  const authStatus = useAuthStore((state) => state.status);
  const setOccurrences = (update: (items: Occurrence[]) => Occurrence[]) =>
    useDataStore.setState((state) => ({ occurrences: update(state.occurrences) }));
  const [refreshing, setRefreshing] = useState(false);
  const [savingPhotos, setSavingPhotos] = useState(false);
  const activeOccurrence = useRef<string | null>(null);
  const pendingCreatedOccurrence = useRef<Occurrence | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedOccurrence, setSelectedOccurrence] = useState<Occurrence | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [deleteError, setDeleteError] = useState('');
  const [showPersonModal, setShowPersonModal] = useState(false);
  const [personModalMode, setPersonModalMode] = useState<'create' | 'edit'>('create');
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);

  const fetchOccurrences = async () => {
    try { await useDataStore.getState().fetchOccurrences(); }
    catch { /* Keep the last confirmed copy while the server is unavailable. */ }
  };

  useEffect(() => {
    if (authStatus === 'authenticated') void useDataStore.getState().fetchOccurrences().catch(() => {});
  }, [authStatus]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOccurrences();
    setRefreshing(false);
  };

  const handleOccurrenceCreated = (newOcc: Occurrence) => {
    // iOS presents one native modal at a time; wait for the create sheet's
    // dismissal event before presenting the newly created occurrence.
    if (Platform.OS === 'ios') pendingCreatedOccurrence.current = newOcc;
    else openOccurrence(newOcc);
  };

  const handleCreateDismissed = () => {
    const created = pendingCreatedOccurrence.current;
    pendingCreatedOccurrence.current = null;
    if (created) openOccurrence(created);
  };

  const handlePersonAdded = async (updated: Partial<Occurrence> | Person) => {
    if (!selectedOccurrence) {
      await fetchOccurrences();
      return;
    }

    if ('full_name' in updated && 'id' in updated) {
      try {
        const refreshed = await getOccurrence(selectedOccurrence.id);
        setSelectedOccurrence(refreshed);
      } catch (error) {
        console.error('Refresh selected occurrence after person save error:', error);
      }
    } else if (updated && 'id' in updated) {
      setSelectedOccurrence(updated as Occurrence);
    }

    await fetchOccurrences();
  };

  const openCreatePersonModal = () => {
    setEditingPerson(null);
    setPersonModalMode('create');
    setShowPersonModal(true);
  };

  const openEditPersonModal = (person: Person) => {
    setEditingPerson(person);
    setPersonModalMode('edit');
    setShowPersonModal(true);
  };

  const savePhotos = async (photos: string[]) => {
    if (!selectedOccurrence) return;
    const id = selectedOccurrence.id;
    setSavingPhotos(true);
    try {
      const updated = await useDataStore.getState().updateOccurrence(id, { photos });
      if (activeOccurrence.current !== id) return;
      setSelectedOccurrence(updated);
      setOccurrences((items) => items.map((item) => item.id === updated.id ? updated : item));
    } finally {
      setSavingPhotos(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (!selectedOccurrence) return;

    try {
      const updated = await useDataStore.getState().updateOccurrence(selectedOccurrence.id, { status: newStatus as Occurrence['status'] });
      setSelectedOccurrence(updated);
      await fetchOccurrences();
    } catch (error) {
      console.error('Update status error:', error);
    }
  };

  const handleDelete = async () => {
    if (!selectedOccurrence || savingPhotos || deletingRef.current || !confirmDelete) return;

    const occurrenceId = selectedOccurrence.id;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      await useDataStore.getState().deleteOccurrence(occurrenceId);
      setEditingPerson(null);
      setShowPersonModal(false);
      setConfirmDelete(false);
      setShowDetailModal(false);
      activeOccurrence.current = null;
      setSelectedOccurrence(null);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Não foi possível eliminar a ocorrência. Tente novamente.');
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  // Generate PDF
  const generatePDF = async () => {
    if (!selectedOccurrence) return;

    const occ = selectedOccurrence;
    const allPersons = getAllPersons(occ);
    const allPhotos = occ.photos || [];

    const personsHtml = allPersons.map(person => `
      <div style="border: 1px solid #ddd; padding: 15px; margin: 10px 0; border-radius: 8px;">
        <div style="background: ${person.role === 'suspeito' ? '#EF4444' : person.role === 'testemunha' ? '#3B82F6' : '#F59E0B'}; color: white; padding: 4px 10px; border-radius: 4px; display: inline-block; font-size: 12px; margin-bottom: 10px;">
          ${person.roleLabel}
        </div>
        <h4 style="margin: 5px 0;">${person.full_name}</h4>
        ${person.document_number ? `<p><strong>Documento:</strong> ${DOCUMENT_TYPE_LABELS[person.document_type as DocumentType]} - ${person.document_number}</p>` : ''}
        ${person.document_issue_date ? `<p><strong>Emissão:</strong> ${person.document_issue_date} | <strong>Validade:</strong> ${person.document_expiry_date || 'N/A'}</p>` : ''}
        ${person.tax_id ? `<p><strong>NIF:</strong> ${person.tax_id}</p>` : ''}
        ${person.address ? `<p><strong>Morada:</strong> ${person.address}</p>` : ''}
        ${person.phone ? `<p><strong>Telefone:</strong> ${person.phone}</p>` : ''}
        ${person.email ? `<p><strong>Email:</strong> ${person.email}</p>` : ''}
        ${person.notes ? `<p><strong>Notas:</strong> ${person.notes}</p>` : ''}
        ${person.photos && person.photos.length > 0 ? `
          <div style="margin-top: 10px;">
            <strong>Fotografias de Identificação:</strong><br/>
            ${person.photos.map(p => `<img src="${photoUri(p)}" style="width: 150px; margin: 5px; border: 1px solid #ccc;" />`).join('')}
          </div>
        ` : ''}
      </div>
    `).join('');

    const photosHtml = allPhotos.length > 0 ? `
      <h3>Fotografias da Ocorrência</h3>
      <div style="display: flex; flex-wrap: wrap; gap: 10px;">
        ${allPhotos.map(p => `<img src="${photoUri(p)}" style="width: 200px; margin: 5px; border: 1px solid #ccc; border-radius: 8px;" />`).join('')}
      </div>
    ` : '';

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; color: #333; }
          .header { text-align: center; border-bottom: 3px solid #3B82F6; padding-bottom: 20px; margin-bottom: 20px; }
          .header h1 { color: #3B82F6; margin: 0; }
          .header p { color: #666; margin: 5px 0; }
          .status { display: inline-block; padding: 6px 12px; border-radius: 4px; color: white; font-weight: bold; }
          .section { margin: 20px 0; }
          .section h3 { color: #3B82F6; border-bottom: 1px solid #ddd; padding-bottom: 8px; }
          .info-row { display: flex; margin: 8px 0; }
          .info-label { font-weight: bold; min-width: 120px; }
          .description { background: #f5f5f5; padding: 15px; border-radius: 8px; white-space: pre-wrap; }
          .footer { margin-top: 30px; text-align: center; font-size: 12px; color: #888; border-top: 1px solid #ddd; padding-top: 20px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>BOLETIM DE OCORRÊNCIA</h1>
          <p>Documento gerado em ${new Date().toLocaleString('pt-PT')}</p>
          <div class="status" style="background: ${OCCURRENCE_STATUS_COLORS[occ.status]}">
            ${OCCURRENCE_STATUS_LABELS[occ.status]}
          </div>
        </div>

        <div class="section">
          <h3>Informação da Ocorrência</h3>
          <div class="info-row"><span class="info-label">Data:</span> ${formatDate(occ.date)} ${occ.time || ''}</div>
          <div class="info-row"><span class="info-label">Local:</span> ${occ.location}</div>
          <div class="info-row"><span class="info-label">Tipificação:</span> ${occ.classification}</div>
          <div class="info-row"><span class="info-label">ID:</span> ${occ.id}</div>
        </div>

        <div class="section">
          <h3>Descrição</h3>
          <div class="description">${occ.description}</div>
        </div>

        ${allPersons.length > 0 ? `
          <div class="section">
            <h3>Pessoas Envolvidas (${allPersons.length})</h3>
            ${personsHtml}
          </div>
        ` : ''}

        ${photosHtml}

        <div class="footer">
          <p>Este documento foi gerado pela aplicação ShiftExtra</p>
          <p>Para fins de registo e consulta</p>
        </div>
      </body>
      </html>
    `;

    try {
      const { uri } = await Print.printToFileAsync({ html });
      
      if (Platform.OS === 'web') {
        // On web, open in new tab
        const pdfWindow = window.open('');
        if (pdfWindow) {
          pdfWindow.document.write(`
            <html>
              <head><title>Boletim ${occ.classification}</title></head>
              <body style="margin:0;padding:0;">
                <iframe src="${uri}" style="width:100%;height:100vh;border:none;"></iframe>
              </body>
            </html>
          `);
        }
      } else {
        // On mobile, share
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri);
        } else {
          Alert.alert('PDF Gerado', `Ficheiro guardado em: ${uri}`);
        }
      }
    } catch (error) {
      console.error('Generate PDF error:', error);
      Alert.alert('Erro', 'Não foi possível gerar o PDF');
    }
  };

  const openOccurrence = (occ: Occurrence) => {
    activeOccurrence.current = occ.id;
    setSelectedOccurrence(occ);
    setConfirmDelete(false);
    setDeleteError('');
    setShowDetailModal(true);
  };

  const closeOccurrence = () => {
    if (deletingRef.current) return;
    activeOccurrence.current = null;
    setSelectedOccurrence(null);
    setConfirmDelete(false);
    setDeleteError('');
    setShowDetailModal(false);
  };

  const getAllPersons = (occ: Occurrence): (Person & { roleLabel: string })[] => {
    const persons: (Person & { roleLabel: string })[] = [];
    (occ.suspects || []).forEach(p => persons.push({ ...p, roleLabel: 'Suspeito' }));
    (occ.witnesses || []).forEach(p => persons.push({ ...p, roleLabel: 'Testemunha' }));
    (occ.victims || []).forEach(p => persons.push({ ...p, roleLabel: 'Lesado' }));
    return persons;
  };

  return (
    <SafeAreaView style={[styles.container, isLight && { backgroundColor: th.bg }]}>
      <HeaderWithBack title="Ocorrências" />
      <View style={[styles.header, isLight && { backgroundColor: th.bgAlt, borderBottomColor: th.border }]}>
        <Text style={[styles.headerTitle, isLight && { color: th.textPrimary }]}>Ocorrências</Text>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setShowCreateModal(true)}
        >
          <Ionicons name="add" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3B82F6" />
        }
      >
        {occurrences.length === 0 ? (
          <View style={[styles.emptyState, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
            <Ionicons name="document-text-outline" size={50} color={isLight ? th.textMuted : '#374151'} />
            <Text style={[styles.emptyText, isLight && { color: th.textSecondary }]}>Sem ocorrências registadas</Text>
            <Text style={[styles.emptySubtext, isLight && { color: th.textMuted }]}>Toca no + para criar uma nova</Text>
          </View>
        ) : (
          occurrences.map((occ) => (
            <TouchableOpacity
              key={occ.id}
              style={[styles.occCard, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}
              onPress={() => openOccurrence(occ)}
            >
              <View style={styles.occHeader}>
                <View style={[styles.statusBadge, { backgroundColor: OCCURRENCE_STATUS_COLORS[occ.status] }]}>
                  <Text style={styles.statusText}>{OCCURRENCE_STATUS_LABELS[occ.status]}</Text>
                </View>
                <Text style={[styles.occDate, isLight && { color: th.textMuted }]}>{formatDate(occ.date)}</Text>
              </View>
              <Text style={[styles.occClassification, isLight && { color: th.textPrimary }]}>{occ.classification}</Text>
              <Text style={[styles.occLocation, isLight && { color: th.textSecondary }]} numberOfLines={1}>
                <Ionicons name="location" size={12} color={isLight ? th.textMuted : '#6B7280'} /> {occ.location}
              </Text>
              <Text style={[styles.occDescription, isLight && { color: th.textSecondary }]} numberOfLines={2}>{occ.description}</Text>
              <View style={styles.occFooter}>
                <View style={styles.occStat}>
                  <Ionicons name="people" size={14} color="#6B7280" />
                  <Text style={[styles.occStatText, isLight && { color: th.textMuted }]}>
                    {(occ.suspects?.length || 0) + (occ.witnesses?.length || 0) + (occ.victims?.length || 0)} pessoas
                  </Text>
                </View>
                <View style={styles.occStat}>
                  <Ionicons name="camera" size={14} color="#6B7280" />
                  <Text style={[styles.occStatText, isLight && { color: th.textMuted }]}>{occ.photos?.length || 0} fotos</Text>
                </View>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <CreateOccurrenceModal
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onDismiss={handleCreateDismissed}
        onCreated={handleOccurrenceCreated}
      />

      {/* Detail Modal */}
      <Modal visible={showDetailModal} animationType="slide" onRequestClose={closeOccurrence}>
        <SafeAreaView style={[styles.detailContainer, isLight && { backgroundColor: th.bg }]}>
          <View style={[styles.detailHeader, isLight && { backgroundColor: th.bgAlt, borderBottomColor: th.border }]}>
            <TouchableOpacity onPress={closeOccurrence} disabled={deleting} accessibilityLabel="Fechar ocorrência">
              <Ionicons name="arrow-back" size={24} color={isLight ? th.textPrimary : '#FFFFFF'} />
            </TouchableOpacity>
            <Text style={[styles.detailTitle, isLight && { color: th.textPrimary }]}>Boletim</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={generatePDF} style={styles.pdfBtn}>
                <Ionicons name="document" size={20} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setConfirmDelete(true); setDeleteError(''); }} disabled={savingPhotos || deleting} accessibilityRole="button" accessibilityLabel="Eliminar ocorrência">
                <Ionicons name="trash-outline" size={24} color="#EF4444" />
              </TouchableOpacity>
            </View>
          </View>

          {confirmDelete && <View style={[styles.deleteConfirmation, isLight && { backgroundColor: th.surface }]}>
            <Text style={[styles.confirmationText, isLight && { color: th.textPrimary }]}>Eliminar esta ocorrência?</Text>
            <Text style={[styles.confirmationText, isLight && { color: th.textSecondary }]}>As pessoas e fotografias associadas também serão eliminadas.</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={() => { setConfirmDelete(false); setDeleteError(''); }} disabled={deleting} style={styles.confirmationButton} accessibilityRole="button">
                <Text style={styles.confirmationText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDelete} disabled={deleting || savingPhotos} style={[styles.confirmationButton, styles.deleteButton]} accessibilityRole="button">
                <Text style={styles.confirmationText}>{deleting ? 'A eliminar...' : 'Eliminar ocorrência'}</Text>
              </TouchableOpacity>
            </View>
          </View>}
          {!!deleteError && <Text accessibilityRole="alert" style={styles.deleteError}>{deleteError}</Text>}

          {selectedOccurrence && (
            <ScrollView style={styles.detailBody} pointerEvents={deleting ? 'none' : 'auto'}>
              {/* PDF Button */}
              <TouchableOpacity style={styles.generatePdfBtn} onPress={generatePDF}>
                <Ionicons name="document-text" size={20} color="#FFFFFF" />
                <Text style={styles.generatePdfBtnText}>Gerar PDF do Boletim</Text>
              </TouchableOpacity>

              {/* Status */}
              <View style={[styles.detailSection, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
                <Text style={[styles.detailSectionTitle, isLight && { color: th.textPrimary }]}>Estado</Text>
                <View style={styles.statusRow}>
                  {['rascunho', 'em_analise', 'concluido', 'arquivado'].map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={[
                        styles.statusOption,
                        isLight && { backgroundColor: th.bg, borderColor: th.borderStrong, borderWidth: 0.5 },
                        selectedOccurrence.status === s && { backgroundColor: OCCURRENCE_STATUS_COLORS[s] },
                      ]}
                      onPress={() => handleUpdateStatus(s)}
                    >
                      <Text style={[
                        styles.statusOptionText,
                        isLight && selectedOccurrence.status !== s && { color: th.textSecondary },
                        selectedOccurrence.status === s && { color: '#FFF' },
                      ]}>{OCCURRENCE_STATUS_LABELS[s]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Info */}
              <View style={[styles.detailSection, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
                <Text style={[styles.detailSectionTitle, isLight && { color: th.textPrimary }]}>Informação</Text>
                <View style={styles.infoRow}>
                  <Ionicons name="calendar" size={16} color="#9CA3AF" />
                  <Text style={[styles.infoText, isLight && { color: th.textPrimary }]}>{formatDate(selectedOccurrence.date)} {selectedOccurrence.time || ''}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Ionicons name="location" size={16} color="#9CA3AF" />
                  <Text style={[styles.infoText, isLight && { color: th.textPrimary }]}>{selectedOccurrence.location}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Ionicons name="pricetag" size={16} color="#9CA3AF" />
                  <Text style={[styles.infoText, isLight && { color: th.textPrimary }]}>{selectedOccurrence.classification}</Text>
                </View>
              </View>

              {/* Description */}
              <View style={[styles.detailSection, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
                <Text style={[styles.detailSectionTitle, isLight && { color: th.textPrimary }]}>Descrição</Text>
                <Text style={[styles.descriptionText, isLight && { color: th.textSecondary }]}>{selectedOccurrence.description}</Text>
              </View>

              {/* Photos */}
              <View style={[styles.detailSection, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.detailSectionTitle, isLight && { color: th.textPrimary }]}>Fotografias</Text>
                </View>
                <PhotoGallery key={selectedOccurrence.id} photos={selectedOccurrence.photos || []} onChange={savePhotos} onBusyChange={setSavingPhotos} />
              </View>

              {/* Persons */}
              <View style={[styles.detailSection, isLight && { backgroundColor: th.surface, borderColor: th.borderStrong }]}>
                <View style={styles.sectionHeader}>
                  <Text style={[styles.detailSectionTitle, isLight && { color: th.textPrimary }]}>Pessoas Envolvidas</Text>
                  <TouchableOpacity
                    style={styles.addSmallBtn}
                    onPress={openCreatePersonModal}
                  >
                    <Ionicons name="person-add" size={18} color="#FFFFFF" />
                    <Text style={styles.addSmallBtnText}>Adicionar</Text>
                  </TouchableOpacity>
                </View>
                {getAllPersons(selectedOccurrence).length > 0 ? (
                  getAllPersons(selectedOccurrence).map((person, i) => (
                    <TouchableOpacity
                      key={person.id || i}
                      activeOpacity={0.8}
                      onPress={() => openEditPersonModal(person)}
                      style={[styles.personCard, isLight && { backgroundColor: th.bg, borderColor: th.borderStrong }]}
                    >
                      <View style={styles.personHeader}>
                        <View style={[styles.roleBadge, {
                          backgroundColor: person.role === 'suspeito' ? '#EF4444' :
                            person.role === 'testemunha' ? '#3B82F6' : '#F59E0B'
                        }]}>
                          <Text style={styles.roleBadgeText}>{person.roleLabel}</Text>
                        </View>
                        <Text style={[styles.personName, isLight && { color: th.textPrimary }]}>{person.full_name}</Text>
                      </View>
                      {person.document_number && (
                        <Text style={[styles.personDoc, isLight && { color: th.textSecondary }]}>
                          {DOCUMENT_TYPE_LABELS[person.document_type as DocumentType]}: {person.document_number}
                        </Text>
                      )}
                      {person.tax_id && (
                        <Text style={[styles.personContact, isLight && { color: th.textMuted }]}>NIF: {person.tax_id}</Text>
                      )}
                      {person.address && (
                        <Text style={[styles.personContact, isLight && { color: th.textMuted }]}>Morada: {person.address}</Text>
                      )}
                      {person.phone && (
                        <Text style={[styles.personContact, isLight && { color: th.textMuted }]}>Tel: {person.phone}</Text>
                      )}
                      {person.email && (
                        <Text style={[styles.personContact, isLight && { color: th.textMuted }]}>Email: {person.email}</Text>
                      )}
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={[styles.emptySubtext, isLight && { color: th.textMuted }]}>Nenhuma pessoa adicionada</Text>
                )}
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      <PersonFormModal
        visible={showPersonModal}
        occurrenceId={selectedOccurrence?.id ?? ''}
        apiUrl={API_URL}
        mode={personModalMode}
        initialPerson={editingPerson}
        onClose={() => {
          setShowPersonModal(false);
          setEditingPerson(null);
          setPersonModalMode('create');
        }}
        onPersonAdded={handlePersonAdded}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  deleteConfirmation: { padding: 16, gap: 12, backgroundColor: '#1E293B' },
  confirmationText: { color: '#F1F5F9' },
  confirmationButton: { padding: 12, borderRadius: 8, backgroundColor: '#475569' },
  deleteButton: { backgroundColor: '#B91C1C' },
  deleteError: { color: '#EF4444', padding: 16 },
  container: {
    flex: 1,
    backgroundColor: '#050816',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 40 : 10,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '500',
    color: '#F1F5F9',
    letterSpacing: -0.3,
  },
  addButton: {
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 150,
    maxWidth: 800,
    width: '100%',
    alignSelf: 'center',
  },
  emptyState: {
    alignItems: 'center',
    padding: 60,
    backgroundColor: 'rgba(11, 17, 32, 0.75)',
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.1)',
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#475569',
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 13,
    color: '#334155',
    marginTop: 4,
  },
  occCard: {
    backgroundColor: 'rgba(11, 17, 32, 0.75)',
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.1)',
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  occHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  occDate: {
    fontSize: 12,
    color: '#475569',
  },
  occClassification: {
    fontSize: 18,
    fontWeight: '500',
    color: '#F1F5F9',
    marginBottom: 4,
  },
  occLocation: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 8,
  },
  occDescription: {
    fontSize: 13,
    color: '#CBD5E1',
    marginBottom: 12,
  },
  occFooter: {
    flexDirection: 'row',
    gap: 16,
  },
  occStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  occStatText: {
    fontSize: 12,
    color: '#475569',
  },
  detailContainer: {
    flex: 1,
    backgroundColor: '#050816',
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148,163,184,0.18)',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  pdfBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 0.5,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    padding: 8,
    borderRadius: 10,
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: '#F1F5F9',
  },
  detailBody: {
    flex: 1,
    padding: 16,
  },
  generatePdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    padding: 16,
    borderRadius: 14,
    marginBottom: 16,
    gap: 10,
  },
  generatePdfBtnText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#10B981',
  },
  detailSection: {
    backgroundColor: 'rgba(11, 17, 32, 0.75)',
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.1)',
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  detailSectionTitle: {
    fontSize: 10,
    fontWeight: '500',
    color: '#475569',
    letterSpacing: 1,
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusOption: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.22)',
  },
  statusOptionText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  infoText: {
    fontSize: 14,
    color: '#CBD5E1',
  },
  descriptionText: {
    fontSize: 14,
    color: '#CBD5E1',
    lineHeight: 22,
  },
  addSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    gap: 6,
    minWidth: 100,
    justifyContent: 'center',
  },
  disabledBtn: {
    backgroundColor: 'rgba(71, 85, 105, 0.3)',
    borderColor: 'rgba(71, 85, 105, 0.2)',
    opacity: 0.7,
  },
  addSmallBtnText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#60A5FA',
  },
  photosRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoThumb: {
    width: 100,
    height: 100,
    borderRadius: 10,
  },
  personCard: {
    backgroundColor: 'rgba(5, 8, 22, 0.5)',
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: 'rgba(148,163,184,0.22)',
    padding: 12,
    marginBottom: 8,
  },
  personHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  personName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#F1F5F9',
  },
  personDoc: {
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 2,
  },
  personContact: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
});
