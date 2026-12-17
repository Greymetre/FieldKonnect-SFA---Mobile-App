import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Dropdown } from 'react-native-element-dropdown';
import { useFocusEffect } from '@react-navigation/native';
import { changeLeadTaskStatusApi, closeLeadTaskApi, getLeadTaskListApi, LeadTaskScope, LeadTaskTab } from '../../api/query/LeadApi';
import AppText from '../../components/AppText/AppText';
import CustomerCalendar from '../../components/CustomCalendar/CalendarPopupView';
import IosDateRangePicker from '../../components/DatePicker/IosDateRangePicker';
import { colors } from '../../utils/Colors';
import { fonts } from '../../utils/typography';
import { apiErrorMessage } from './usePlivoCall';

const PAGE_SIZE = 20;

const TABS: { key: '' | LeadTaskTab; count: string; label: string; color: string }[] = [
  { key: '', count: 'all', label: 'All', color: colors.blue },
  { key: 'pending', count: 'pending', label: 'Pending', color: '#F59E0B' },
  { key: 'open', count: 'open', label: 'Open', color: '#0EA5E9' },
  { key: 'in_progress', count: 'in_progress', label: 'In Progress', color: '#8B5CF6' },
  { key: 'completed', count: 'completed', label: 'Completed', color: '#10B981' },
  { key: 'overdue', count: 'overdue', label: 'Overdue', color: '#EF4444' },
  { key: 'follow_up', count: 'follow_up', label: 'Follow-ups', color: '#EC4899' },
];

const STATUSES = [
  { key: 'pending', label: 'Pending' },
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
];

// [text, background]
const STATUS_TONES: Record<string, [string, string]> = {
  pending: ['#B45309', '#FEF3C7'], open: ['#0369A1', '#E0F2FE'], in_progress: ['#6D28D9', '#EDE9FE'], completed: ['#047857', '#D1FAE5'],
};
const PRIORITY_TONES: Record<string, [string, string]> = {
  high: ['#B42318', '#FEE4E2'], medium: ['#B45309', '#FEF3C7'], low: ['#0369A1', '#E0F2FE'],
};
const NEUTRAL: [string, string] = ['#566078', '#EEF1F6'];

const apiDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const shortDate = (date: Date) => date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

/** Y-m-d route param as a local date. */
const paramDate = (value?: string) => (value ? new Date(`${value}T00:00:00`) : null);

/**
 * Lead Management > Tasks, like the CRM: "My Tasks" are assigned to the user,
 * "All Tasks" adds the team reporting to them and the tasks they created.
 */
