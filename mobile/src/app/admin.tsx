import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { Badge, Banner, Body, Button, Card, EmptyState, Field, Header, LoadingView, Page, Screen, Title } from '@/components/ui';
import { adminListPendingMoments, adminListReports, adminResolveReport, adminSetMomentStatus } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError, timeAgo } from '@/lib/format';
import { getSignedUrls } from '@/lib/media';
import type { AdminReport, PendingMoment } from '@/lib/types';
import { colors, fonts, radius, space } from '@/theme';

export default function AdminScreen() {
  const { loading: authLoading, session, profile } = useAuth();
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [pending, setPending] = useState<PendingMoment[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [nextReports, nextPending] = await Promise.all([adminListReports(), adminListPendingMoments()]);
      setReports(nextReports);
      setPending(nextPending);
      setUrls(await getSignedUrls(nextPending.map((m) => m.media_path)));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile?.role === 'admin') void load();
    else setLoading(false);
  }, [load, profile?.role]);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;

  if (profile?.role !== 'admin') {
    return (
      <Screen>
        <Header title="Moderation" />
        <Page contentStyle={{ paddingTop: 24 }}>
          <EmptyState icon="shield-checkmark-outline" title="Moderators only" message="This area handles reports and content reviews." actionLabel="Back" onAction={() => router.replace('/main')} />
        </Page>
      </Screen>
    );
  }

  async function resolve(report: AdminReport, action: 'dismiss' | 'remove_content' | 'suspend_user') {
    setBusyKey(`${report.id}:${action}`);
    setError('');
    setNotice('');
    try {
      await adminResolveReport(report.id, action, note.trim());
      setNotice('Report updated. The action is saved in the audit log.');
      setNote('');
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyKey('');
    }
  }

  async function decideMoment(moment: PendingMoment, status: 'approved' | 'rejected') {
    setBusyKey(`${moment.id}:${status}`);
    setError('');
    setNotice('');
    try {
      await adminSetMomentStatus(moment.id, status, note.trim());
      setNotice(status === 'approved' ? 'Moment approved and points awarded.' : 'Moment rejected. Any award is reversed.');
      setNote('');
      await load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyKey('');
    }
  }

  return (
    <Screen>
      <Header title="Moderation" />
      <Page contentStyle={{ paddingTop: 16, gap: space.lg }}>
        <View style={{ gap: 4 }}>
          <Title size={30}>Moderation queue</Title>
          <Body muted>Review reports and held moments. Every action is written to the audit log.</Body>
        </View>

        {error ? <Banner kind="error" message={error} /> : null}
        {notice ? <Banner kind="success" message={notice} /> : null}

        <Field
          label="Moderator note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Why did you take this action?"
          maxLength={500}
        />

        <View style={{ gap: 12 }}>
          <Title size={22}>Open reports ({reports.length})</Title>
          {loading ? (
            <Body muted>Loading…</Body>
          ) : reports.length === 0 ? (
            <Card tone="low">
              <Body muted>No open reports. Nice work.</Body>
            </Card>
          ) : (
            reports.map((report) => (
              <Card key={report.id} style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Badge label={report.target_type} tone="coral" />
                  <Text style={styles.meta}>
                    from @{report.reporter_username ?? 'unknown'} · {timeAgo(report.created_at)}
                  </Text>
                </View>
                <Text style={{ fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 20, color: colors.ink }}>{report.reason}</Text>
                {report.details ? <Body muted>{report.details}</Body> : null}
                <View style={styles.previewBox}>
                  <Text style={styles.previewLabel}>REPORTED CONTENT</Text>
                  <Text style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.ink, marginTop: 3 }} numberOfLines={3}>
                    {report.target_preview || `${report.target_type} ${report.target_id}`}
                  </Text>
                  {report.target_type === 'user' ? (
                    <Button title="Open profile" variant="ghost" small onPress={() => router.push(`/profile/${report.target_id}`)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    title="Dismiss"
                    variant="ghost"
                    small
                    style={{ flexGrow: 1 }}
                    loading={busyKey === `${report.id}:dismiss`}
                    onPress={() => void resolve(report, 'dismiss')}
                  />
                  {report.target_type === 'moment' || report.target_type === 'message' ? (
                    <Button
                      title="Remove content"
                      variant="accent"
                      small
                      style={{ flexGrow: 1 }}
                      loading={busyKey === `${report.id}:remove_content`}
                      onPress={() => void resolve(report, 'remove_content')}
                    />
                  ) : null}
                  {report.target_type !== 'transaction' ? (
                    <Button
                      title="Suspend user"
                      variant="danger"
                      small
                      style={{ flexGrow: 1 }}
                      loading={busyKey === `${report.id}:suspend_user`}
                      onPress={() => void resolve(report, 'suspend_user')}
                    />
                  ) : null}
                </View>
              </Card>
            ))
          )}
        </View>

        <View style={{ gap: 12 }}>
          <Title size={22}>Held moments ({pending.length})</Title>
          {pending.length === 0 ? (
            <Card tone="low">
              <Body muted>No moments are waiting for review.</Body>
            </Card>
          ) : (
            pending.map((moment) => (
              <Card key={moment.id} style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={styles.thumb}>
                    {urls[moment.media_path] ? (
                      <Image source={{ uri: urls[moment.media_path] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    ) : null}
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontFamily: fonts.bold, color: colors.ink }}>@{moment.author_username}</Text>
                    <Text style={styles.meta}>{timeAgo(moment.created_at)}</Text>
                    <Text style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.ink }} numberOfLines={4}>
                      {moment.caption || '(no caption)'}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    title="Reject"
                    variant="danger"
                    small
                    style={{ flex: 1 }}
                    loading={busyKey === `${moment.id}:rejected`}
                    onPress={() => void decideMoment(moment, 'rejected')}
                  />
                  <Button
                    title="Approve"
                    variant="secondary"
                    small
                    style={{ flex: 1 }}
                    loading={busyKey === `${moment.id}:approved`}
                    onPress={() => void decideMoment(moment, 'approved')}
                  />
                </View>
              </Card>
            ))
          )}
        </View>
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  meta: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, color: colors.muted },
  previewBox: {
    backgroundColor: colors.low,
    borderRadius: radius.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  previewLabel: { fontFamily: fonts.monoBold, fontSize: 10.5, lineHeight: 14, letterSpacing: 0.4, color: colors.muted },
  thumb: {
    width: 84,
    height: 105,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.ink,
    overflow: 'hidden',
    backgroundColor: colors.mid,
  },
});
