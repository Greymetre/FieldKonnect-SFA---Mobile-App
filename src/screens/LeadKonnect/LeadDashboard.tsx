import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Dropdown } from 'react-native-element-dropdown';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle, Path } from 'react-native-svg';
import { getLeadDashboardApi, markLeadDraftSentApi } from '../../api/query/LeadApi';
import AppText from '../../components/AppText/AppText';
import CustomerCalendar from '../../components/CustomCalendar/CalendarPopupView';
import IosDateRangePicker from '../../components/DatePicker/IosDateRangePicker';
import { useAppSelector } from '../../components/redux/Store';
import { colors } from '../../utils/Colors';
import { fonts } from '../../utils/typography';
import { GrowBar, Reveal, RiseUp, useCountUp, useViewport, ViewportProvider } from './dashboardMotion';
import { apiErrorMessage } from './usePlivoCall';

const INK = '#202432';
const MUTED = '#687086';
const CONNECTED = '#2A78D6';
const NOT_CONNECTED = '#EB6834';
const TRACK = '#EDF0F6';
const PROGRESS_COLORS: Record<string, string> = { all_called: '#0F9D6E', partial: '#D98A00', not_called: CONNECTED, no_phone: '#B6BECC' };
const TONES: Record<string, string> = { good: '#0F9D6E', warn: '#D98A00', bad: '#D92D20', info: '#0EA5E9', muted: '#98A2B3' };
// [text, background]
const TAGS: Record<string, [string, string]> = {
  good: ['#047857', '#D1FAE5'], warn: ['#B45309', '#FEF3C7'], bad: ['#B42318', '#FEE4E2'], info: ['#0369A1', '#E0F2FE'], muted: ['#566078', '#EEF1F6'],
};

const BLUE = '#2A78D6';
const VIOLET = '#7C5CE0';
const SKY = '#0E9BD8';
const GREEN = '#0F9D6E';
const AMBER = '#D98A00';
const ORANGE = '#E2612B';
const RED = '#D92D20';
const PINK = '#D6409F';
const FUNNEL_COLORS = [BLUE, SKY, GREEN, VIOLET, ORANGE];
const AVATARS = [BLUE, VIOLET, GREEN, ORANGE, PINK, SKY];

/** Lead types keep their colour whatever their position in the list. */
const typeColor = (label: string) => {
  const name = label.toLowerCase();
  if (name.includes('not interested') || name.includes('reject')) return RED;
  if (name.includes('hot')) return ORANGE;
  if (name.includes('warm')) return AMBER;
  if (name.includes('cold')) return SKY;
  if (name.includes('new')) return VIOLET;
  if (name.includes('pending')) return PINK;
  if (name.includes('convert') || name.includes('won') || name.includes('interested')) return GREEN;
  return '#7B8499';
};

const ICONS = {
  people: 'M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-2a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6',
  star: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.200 9.400l6.100-.800L12 3z',
  phone: 'M7 3l3 4-2 2c1.500 3 3.500 5 7 7l2-2 4 3-1 3c-.4 1-1.500 1.500-2.500 1.200C9 18.500 5.500 15 2.800 6.500 2.500 5.500 3 4.400 4 4l3-1z',
  percent: 'M19 5L5 19M7 9a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  check: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12l3 3 5-6',
  draft: 'M6 3h8l4 4v14H6V3zM9 12h6M9 16h4',
  calendar: 'M4 6h16v15H4V6zM8 3v5M16 3v5M4 11h16',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  mail: 'M3 6h18v13H3V6zM3 7l9 7 9-7',
  alert: 'M12 4L2.500 20h19L12 4zM12 10v4M12 17v.1',
  note: 'M4 6h16M4 11h16M4 16h7M15 19l5-5',
  trend: 'M3 17l6-6 4 4 8-9M15 6h6v6',
  funnel: 'M3 5h18l-7 8v6l-4 2v-8L3 5z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1',
};
type IconName = keyof typeof ICONS;

const apiDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const shortDate = (date: Date) => date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const daysFrom = (date: Date, days: number) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
const lastDays = (days: number) => ({ from: daysFrom(new Date(), 1 - days), to: new Date() });
const number = (value: any) => Number(value || 0).toLocaleString('en-IN');
const percent = (part: any, whole: any) => (Number(whole) > 0 ? Math.round((Number(part) * 100) / Number(whole)) : 0);
const talkTime = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Lead Management > Lead Dashboard, like the CRM. Needs the "lead_dashboard"
 * permission; managers see their reporting team, admins everyone.
 */