const LeadTasks = ({ navigation, route }: any) => {
  // Filters set by the Lead Dashboard cards.
  const initial = route?.params || {};
  const [scope, setScope] = useState<LeadTaskScope>(initial.scope || 'mine');
  const [tab, setTab] = useState<'' | LeadTaskTab>(initial.status || '');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [userId, setUserId] = useState<any>(initial.userId || '');
  const [users, setUsers] = useState<any[]>([]);
  const [startDate, setStartDate] = useState<Date | null>(() => paramDate(initial.startDate));
  const [endDate, setEndDate] = useState<Date | null>(() => paramDate(initial.endDate));
  const [draftStart, setDraftStart] = useState<Date | null>(null);
  const [draftEnd, setDraftEnd] = useState<Date | null>(null);
  const [showDates, setShowDates] = useState(false);
  const [rangeType, setRangeType] = useState('custom');

  const [tasks, setTasks] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [canClose, setCanClose] = useState(false);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);

  const [editing, setEditing] = useState<any>(null);
  const [newStatus, setNewStatus] = useState('');
  const [remark, setRemark] = useState('');
  const [closeChain, setCloseChain] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async (pageToLoad = 1, isRefresh = false) => {
    const requestId = ++requestRef.current;
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      setError('');
      const response = await getLeadTaskListApi({
        scope,
        status: tab || undefined,
        search: debounced || undefined,
        user_id: scope === 'all' && userId ? userId : undefined,
        start_date: startDate ? apiDate(startDate) : undefined,
        end_date: endDate ? apiDate(endDate) : undefined,
        page: pageToLoad,
        page_size: PAGE_SIZE,
      });
      if (requestId !== requestRef.current) return;
      const data = response?.data || {};
      const rows = data.data || [];
      setTasks(previous => {
        if (pageToLoad === 1) return rows;
        const known = new Set(previous.map(item => item.id));
        return [...previous, ...rows.filter((item: any) => !known.has(item.id))];
      });
      setCounts(data.counts || {});
      setCanClose(Boolean(data.can_close));
      if (data.users) setUsers(data.users);
      setPage(Number(data.current_page) || pageToLoad);
      setLastPage(Number(data.last_page) || 1);
    } catch (requestError: any) {
      if (requestId !== requestRef.current) return;
      if (pageToLoad === 1) setTasks([]);
      setError(apiErrorMessage(requestError, 'Unable to load tasks.'));
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [debounced, endDate, scope, startDate, tab, userId]);

  useFocusEffect(useCallback(() => { load(1); }, [load]));

  const applyDates = (start: Date | null, end: Date | null) => {
    setStartDate(start);
    setEndDate(end);
    setShowDates(false);
  };

  const openDates = () => {
    setDraftStart(startDate);
    setDraftEnd(endDate);
    setShowDates(true);
  };

  const openStatus = (task: any) => {
    setEditing(task);
    setNewStatus(task.status);
    setRemark('');
    setCloseChain(false);
    setSaveError('');
  };

  const saveStatus = async () => {
    if (!editing) return;
    if (!remark.trim()) return setSaveError('Please add a remark.');
    try {
      setSaving(true);
      const response = closeChain
        ? await closeLeadTaskApi(editing.id, remark.trim())
        : await changeLeadTaskStatusApi(editing.id, newStatus, remark.trim());
      if (response?.data?.status === 'error') throw { response };
      setEditing(null);
      load(1);
    } catch (requestError: any) {
      setSaveError(apiErrorMessage(requestError, 'Unable to update the task.'));
    } finally {
      setSaving(false);
    }
  };

  const hasDates = Boolean(startDate && endDate);

  const renderTask = ({ item }: any) => {
    const progress = [
      ['Seen', item.seen_at], ['Opened', item.opened_at], ['Completed', item.completed_at],
    ];
    return (
      <View style={styles.card}>
        {item.is_follow_up || item.follow_up_no > 0 || item.follow_ups_stopped ? (
          <View style={[styles.chipRow, { marginBottom: 8 }]}>
            {item.is_follow_up || item.follow_up_no > 0 ? <Chip label={`Follow-up${item.follow_up_no > 0 ? ` #${item.follow_up_no}` : ''}`} tone={['#BE185D', '#FCE7F3']} /> : null}
            {item.follow_ups_stopped ? <Chip label="Closed" tone={NEUTRAL} /> : null}
          </View>
        ) : null}
        <AppText size={15} color="#202432" family="InterBold" numLines={3}>{item.description || 'Untitled task'}</AppText>
        {item.company_name ? (
          <AppText size={13} color={colors.blue} family="InterSemiBold" numLines={1} style={styles.gap} onPress={() => navigation.navigate('LeadDetails', { lead: { id: item.lead_id, name: item.company_name, company_name: item.company_name } })}>
            {item.company_name}{item.lead_code ? ` · ${item.lead_code}` : ''}
          </AppText>
        ) : null}
        {item.follow_up_no > 0 && item.main_task ? (
          <AppText size={12} color="#7E8799" family="InterRegular" numLines={2} style={styles.gap}>
            Main task: {item.main_task}{item.main_task_done ? ` (done ${item.main_task_done})` : ''}
          </AppText>
        ) : null}

        <View style={[styles.chipRow, { marginTop: 10 }]}>
          <Chip label={item.status_label} tone={STATUS_TONES[item.status] || NEUTRAL} />
          {item.priority ? <Chip label={item.priority.charAt(0).toUpperCase() + item.priority.slice(1)} tone={PRIORITY_TONES[item.priority] || NEUTRAL} /> : null}
          <AppText size={12} color={item.overdue_days > 0 ? '#B42318' : '#5B6478'} family="InterSemiBold">
            {item.due_date
              ? `${item.due_date}${item.overdue_days > 0 ? ` · Overdue by ${item.overdue_days} day${item.overdue_days === 1 ? '' : 's'}` : item.due_time ? ` · ${item.due_time}` : ''}`
              : 'No due date'}
          </AppText>
        </View>

        {item.remark ? (
          <View style={styles.remarkBox}><AppText size={12.5} color="#4F586D" family="InterRegular">{item.remark}</AppText></View>
        ) : null}

        <View style={styles.progressRow}>
          {progress.map(([label, at]) => (
            <View key={label} style={styles.progressItem}>
              <AppText size={11} color={at ? '#047857' : '#98A2B3'} family="InterBold">{at ? '✓ ' : '○ '}{label}</AppText>
              <AppText size={10.5} color="#8991A3" family="InterMedium" numLines={1}>{at || '—'}</AppText>
            </View>
          ))}
        </View>

        <View style={styles.cardBottom}>
          <AppText size={12.5} color="#5B6478" family="InterMedium" numLines={1} style={{ flex: 1 }}>{item.assigned_to ? `Assigned to ${item.assigned_to}` : 'Unassigned'}</AppText>
          <Pressable style={styles.primaryButton} onPress={() => openStatus(item)}>
            <AppText size={13} color="white" family="InterBold">Update status</AppText>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.scopeRow}>
        {([['all', 'All Tasks'], ['mine', 'My Tasks']] as [LeadTaskScope, string][]).map(([key, label]) => (
          <Pressable key={key} style={[styles.scope, scope === key && styles.scopeActive]} onPress={() => setScope(key)}>
            <AppText size={14} color={scope === key ? 'white' : '#4F586D'} family="InterBold">{label}</AppText>
          </Pressable>
        ))}
      </View>
      <AppText size={12} color="#7E8799" family="InterRegular" style={styles.hint}>
        {scope === 'mine' ? 'Only tasks assigned to you' : 'Tasks of your team (users reporting to you) and tasks you created'}
      </AppText>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map(item => {
            const active = tab === item.key;
            return (
              <Pressable key={item.count} style={[styles.tab, active && styles.tabActive]} onPress={() => setTab(item.key)}>
                <View style={[styles.dot, { backgroundColor: item.color }]} />
                <AppText size={12.5} color={active ? colors.blue : '#566078'} family="InterBold">{item.label}</AppText>
                <AppText size={12.5} color={active ? colors.blue : '#202432'} family="InterBold">{counts[item.count] ?? 0}</AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.filterRow}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Task, company, priority or assignee" placeholderTextColor="#98A2B3" style={styles.search} />
        <Pressable style={[styles.dateButton, hasDates && styles.tabActive]} onPress={openDates}>
          <AppText size={12.5} color={hasDates ? colors.blue : '#566078'} family="InterBold">
            {hasDates ? `${shortDate(startDate as Date)} – ${shortDate(endDate as Date)}` : 'Due date'}
          </AppText>
          {hasDates ? <AppText size={16} color={colors.blue} onPress={() => applyDates(null, null)}>×</AppText> : null}
        </Pressable>
      </View>
      {scope === 'all' ? (
        <Dropdown
          style={styles.dropdown}
          data={[{ name: 'All users', id: '' }, ...users]}
          labelField="name"
          valueField="id"
          value={userId}
          search={users.length > 8}
          searchPlaceholder="Search user"
          placeholder="All users"
          onChange={item => setUserId(item.id)}
          placeholderStyle={styles.dropdownText}
          selectedTextStyle={styles.dropdownText}
          itemTextStyle={styles.dropdownText}
          inputSearchStyle={styles.dropdownText}
        />
      ) : null}

      <FlatList
        data={tasks}
        keyExtractor={item => String(item.id)}
        renderItem={renderTask}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(1, true)} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (!loading && !error && page < lastPage) load(page + 1); }}
        ListEmptyComponent={loading ? <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} /> : (
          <AppText size={14} color="#8991A3" family="InterMedium" align="center" style={{ marginTop: 40 }}>{error || 'No tasks found.'}</AppText>
        )}
        ListFooterComponent={loading && tasks.length ? <ActivityIndicator color={colors.blue} style={{ marginVertical: 16 }} /> : null}
      />

      <Modal visible={Boolean(editing)} transparent animationType="fade" statusBarTranslucent onRequestClose={() => !saving && setEditing(null)}>
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.modalCard}>
            <AppText size={18} color="#202432" family="InterBold">Update task status</AppText>
            <AppText size={12.5} color="#687086" family="InterRegular" numLines={2} style={styles.gap}>
              {editing?.description}{editing?.company_name ? ` · ${editing.company_name}` : ''}
            </AppText>
            <View style={[styles.chipRow, { marginTop: 14 }, closeChain && { opacity: 0.4 }]}>
              {STATUSES.map(item => (
                <Pressable key={item.key} disabled={closeChain} style={[styles.option, newStatus === item.key && styles.tabActive]} onPress={() => setNewStatus(item.key)}>
                  <AppText size={13} color={newStatus === item.key ? colors.blue : '#566078'} family="InterBold">{item.label}</AppText>
                </Pressable>
              ))}
            </View>
            {canClose && !editing?.follow_ups_stopped ? (
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: closeChain }} style={styles.closeOption} onPress={() => setCloseChain(value => !value)}>
                <View style={[styles.checkbox, closeChain && styles.checkboxActive]}>{closeChain ? <AppText size={12} color="white" family="InterBold">✓</AppText> : null}</View>
                <View style={{ flex: 1 }}>
                  <AppText size={13} color="#202432" family="InterBold">Close task — stop follow-ups</AppText>
                  <AppText size={11.5} color="#7E8799" family="InterRegular">Completes this task and all its open follow-ups. No new follow-up will be created.</AppText>
                </View>
              </Pressable>
            ) : null}
            <TextInput value={remark} onChangeText={value => { setRemark(value); setSaveError(''); }} placeholder="Remark (required): what was done / why the status changed" placeholderTextColor="#98A2B3" multiline maxLength={255} textAlignVertical="top" style={styles.textArea} />
            {saveError ? <AppText size={12.5} color="#B42318" family="InterMedium" style={styles.gap}>{saveError}</AppText> : null}
            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryButton} disabled={saving} onPress={() => setEditing(null)}>
                <AppText size={13.5} color={colors.blue} family="InterBold">Cancel</AppText>
              </Pressable>
              <Pressable style={[styles.primaryButton, saving && { opacity: 0.6 }]} disabled={saving} onPress={saveStatus}>
                {saving ? <ActivityIndicator size="small" color="white" /> : <AppText size={13.5} color="white" family="InterBold">{closeChain ? 'Close task' : 'Update status'}</AppText>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {Platform.OS === 'ios' ? (
        <Modal visible={showDates} transparent animationType="slide" onRequestClose={() => setShowDates(false)}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setShowDates(false)}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <AppText size={18} color="#202432" family="InterBold" style={{ marginBottom: 12 }}>Due date</AppText>
              <IosDateRangePicker startDate={draftStart} endDate={draftEnd} onChange={(start, end) => { setDraftStart(start); setDraftEnd(end); }} />
              <View style={styles.modalActions}>
                <Pressable style={styles.secondaryButton} onPress={() => applyDates(null, null)}><AppText size={13.5} color={colors.blue} family="InterBold">Clear</AppText></Pressable>
                <Pressable style={[styles.primaryButton, !(draftStart && draftEnd) && { opacity: 0.5 }]} disabled={!(draftStart && draftEnd)} onPress={() => applyDates(draftStart, draftEnd)}><AppText size={13.5} color="white" family="InterBold">Apply</AppText></Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : (
        <CustomerCalendar showCal={showDates} setShowCal={setShowDates} range={rangeType} setRange={setRangeType} minimumDate={null} initialStartDate={startDate} initialEndDate={endDate} onApplyClick={(start, end, type) => { setRangeType(type || 'custom'); applyDates(start, end); }} />
      )}
    </View>
  );
};

