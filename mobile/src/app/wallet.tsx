import { Redirect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ReportDialog } from '@/components/ReportDialog';
import { Badge, Banner, Body, Button, Card, EmptyState, Header, Icon, LoadingView, Page, Screen, Title } from '@/components/ui';
import { getSettings, getWallet, reportContent } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, friendlyError, signedAmount } from '@/lib/format';
import type { AppSettings, GiftType, PointTransaction } from '@/lib/types';
import { colors, fonts, GIFT_INFO, radius, shadow, space } from '@/theme';

const TX_REASONS = ['Wrong points amount', 'Points are missing', 'I did not send this gift', 'Other'];

const KIND_LABEL: Record<string, string> = {
  welcome_grant: 'Welcome Balance',
  moment_award: 'Approved Moment Upload',
  reaction_award: 'New Reaction Reward',
  gift_sent: 'Gift Sent',
  reversal: 'Points Reversal',
  admin_adjustment: 'Balance Adjustment',
};

const GIFT_TILES: { type: GiftType; bg: string; fg: string }[] = [
  { type: 'rose', bg: colors.blush, fg: colors.onBlush },
  { type: 'sunflower', bg: colors.lime, fg: colors.onLime },
  { type: 'bouquet', bg: colors.teal, fg: colors.onTeal },
];

export default function WalletScreen() {
  const { loading: authLoading, session, profile } = useAuth();
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reporting, setReporting] = useState<PointTransaction | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    setError('');
    try {
      const [wallet, config] = await Promise.all([getWallet(session.user.id), getSettings()]);
      setBalance(wallet.balance);
      setTransactions(wallet.transactions);
      setSettings(config);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;

  return (
    <Screen>
      <Header title="Wallet" />
      <Page refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} contentStyle={{ paddingTop: 16, gap: space.lg }}>
        {loading ? (
          <View style={{ alignItems: 'center', paddingVertical: 48 }}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : (
          <>
            {error ? <Banner kind="error" message={error} /> : null}
            {notice ? <Banner kind="success" message={notice} /> : null}

            <View style={styles.balanceCard}>
              <Text style={styles.balanceLabel}>Points Wallet</Text>
              <Text style={styles.balanceValue}>{balance} PTS</Text>
              <Text style={styles.balanceNote}>Spend on virtual gifts</Text>
              <Text style={styles.balanceFine}>
                Points are earned inside LOOMA. They have no cash value. They cannot be bought, sold, traded, or paid out.
              </Text>
            </View>

            <Card style={{ gap: 10 }}>
              <Title size={22}>How points work</Title>
              <RuleRow label="Finish onboarding" value={`+${settings?.welcome_grant ?? 100} ONCE`} />
              <RuleRow label="Get a moment approved" value={`+${settings?.moment_award ?? 10}`} />
              <RuleRow label="New reaction on your moment" value={`+${settings?.reaction_award ?? 2}`} />
              <RuleRow label="Daily earning cap" value={`${settings?.daily_earn_cap ?? 100} PTS`} />
              <RuleRow label="Upload limit" value={`${settings?.upload_daily_limit ?? 5} / DAY`} />
              <View style={{ height: 2, backgroundColor: colors.ink, marginVertical: 4 }} />
              <Text style={styles.sectionMini}>Virtual gifts</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {GIFT_TILES.map((tile) => (
                  <View key={tile.type} style={[styles.giftTile, { backgroundColor: tile.bg }]}>
                    <Icon name="flower-outline" size={20} color={tile.fg} />
                    <Text style={{ fontFamily: fonts.bold, fontSize: 13, lineHeight: 17, color: tile.fg }}>
                      {GIFT_INFO[tile.type].name}
                    </Text>
                    <Text style={{ fontFamily: fonts.monoBold, fontSize: 11.5, lineHeight: 15, color: tile.fg }}>
                      {settings?.gift_costs[tile.type] ?? 0} PTS
                    </Text>
                  </View>
                ))}
              </View>
              <Body muted style={{ fontSize: 12, lineHeight: 17, marginTop: 2 }}>
                Points are only awarded by LOOMA servers after checks. Self-views, repeated views, bot activity, duplicate
                photos, spam, and reaction rings earn nothing. A gift never means someone owes you a reply.
              </Body>
            </Card>

            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <Title size={22}>Recent activity</Title>
                <Text style={styles.monoMeta}>LEDGER</Text>
              </View>
              {transactions.length === 0 ? (
                <EmptyState icon="receipt-outline" title="No activity yet" message="Your points history will show here." />
              ) : (
                <View style={styles.ledger}>
                  {transactions.map((tx, index) => (
                    <View key={tx.id} style={[styles.txRow, index > 0 && styles.txDivider]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={styles.txTitle}>{KIND_LABEL[tx.kind] ?? 'Points'}</Text>
                          <Text style={styles.txSub}>
                            {formatDateTime(tx.created_at)} · {tx.reason}
                          </Text>
                        </View>
                        <Text style={[styles.txAmount, tx.amount > 0 ? { color: colors.success } : { color: colors.ink }]}>
                          {signedAmount(tx.amount)} PTS
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                        <Button title="Report a problem" variant="ghost" small onPress={() => setReporting(tx)} />
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <Body muted style={{ fontSize: 12 }}>
              Signed in as @{profile?.username ?? ''}. Points have no real-world value. LOOMA never charges money for
              points.
            </Body>
          </>
        )}
      </Page>

      <ReportDialog
        visible={Boolean(reporting)}
        title="Report a transaction problem"
        reasons={TX_REASONS}
        submitLabel="Send report"
        onClose={() => setReporting(null)}
        onSubmit={async (reason, details) => {
          if (!reporting) return;
          await reportContent({ targetType: 'transaction', targetId: reporting.id, reason, details });
          setNotice('Thanks. The safety team will review this transaction.');
        }}
      />
    </Screen>
  );
}

function RuleRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md, alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: colors.ink, flex: 1 }}>{label}</Text>
      <Badge label={value} tone="neutral" />
    </View>
  );
}

const styles = StyleSheet.create({
  balanceCard: {
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    padding: 16,
    gap: 4,
    ...shadow,
  },
  balanceLabel: { fontFamily: fonts.monoBold, fontSize: 11, lineHeight: 15, letterSpacing: 0.4, color: colors.onLime, textTransform: 'uppercase' },
  balanceValue: { fontFamily: fonts.display, fontSize: 46, lineHeight: 50, color: colors.ink, letterSpacing: 0.5 },
  balanceNote: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 18, color: colors.onLime },
  balanceFine: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.onLime, marginTop: 8 },
  sectionMini: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink },
  giftTile: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  monoMeta: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, color: colors.muted },
  ledger: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...shadow,
  },
  txRow: { paddingHorizontal: 12, paddingVertical: 11, gap: 8 },
  txDivider: { borderTopWidth: 2, borderTopColor: colors.ink },
  txTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 19, color: colors.ink },
  txSub: { fontFamily: fonts.mono, fontSize: 10.5, lineHeight: 15, color: colors.muted },
  txAmount: { fontFamily: fonts.monoBold, fontSize: 12.5, lineHeight: 17 },
});