const LeadDashboard = ({ navigation }: any) => {
  const { user } = useAppSelector(state => state.auth);
  const canOpenCalls = user?.call_management === true || Number(user?.call_management) === 1;

  const [range, setRange] = useState<{ from: Date; to: Date }>(() => lastDays(30));
  const [quickDays, setQuickDays] = useState<number | null>(30);
  const [userId, setUserId] = useState<any>('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(0);
  const { height } = useWindowDimensions();
  const { viewport, onScroll, onContentLayout } = useViewport(height);

  const [showDates, setShowDates] = useState(false);
  const [draftStart, setDraftStart] = useState<Date | null>(null);
  const [draftEnd, setDraftEnd] = useState<Date | null>(null);
  const [rangeType, setRangeType] = useState('custom');
  const [draftsTab, setDraftsTab] = useState<'' | 'approved' | 'feedback'>('');
  const [sendingId, setSendingId] = useState<any>(null);

  const load = useCallback(async (isRefresh = false) => {
    const requestId = ++requestRef.current;
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      setError('');
      const response = await getLeadDashboardApi({ from: apiDate(range.from), to: apiDate(range.to), user_id: userId || undefined });
      if (requestId === requestRef.current) setData(response?.data?.data || null);
    } catch (requestError: any) {
      if (requestId !== requestRef.current) return;
      setData(null);
      setError(requestError?.response?.status === 403 ? 'You do not have permission to view the Lead Dashboard.' : apiErrorMessage(requestError, 'Unable to load the dashboard.'));
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [range, userId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const pickDays = (days: number) => {
    setQuickDays(days);
    setRange(lastDays(days));
  };
  const applyDates = (start: Date | null, end: Date | null) => {
    setShowDates(false);
    if (!start || !end) return;
    setQuickDays(null);
    setRange({ from: start, to: end });
  };
  const openDates = () => {
    setDraftStart(range.from);
    setDraftEnd(range.to);
    setShowDates(true);
  };

  const today = new Date();
  const userName = data?.users?.find((item: any) => String(item.id) === String(userId))?.name;
  const openCalls = (params: { status?: string; from: Date; to: Date }) => canOpenCalls
    ? () => navigation.navigate('CallHistory', { status: params.status, startDate: apiDate(params.from), endDate: apiDate(params.to), userId: userId || undefined, userName })
    : undefined;
  const openTasks = (params: { status?: string; from?: Date; to?: Date } = {}) => () => navigation.navigate('LeadTasks', {
    scope: 'all', status: params.status, startDate: params.from && apiDate(params.from), endDate: params.to && apiDate(params.to), userId: userId || undefined,
  });
  const openLead = (leadId: any, company?: string) => navigation.navigate('LeadDetails', { lead: { id: leadId, name: company, company_name: company } });

  const markSent = (draft: any) => Alert.alert('Mark this draft as sent?', draft.company, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Mark as sent', onPress: async () => {
        try {
          setSendingId(draft.id);
          await markLeadDraftSentApi(draft.id);
          setData((current: any) => current && {
            ...current,
            approved_drafts: current.approved_drafts.filter((item: any) => item.id !== draft.id),
            actions: { ...current.actions, drafts: Math.max(0, current.actions.drafts - 1) },
          });
        } catch (requestError: any) {
          Alert.alert('Unable to update', apiErrorMessage(requestError, 'Please try again.'));
        } finally {
          setSendingId(null);
        }
      },
    },
  ]);

  const kpis = data?.kpis || {};
  const actions = data?.actions || {};
  const drafts = (draftsTab === 'feedback' ? data?.feedback_drafts : data?.approved_drafts) || [];

  return (
    <View style={styles.container}>
      <ScrollView onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}>
        <View style={styles.chips}>
          {[7, 30, 90].map(days => (
            <Pressable key={days} style={[styles.chip, quickDays === days && styles.chipActive]} onPress={() => pickDays(days)}>
              <AppText size={12.5} color={quickDays === days ? 'white' : '#4F586D'} family="InterBold">{days} days</AppText>
            </Pressable>
          ))}
          <Pressable style={[styles.chip, { flex: 1 }, quickDays === null && styles.chipActive]} onPress={openDates}>
            <AppText size={12.5} color={quickDays === null ? 'white' : '#4F586D'} family="InterBold" numLines={1}>Custom dates</AppText>
          </Pressable>
        </View>
        <Dropdown
          style={styles.dropdown}
          data={[{ name: 'All users', id: '' }, ...(data?.users || [])]}
          labelField="name"
          valueField="id"
          value={userId}
          search={(data?.users?.length || 0) > 8}
          searchPlaceholder="Search user"
          placeholder={userName || 'All users'}
          onChange={item => setUserId(item.id)}
          placeholderStyle={styles.dropdownText}
          selectedTextStyle={styles.dropdownText}
          itemTextStyle={styles.dropdownText}
          inputSearchStyle={styles.dropdownText}
        />
        <AppText size={12} color={MUTED} family="InterMedium">{shortDate(range.from)} – {shortDate(range.to)} · compared with the previous period</AppText>

        {!data ? (
          loading
            ? <ActivityIndicator size="large" color={colors.blue} style={{ marginTop: 60 }} />
            : (
              <View style={styles.errorBox}>
                <AppText size={14} color={MUTED} family="InterMedium" align="center">{error || 'No data.'}</AppText>
                <Pressable style={styles.button} onPress={() => load()}><AppText size={13} color="white" family="InterBold">Try again</AppText></Pressable>
              </View>
            )
        ) : (
          <ViewportProvider value={viewport}>
          <View onLayout={onContentLayout} style={[styles.body, loading && { opacity: 0.5 }]}>
            <Reveal>
              <LinearGradient colors={['#2F4A9E', '#5B4BC4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.todayCard}>
                {/* Padding sits on this view: the gradient is drawn inside its own padding. */}
                <View style={styles.todayInner}>
                <View style={styles.todayTitle}>
                  <Icon name="calendar" color="white" size={16} />
                  <AppText size={15} color="white" family="InterBold">Today</AppText>
                </View>
                <View style={styles.todayRow}>
                  {[['Calls', 'calls'], ['Connected', 'connected'], ['New leads', 'new_leads'], ['Tasks due', 'tasks_due']].map(([label, key]) => (
                    <View key={key} style={styles.todayItem}>
                      <CountUp size={20} color="white" value={Number(data.today_stats?.[key] || 0)} />
                      <AppText size={11} color="white" family="InterMedium" numLines={1}>{label}</AppText>
                    </View>
                  ))}
                </View>
                </View>
              </LinearGradient>
            </Reveal>

            <View style={styles.grid}>
              <Tile index={0} color={BLUE} icon="people" label="Total leads" value={Number(kpis.total_leads || 0)} sub={`${number(kpis.converted_leads)} converted`} />
              <Tile index={1} color={VIOLET} icon="star" label="New leads" value={Number(kpis.new_leads || 0)} sub="in this period" delta={kpis.new_leads_delta} />
              <Tile index={2} color={SKY} icon="phone" label="Calls made" value={Number(kpis.calls_made || 0)} sub={`${number(kpis.calls_connected)} connected`} delta={kpis.calls_made_delta} onPress={openCalls({ from: range.from, to: range.to })} />
              <Tile index={3} color={GREEN} icon="percent" label="Connect rate" value={Number(kpis.connect_rate || 0)} suffix="%" sub={`talk ${talkTime(Number(kpis.talk_seconds || 0))}`} delta={kpis.connect_rate_delta} onPress={openCalls({ status: 'connected', from: range.from, to: range.to })} />
              <Tile index={4} color={AMBER} icon="check" label="Open tasks" value={Number(kpis.open_tasks || 0)} sub={`${number(kpis.overdue_tasks)} overdue`} alert={kpis.overdue_tasks > 0} onPress={openTasks()} />
              <Tile index={5} color={ORANGE} icon="draft" label="Drafts to approve" value={Number(kpis.pending_drafts || 0)} sub="Email & LinkedIn" onPress={data.can_approve_drafts ? () => navigation.navigate('DraftApprovals') : undefined} />
            </View>

            <AppText size={16} color={INK} family="InterBold">Action center</AppText>
            <View style={styles.grid}>
              <Tile index={6} color={SKY} icon="calendar" label="Tasks due today" value={Number(actions.due_today || 0)} sub="Planned today" onPress={openTasks({ from: today, to: today })} />
              <Tile index={7} color={VIOLET} icon="clock" label="Upcoming tasks" value={Number(actions.upcoming || 0)} sub="Next 7 days" onPress={openTasks({ from: daysFrom(today, 1), to: daysFrom(today, 7) })} />
              <Tile index={8} color={GREEN} icon="phone" label="Connected today" value={Number(actions.connected_today || 0)} sub="Answered calls" onPress={openCalls({ status: 'connected', from: today, to: today })} />
              <Tile index={9} color={BLUE} icon="mail" label="Drafts approved" value={Number(actions.drafts || 0)} sub={actions.need_changes > 0 ? `${number(actions.need_changes)} need changes` : 'Ready to send'} onPress={() => setDraftsTab('approved')} />
              <Tile index={10} color={RED} icon="alert" label="Overdue tasks" value={Number(actions.overdue || 0)} sub="Not completed" alert={actions.overdue > 0} onPress={openTasks({ status: 'overdue' })} />
              <Tile index={11} color={PINK} icon="note" label="Calls without remark" value={Number(actions.no_remark || 0)} sub="Outcome not saved" onPress={openCalls({ status: 'no_remark', from: range.from, to: range.to })} />
            </View>

            <TrendCard trend={data.trend || []} />

            <Card color={VIOLET} icon="funnel" title="Lead funnel" note="All leads">
              {(data.funnel || []).map((step: any, index: number) => (
                <BarRow key={step.label} label={step.label} hint={step.hint} value={step.total} max={data.funnel[0]?.total} whole={data.funnel[0]?.total} color={FUNNEL_COLORS[index % FUNNEL_COLORS.length]} />
              ))}
            </Card>

            <ProgressCard progress={data.progress || []} />

            <Card color={ORANGE} icon="list" title="Call outcomes" note={`${number(kpis.calls_made)} calls`}>
              {data.outcomes?.length ? data.outcomes.map((row: any) => (
                <BarRow key={row.label} label={row.label} value={row.total} max={data.outcomes[0].total} whole={kpis.calls_made} color={TONES[row.tone] || TONES.info} />
              )) : <Empty text="No calls in this period." />}
            </Card>

            <Card color={PINK} icon="star" title="Leads by type" note="All leads">
              {data.by_type?.length ? data.by_type.map((row: any) => (
                <BarRow key={row.label} label={row.label} value={row.total} max={data.by_type[0].total} whole={kpis.total_leads} color={typeColor(row.label)} />
              )) : <Empty text="No leads yet." />}
            </Card>

            <Card color={GREEN} icon="people" title="Team performance" note="Calls in this period">
              {data.agents?.length ? data.agents.map((agent: any, index: number) => (
                <View key={`${agent.name}-${index}`} style={[styles.row, index > 0 && styles.divider, { flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
                  <View style={styles.agentHead}>
                    <Avatar name={agent.name} />
                    <View style={{ flex: 1, gap: 5 }}>
                      <AppText size={14} color={INK} family="InterBold" numLines={1}>{index + 1}. {agent.name}</AppText>
                      <View style={styles.track}><GrowBar percent={percent(agent.called, agent.leads)} style={[styles.fill, { backgroundColor: GREEN }]} /></View>
                    </View>
                  </View>
                  <View style={styles.agentStats}>
                    <Stat label="Leads" value={number(agent.leads)} />
                    <Stat label="Leads called" value={`${percent(agent.called, agent.leads)}%`} />
                    <Stat label="Calls" value={number(agent.calls)} />
                    <Stat label="Connected" value={`${number(agent.connected)}${agent.calls ? ` (${percent(agent.connected, agent.calls)}%)` : ''}`} />
                    <Stat label="Open tasks" value={number(agent.open_tasks)} />
                    <Stat label="Overdue" value={number(agent.overdue)} alert={agent.overdue > 0} />
                  </View>
                </View>
              )) : <Empty text="No assigned leads yet." />}
            </Card>

            <Card color={SKY} icon="phone" title="Recent calls" onViewAll={canOpenCalls ? () => navigation.navigate('CallHistory', { userId: userId || undefined, userName }) : undefined}>
              {data.recent_calls?.length ? data.recent_calls.map((call: any, index: number) => (
                <Pressable key={call.id} style={[styles.row, index > 0 && styles.divider]} onPress={() => navigation.navigate('CallDetails', { callLogId: call.id })}>
                  <Avatar name={call.agent} />
                  <View style={{ flex: 1 }}>
                    <AppText size={13.5} color={INK} family="InterBold" numLines={1}>{call.name}</AppText>
                    <AppText size={12} color={MUTED} family="InterMedium" numLines={1}>{[call.company_name, call.agent].filter(Boolean).join(' · ')}</AppText>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Tag label={call.label} tone={call.tone} />
                    <AppText size={11} color={MUTED} family="InterMedium">{call.ago}</AppText>
                  </View>
                </Pressable>
              )) : <Empty text="No calls yet." />}
            </Card>

            <Card color={AMBER} icon="calendar" title="Follow-ups" onViewAll={openTasks()}>
              {data.follow_ups?.length ? data.follow_ups.map((task: any, index: number) => (
                <Pressable key={task.id} disabled={!task.lead_id} style={[styles.row, index > 0 && styles.divider]} onPress={() => openLead(task.lead_id, task.company_name)}>
                  <View style={[styles.dateBox, task.overdue && { backgroundColor: '#FEE4E2' }]}>
                    <AppText size={15} color={task.overdue ? '#B42318' : INK} family="InterBold">{task.day || '–'}</AppText>
                    <AppText size={10.5} color={task.overdue ? '#B42318' : MUTED} family="InterMedium">{task.month || ''}</AppText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText size={13.5} color={INK} family="InterBold" numLines={2}>{task.description}</AppText>
                    <AppText size={12} color={MUTED} family="InterMedium" numLines={1}>{[task.company_name, task.assigned_to || 'Unassigned', task.time].filter(Boolean).join(' · ')}</AppText>
                  </View>
                  {task.overdue ? <Tag label="Overdue" tone="bad" /> : null}
                </Pressable>
              )) : <Empty text="Nothing due in the next 7 days." />}
              {data.follow_up_total > (data.follow_ups?.length || 0) ? (
                <AppText size={12.5} color={colors.blue} family="InterBold" style={{ marginTop: 10 }} onPress={openTasks()}>View all {number(data.follow_up_total)} follow-ups</AppText>
              ) : null}
            </Card>
          </View>
          </ViewportProvider>
        )}
      </ScrollView>

      <Modal visible={Boolean(draftsTab)} transparent animationType="slide" onRequestClose={() => setDraftsTab('')}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheet, { maxHeight: '85%' }]}>
            <View style={styles.cardHead}>
              <AppText size={18} color={INK} family="InterBold">Drafts</AppText>
              <AppText size={14} color={colors.blue} family="InterBold" onPress={() => setDraftsTab('')}>Close</AppText>
            </View>
            <View style={styles.chips}>
              <Pressable style={[styles.chip, { flex: 1 }, draftsTab === 'approved' && styles.chipActive]} onPress={() => setDraftsTab('approved')}>
                <AppText size={12.5} color={draftsTab === 'approved' ? 'white' : '#4F586D'} family="InterBold">To send ({number(actions.drafts)})</AppText>
              </Pressable>
              <Pressable style={[styles.chip, { flex: 1 }, draftsTab === 'feedback' && styles.chipActive]} onPress={() => setDraftsTab('feedback')}>
                <AppText size={12.5} color={draftsTab === 'feedback' ? 'white' : '#4F586D'} family="InterBold">Need changes ({number(actions.need_changes)})</AppText>
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: 8 }}>
              {drafts.length ? drafts.map((draft: any, index: number) => (
                <View key={draft.id} style={[styles.draft, index > 0 && styles.divider]}>
                  <View style={styles.cardHead}>
                    <AppText size={14} color={INK} family="InterBold" numLines={1} style={{ flex: 1 }}>{draft.company}{draft.lead_code ? ` · ${draft.lead_code}` : ''}</AppText>
                    <Tag label={draft.type} tone={draftsTab === 'feedback' ? 'warn' : 'good'} />
                  </View>
                  <AppText size={12} color={MUTED} family="InterMedium">
                    {[draft.writer && `By ${draft.writer}`, draft.contact && `For ${draft.contact}`, `${draftsTab === 'feedback' ? 'Feedback from' : 'Approved by'} ${draft.by || 'Approver'}`, draft.at].filter(Boolean).join(' · ')}
                  </AppText>
                  {draft.feedback ? <AppText size={13} color={INK} family="InterRegular">{draft.feedback}</AppText> : null}
                  <View style={styles.draftActions}>
                    {draft.lead_id ? (
                      <Pressable style={styles.buttonLight} onPress={() => { setDraftsTab(''); openLead(draft.lead_id, draft.company); }}>
                        <AppText size={13} color={colors.blue} family="InterBold">Open lead</AppText>
                      </Pressable>
                    ) : null}
                    {draft.can_send ? (
                      <Pressable style={[styles.button, sendingId !== null && { opacity: 0.6 }]} disabled={sendingId !== null} onPress={() => markSent(draft)}>
                        <AppText size={13} color="white" family="InterBold">Mark as sent</AppText>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              )) : <Empty text={draftsTab === 'feedback' ? 'No drafts need changes.' : 'No approved drafts waiting to be sent.'} />}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {Platform.OS === 'ios' ? (
        <Modal visible={showDates} transparent animationType="slide" onRequestClose={() => setShowDates(false)}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setShowDates(false)}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <AppText size={18} color={INK} family="InterBold" style={{ marginBottom: 12 }}>Select dates</AppText>
              <IosDateRangePicker startDate={draftStart} endDate={draftEnd} onChange={(start, end) => { setDraftStart(start); setDraftEnd(end); }} />
              <View style={styles.draftActions}>
                <Pressable style={styles.buttonLight} onPress={() => setShowDates(false)}><AppText size={13} color={colors.blue} family="InterBold">Cancel</AppText></Pressable>
                <Pressable style={[styles.button, !(draftStart && draftEnd) && { opacity: 0.5 }]} disabled={!(draftStart && draftEnd)} onPress={() => applyDates(draftStart, draftEnd)}><AppText size={13} color="white" family="InterBold">Apply</AppText></Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : (
        <CustomerCalendar showCal={showDates} setShowCal={setShowDates} range={rangeType} setRange={setRangeType} minimumDate={null} initialStartDate={range.from} initialEndDate={range.to} onApplyClick={(start, end, type) => { setRangeType(type || 'custom'); applyDates(start, end); }} />
      )}
    </View>
  );
};

/** Calls (connected / not connected) or new leads per day. Tap a day to read its numbers. */
const TrendCard = ({ trend }: { trend: any[] }) => {
  const [mode, setMode] = useState<'calls' | 'leads'>('calls');
  const [selected, setSelected] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const valueOf = (point: any) => (mode === 'calls' ? point.calls : point.total);
  const total = trend.reduce((sum, point) => sum + valueOf(point), 0);
  const max = Math.max(1, ...trend.map(valueOf));
  const point = selected !== null ? trend[selected] : null;
  const caption = point
    ? mode === 'calls'
      ? `${point.full}: ${number(point.calls)} calls (${number(point.connected)} connected, ${number(point.missed)} not)`
      : `${point.full}: ${number(point.total)} new leads`
    : `${number(total)} ${mode === 'calls' ? 'calls' : 'new leads'} · ${(total / Math.max(1, trend.length)).toFixed(1)} avg / day · peak ${number(max === 1 && !total ? 0 : max)}`;

  return (
    <Card color={BLUE} icon="trend" title="Activity trend">
      <View style={styles.chips}>
        {([['calls', 'Calls per day'], ['leads', 'New leads per day']] as ['calls' | 'leads', string][]).map(([key, label]) => (
          <Pressable key={key} style={[styles.chip, mode === key && styles.chipActive]} onPress={() => setMode(key)}>
            <AppText size={12} color={mode === key ? 'white' : '#4F586D'} family="InterBold">{label}</AppText>
          </Pressable>
        ))}
      </View>
      <AppText size={12} color={INK} family="InterSemiBold" style={{ marginTop: 10, minHeight: 32 }}>{caption}</AppText>
      <Pressable
        accessibilityLabel={caption}
        style={styles.columns}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        onPress={event => {
          if (!width || !trend.length) return;
          const index = Math.min(trend.length - 1, Math.max(0, Math.floor((event.nativeEvent.locationX / width) * trend.length)));
          setSelected(current => (current === index ? null : index));
        }}
      >
        {/* Touches must land on the plot itself so locationX is measured from its left edge. */}
        <RiseUp trigger={`${mode}-${trend[0]?.full}-${trend.length}-${total}`} style={[styles.columnsInner, { gap: trend.length > 45 ? 1 : 2 }]}>
          {trend.map((item, index) => (
            <View key={item.full} style={[styles.column, selected !== null && selected !== index && { opacity: 0.35 }]}>
              {mode === 'calls' ? (
                <>
                  {item.missed > 0 ? <View style={[styles.bar, { height: `${(item.missed * 100) / max}%`, backgroundColor: NOT_CONNECTED }]} /> : null}
                  {item.connected > 0 ? <View style={[item.missed > 0 ? styles.barStacked : styles.bar, { height: `${(item.connected * 100) / max}%`, backgroundColor: CONNECTED }]} /> : null}
                </>
              ) : item.total > 0 ? <View style={[styles.bar, { height: `${(item.total * 100) / max}%`, backgroundColor: CONNECTED }]} /> : null}
            </View>
          ))}
        </RiseUp>
      </Pressable>
      <View style={styles.cardHead}>
        <AppText size={11} color={MUTED} family="InterMedium">{trend[0]?.date}</AppText>
        <AppText size={11} color={MUTED} family="InterMedium">{trend[trend.length - 1]?.date}</AppText>
      </View>
      {mode === 'calls' ? (
        <View style={styles.legendRow}>
          <Legend color={CONNECTED} label="Connected" />
          <Legend color={NOT_CONNECTED} label="Not connected" />
        </View>
      ) : null}
    </Card>
  );
};

const ProgressCard = ({ progress }: { progress: any[] }) => {
  const total = progress.reduce((sum, part) => sum + part.total, 0);
  return (
    <Card color={GREEN} icon="phone" title="Calling progress" note={`${number(total)} leads`}>
      {total ? (
        <View style={styles.donutRow}>
          <Donut progress={progress} total={total} />
          <View style={{ flex: 1, gap: 9 }}>
            {progress.map(part => (
              <View key={part.key} style={styles.cardHead}>
                <View style={{ flex: 1 }}><Legend color={PROGRESS_COLORS[part.key]} label={part.label} /></View>
                <AppText size={12.5} color={INK} family="InterBold">{number(part.total)} <AppText size={11} color={MUTED} family="InterMedium">{percent(part.total, total)}%</AppText></AppText>
              </View>
            ))}
          </View>
        </View>
      ) : <Empty text="No leads yet." />}
    </Card>
  );
};

const Donut = ({ progress, total }: { progress: any[]; total: number }) => {
  const started = progress.filter(part => part.key === 'all_called' || part.key === 'partial').reduce((sum, part) => sum + part.total, 0);
  const sweep = useCountUp(100, 1000) / 100;
  const radius = 46;
  const length = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <View style={styles.donut}>
      <Svg width={110} height={110} viewBox="0 0 110 110">
        <Circle cx={55} cy={55} r={radius} fill="none" stroke={TRACK} strokeWidth={15} />
        {sweep > 0 ? progress.filter(part => part.total > 0).map(part => {
          const share = (part.total / total) * length * sweep;
          const start = offset;
          offset += share;
          const visible = part.total === total ? share : Math.max(1, share - 2);
          return <Circle key={part.key} cx={55} cy={55} r={radius} fill="none" stroke={PROGRESS_COLORS[part.key]} strokeWidth={15} strokeDasharray={`${visible} ${length}`} strokeDashoffset={-start} transform="rotate(-90 55 55)" />;
        }) : null}
      </Svg>
      <View style={styles.donutCenter}>
        <AppText size={18} color={INK} family="InterBold">{Math.round(percent(started, total) * sweep)}%</AppText>
        <AppText size={10.5} color={MUTED} family="InterMedium">started</AppText>
      </View>
    </View>
  );
};

const Icon = ({ name, color, size = 18 }: { name: IconName; color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={ICONS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>
);

const CountUp = ({ value, suffix = '', size, color }: { value: number; suffix?: string; size: number; color: string }) => (
  <AppText size={size} color={color} family="InterBold" numLines={1}>{number(Math.round(useCountUp(value)))}{suffix}</AppText>
);

/** Initials on a colour that always stays with the same person. */
const Avatar = ({ name }: { name?: string }) => {
  const text = String(name || '?').trim();
  const color = AVATARS[[...text].reduce((hash, char) => (hash * 33 + char.charCodeAt(0)) % 9973, 7) % AVATARS.length];
  const initials = text.split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase();
  return <View style={[styles.avatar, { backgroundColor: color + '1F' }]}><AppText size={12} color={color} family="InterBold">{initials}</AppText></View>;
};

const Card = ({ title, icon, color, note, onViewAll, children }: { title: string; icon: IconName; color: string; note?: string; onViewAll?: () => void; children: React.ReactNode }) => (
  <Reveal onScroll style={styles.card}>
    <View style={[styles.cardHead, { marginBottom: 12 }]}>
      <View style={[styles.iconBox, { backgroundColor: color + '1F' }]}><Icon name={icon} color={color} size={16} /></View>
      <AppText size={15} color={INK} family="InterBold" style={{ flex: 1 }}>{title}</AppText>
      {onViewAll ? <AppText size={12.5} color={colors.blue} family="InterBold" onPress={onViewAll}>View all</AppText>
        : note ? <AppText size={12} color={MUTED} family="InterMedium">{note}</AppText> : null}
    </View>
    {children}
  </Reveal>
);

type TileProps = { index: number; color: string; icon: IconName; label: string; value: number; suffix?: string; sub: string; delta?: { direction: string; label: string } | null; alert?: boolean; onPress?: () => void };
const Tile = ({ index, color, icon, label, value, suffix, sub, delta, alert, onPress }: TileProps) => (
  <Reveal delay={60 + index * 45} style={styles.tileWrap}>
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} style={({ pressed }) => [styles.tile, { backgroundColor: color + '12', borderColor: color + '33' }, pressed && { transform: [{ scale: 0.96 }] }]} onPress={onPress}>
      <View style={[styles.tileBar, { backgroundColor: color }]} />
      <View style={styles.cardHead}>
        <View style={[styles.iconBox, { backgroundColor: color }]}><Icon name={icon} color="white" size={16} /></View>
        <AppText size={12} color="#4F586D" family="InterSemiBold" numLines={2} style={{ flex: 1 }}>{label}</AppText>
        {onPress ? <AppText size={16} color={color} family="InterBold">›</AppText> : null}
      </View>
      <CountUp size={24} color={INK} value={value} suffix={suffix} />
      <AppText size={11.5} color={alert ? '#B42318' : '#5B6478'} family="InterMedium" numLines={1}>
        {delta ? <AppText size={11.5} color={delta.direction === 'up' ? '#047857' : '#B42318'} family="InterBold">{delta.direction === 'up' ? '↑' : '↓'} {delta.label}  </AppText> : null}
        {sub}
      </AppText>
    </Pressable>
  </Reveal>
);

const BarRow = ({ label, hint, value, max, whole, color }: { label: string; hint?: string; value: number; max: number; whole: number; color: string }) => (
  <View style={styles.barRow}>
    <View style={styles.cardHead}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <AppText size={12.5} color={INK} family="InterSemiBold" numLines={1} style={{ flex: 1 }}>{label}{hint ? <AppText size={11} color={MUTED} family="InterRegular">  {hint}</AppText> : null}</AppText>
      <AppText size={12.5} color={INK} family="InterBold">{number(value)} <AppText size={11} color={MUTED} family="InterMedium">{percent(value, whole)}%</AppText></AppText>
    </View>
    <View style={styles.track}>
      <GrowBar percent={value > 0 ? Math.max(2, (value * 100) / Math.max(1, max)) : 0} style={[styles.fill, { backgroundColor: color }]} />
    </View>
  </View>
);

const Stat = ({ label, value, alert }: { label: string; value: string; alert?: boolean }) => (
  <View style={styles.stat}>
    <AppText size={13} color={alert ? '#B42318' : INK} family="InterBold" numLines={1}>{value}</AppText>
    <AppText size={10.5} color={MUTED} family="InterMedium" numLines={1}>{label}</AppText>
  </View>
);

const Tag = ({ label, tone }: { label: string; tone: string }) => {
  const [text, background] = TAGS[tone] || TAGS.info;
  return <View style={[styles.tag, { backgroundColor: background }]}><AppText size={10.5} color={text} family="InterBold">{label}</AppText></View>;
};

const Legend = ({ color, label }: { color: string; label: string }) => (
  <View style={styles.legend}>
    <View style={[styles.legendDot, { backgroundColor: color }]} />
    <AppText size={12} color={INK} family="InterMedium" numLines={1}>{label}</AppText>
  </View>
);

const Empty = ({ text }: { text: string }) => <AppText size={13} color={MUTED} family="InterMedium" align="center" style={{ paddingVertical: 18 }}>{text}</AppText>;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3F5F9' },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  body: { gap: 12, marginTop: 4 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { height: 36, paddingHorizontal: 13, borderRadius: 10, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: colors.blue, borderColor: colors.blue },
  dropdown: { height: 42, borderRadius: 10, backgroundColor: 'white', borderWidth: 1, borderColor: '#DDE3EE', paddingHorizontal: 12 },
  dropdownText: { color: INK, fontSize: 13, fontFamily: fonts.InterMedium },
  errorBox: { marginTop: 60, gap: 14, alignItems: 'center' },
  card: { padding: 14, borderRadius: 16, backgroundColor: 'white', borderWidth: 1, borderColor: '#E7ECF4' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  todayCard: { borderRadius: 18 },
  todayInner: { padding: 16, gap: 14 },
  todayTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todayRow: { flexDirection: 'row' },
  todayItem: { flex: 1, alignItems: 'center', gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  tileWrap: { width: '48.5%' },
  tile: { flexGrow: 1, padding: 13, paddingTop: 15, borderRadius: 16, borderWidth: 1, gap: 5, overflow: 'hidden' },
  tileBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  iconBox: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  agentHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  columns: { height: 130, marginTop: 6, marginBottom: 5, borderBottomWidth: 1, borderBottomColor: '#DDE3EE' },
  columnsInner: { flex: 1, flexDirection: 'row' },
  column: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barStacked: { borderTopWidth: 1, borderTopColor: 'white' },
  legendRow: { flexDirection: 'row', gap: 16, marginTop: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendDot: { width: 9, height: 9, borderRadius: 3 },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  donut: { width: 110, height: 110 },
  donutCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  barRow: { gap: 6, marginBottom: 11 },
  track: { height: 8, borderRadius: 4, backgroundColor: TRACK, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEF1F6' },
  agentStats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  stat: { width: '33.33%', gap: 1 },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  dateBox: { width: 42, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F3F5F9', alignItems: 'center' },
  draft: { paddingVertical: 12, gap: 6 },
  draftActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
  button: { minHeight: 36, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  buttonLight: { minHeight: 36, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#EEF3FF', alignItems: 'center', justifyContent: 'center' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,27,43,0.5)' },
  sheet: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'white', gap: 10 },
});

export default LeadDashboard;