const Chip = ({ label, tone }: { label: string; tone: [string, string] }) => (
  <View style={[styles.chip, { backgroundColor: tone[1] }]}><AppText size={11} color={tone[0]} family="InterBold">{label}</AppText></View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F5F9' },
  scopeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  scope: { flex: 1, height: 42, borderRadius: 12, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', alignItems: 'center', justifyContent: 'center' },
  scopeActive: { backgroundColor: colors.blue, borderColor: colors.blue },
  hint: { paddingHorizontal: 16, paddingTop: 6 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  tab: { height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabActive: { borderColor: colors.blue, backgroundColor: '#EEF3FF' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  search: { flex: 1, height: 40, borderRadius: 10, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', paddingHorizontal: 12, paddingVertical: 0, color: '#202432', fontSize: 13, fontFamily: fonts.InterMedium },
  dateButton: { height: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', flexDirection: 'row', alignItems: 'center', gap: 6 },
  dropdown: { height: 40, marginHorizontal: 16, marginTop: 8, borderRadius: 10, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', paddingHorizontal: 12 },
  dropdownText: { color: '#202432', fontSize: 13, fontFamily: fonts.InterMedium },
  list: { padding: 16, paddingBottom: 40, gap: 12 },
  card: { backgroundColor: 'white', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#E7ECF4' },
  gap: { marginTop: 5 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  chip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 11 },
  remarkBox: { marginTop: 10, padding: 9, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: '#CBD5E1', backgroundColor: '#F8FAFC' },
  progressRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  progressItem: { flex: 1, gap: 2 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  primaryButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  secondaryButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#EEF3FF', alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(13, 25, 48, 0.6)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: 'white', borderRadius: 20, padding: 18 },
  option: { height: 38, paddingHorizontal: 13, borderRadius: 10, borderWidth: 1, borderColor: '#DDE3EE', justifyContent: 'center' },
  closeOption: { flexDirection: 'row', gap: 10, marginTop: 14, padding: 11, borderRadius: 12, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E7ECF4' },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: '#98A2B3', alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: colors.blue, borderColor: colors.blue },
  textArea: { minHeight: 90, maxHeight: 180, marginTop: 14, borderWidth: 1.5, borderColor: '#C9D4E5', borderRadius: 12, backgroundColor: '#F8FAFD', padding: 12, color: '#202432', fontSize: 14, fontFamily: fonts.InterRegular },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,27,43,0.5)' },
  sheet: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'white' },
});

export default LeadTasks;
