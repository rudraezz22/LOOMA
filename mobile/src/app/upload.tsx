import { useVideoPlayer, VideoView } from 'expo-video';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge, Banner, Body, Button, Field, Header, Icon, LoadingView, Page, Screen, Title } from '@/components/ui';
import { getSettings, publishMoment } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/format';
import { MAX_VIDEO_SECONDS } from '@/lib/mediaRules';
import { pickImage, pickVideo, uploadMedia, type PickedImage, type PickedVideo } from '@/lib/upload';
import { compressVideo } from '@/lib/videoCompress';
import { colors, fonts, radius, shadow, space } from '@/theme';

interface PublishResult {
  moderation_status: string;
  points_awarded: number;
  ttl_hours: number;
  kind: 'image' | 'video';
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
  });
  return <VideoView player={player} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: colors.mid }} contentFit="cover" nativeControls />;
}

export default function UploadScreen() {
  const { loading: authLoading, session } = useAuth();
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [pickedVideo, setPickedVideo] = useState<PickedVideo | null>(null);
  const [caption, setCaption] = useState('');
  const [award, setAward] = useState(10);
  const [photoTtl, setPhotoTtl] = useState(48);
  const [videoTtl, setVideoTtl] = useState(72);
  const [maxVideoSeconds, setMaxVideoSeconds] = useState(MAX_VIDEO_SECONDS);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [result, setResult] = useState<PublishResult | null>(null);

  useEffect(() => {
    getSettings()
      .then((settings) => {
        setAward(settings.moment_award);
        setPhotoTtl(settings.moment_ttl_hours);
        setVideoTtl(settings.video_ttl_hours);
        setMaxVideoSeconds(settings.video_max_duration_seconds);
      })
      .catch(() => undefined);
  }, []);

  if (authLoading) return <LoadingView />;
  if (!session) return <Redirect href="/welcome" />;
  const userId = session.user.id;

  const isVideo = Boolean(pickedVideo);
  const ttlHours = isVideo ? videoTtl : photoTtl;

  async function choosePhoto() {
    setError('');
    try {
      const next = await pickImage();
      if (next) {
        setPickedVideo(null);
        setPickedImage(next);
      }
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function chooseVideo() {
    setError('');
    try {
      const next = await pickVideo();
      if (next) {
        setPickedImage(null);
        setPickedVideo(next);
      }
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function share() {
    if (!pickedImage && !pickedVideo) {
      setError('Choose a photo or a video first.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (pickedVideo) {
        setProgressLabel('Compressing your video…');
        const compressed = await compressVideo(pickedVideo.uri, (progress) => {
          setProgressLabel(`Compressing your video… ${Math.min(99, Math.round(progress * 100))}%`);
        });
        setProgressLabel('Uploading your video…');
        const mediaPath = await uploadMedia(
          userId,
          { uri: compressed.uri, mimeType: compressed.mimeType, fileName: pickedVideo.fileName },
          'moments',
        );
        setProgressLabel('Publishing your moment…');
        const published = await publishMoment({
          mediaPath,
          mediaType: 'video',
          caption,
          durationSeconds: pickedVideo.durationSeconds || compressed.durationSeconds || maxVideoSeconds,
        });
        setResult({ ...published, ttl_hours: published.ttl_hours ?? videoTtl, kind: 'video' });
      } else if (pickedImage) {
        setProgressLabel('Uploading your photo…');
        const mediaPath = await uploadMedia(userId, pickedImage, 'moments');
        setProgressLabel('Publishing your moment…');
        const published = await publishMoment({ mediaPath, mediaType: 'image', caption });
        setResult({ ...published, ttl_hours: published.ttl_hours ?? photoTtl, kind: 'image' });
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setProgressLabel('');
    }
  }

  function reset() {
    setPickedImage(null);
    setPickedVideo(null);
    setCaption('');
    setResult(null);
    setError('');
  }

  return (
    <Screen>
      <Header
        title="New moment"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/main'))}
        right={<Badge label={`+${award} PTS`} tone="lime" />}
      />
      <Page contentStyle={{ paddingTop: 16, gap: space.lg }}>
        {result ? (
          <View style={{ gap: space.lg, alignItems: 'center', paddingVertical: 24 }}>
            <View style={styles.resultIcon}>
              <Icon
                name={result.moderation_status === 'approved' ? 'checkmark' : 'hourglass-outline'}
                size={34}
                color={colors.onLime}
              />
            </View>
            <Title size={30} style={{ textAlign: 'center' }}>
              {result.moderation_status === 'approved' ? 'Moment is live' : 'Moment in review'}
            </Title>
            <Body muted style={{ textAlign: 'center', maxWidth: 340 }}>
              {result.moderation_status === 'approved'
                ? result.points_awarded > 0
                  ? `You earned +${result.points_awarded} points. Your ${
                      result.kind === 'video' ? 'video' : 'moment'
                    } stays live for ${result.ttl_hours} hours.`
                  : `Your ${result.kind === 'video' ? 'video' : 'moment'} stays live for ${
                      result.ttl_hours
                    } hours. You reached today's points cap, so no points were added.`
                : 'A moderator will check it soon. If it is approved, it appears in the feed and you earn points.'}
            </Body>
            {result.kind === 'video' ? (
              <View style={styles.deletedNote}>
                <Icon name="notifications-outline" size={18} color={colors.onTeal} />
                <Text style={styles.deletedNoteText}>
                  After {result.ttl_hours} hours this video is deleted automatically to save storage space. We will
                  notify you before it is removed and when it is gone.
                </Text>
              </View>
            ) : null}
            <Button title="Back to moments" onPress={() => router.replace('/main')} style={{ alignSelf: 'stretch' }} />
            <Button title="Share another" variant="ghost" onPress={reset} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <>
            <View style={styles.mediaCard}>
              {pickedImage ? (
                <>
                  <View style={{ position: 'relative', borderBottomWidth: 2, borderBottomColor: colors.ink }}>
                    <Image source={{ uri: pickedImage.uri }} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: colors.mid }} resizeMode="cover" />
                    <View style={{ position: 'absolute', top: 10, right: 10 }}>
                      <Badge label="Photo" tone="neutral" />
                    </View>
                  </View>
                  <View style={styles.mediaFooter}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void choosePhoto()}
                      style={({ pressed }) => [styles.swapButton, pressed && { opacity: 0.8 }]}>
                      <Icon name="camera-outline" size={15} color={colors.ink} />
                      <Text style={styles.swapText}>Swap Photo</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setPickedImage(null)} hitSlop={8}>
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>
                </>
              ) : pickedVideo ? (
                <>
                  <View style={{ position: 'relative', borderBottomWidth: 2, borderBottomColor: colors.ink }}>
                    <VideoPreview uri={pickedVideo.uri} />
                    <View style={{ position: 'absolute', top: 10, right: 10 }}>
                      <Badge
                        label={`Video · ${Math.min(maxVideoSeconds, Math.round(pickedVideo.durationSeconds || maxVideoSeconds))}s`}
                        tone="teal"
                      />
                    </View>
                  </View>
                  <View style={styles.mediaFooter}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void chooseVideo()}
                      style={({ pressed }) => [styles.swapButton, pressed && { opacity: 0.8 }]}>
                      <Icon name="videocam-outline" size={15} color={colors.ink} />
                      <Text style={styles.swapText}>Swap Video</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setPickedVideo(null)} hitSlop={8}>
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>
                  <View style={styles.videoHint}>
                    <Icon name="flash-outline" size={15} color={colors.onLime} />
                    <Text style={styles.videoHintText}>
                      We compress this video on your phone before upload. It is deleted after {videoTtl} hours.
                    </Text>
                  </View>
                </>
              ) : (
                <View style={styles.pickerEmpty}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void choosePhoto()}
                    style={({ pressed }) => [styles.pickChoice, pressed && { opacity: 0.85 }]}>
                    <View style={styles.pickerIcon}>
                      <Icon name="camera-outline" size={24} color={colors.primaryInk} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.pickTitle}>Choose a photo</Text>
                      <Text style={styles.pickSub}>JPG, PNG, or WebP. Up to 10 MB. Stays live for {photoTtl} hours.</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void chooseVideo()}
                    style={({ pressed }) => [styles.pickChoice, pressed && { opacity: 0.85 }]}>
                    <View style={[styles.pickerIcon, { backgroundColor: colors.lime }]}>
                      <Icon name="videocam-outline" size={24} color={colors.onLime} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.pickTitle}>Choose a {maxVideoSeconds}-second video</Text>
                      <Text style={styles.pickSub}>
                        Videos are compressed on your phone, deleted after {videoTtl} hours, and you get a notification.
                      </Text>
                    </View>
                  </Pressable>
                </View>
              )}
            </View>

            <Field
              label="Caption"
              value={caption}
              onChangeText={setCaption}
              placeholder="What's happening right now?"
              multiline
              maxLength={200}
              hint={`Original moments earn +${award} pts once approved. No duplicates or spam. ${caption.length}/200`}
            />

            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={styles.sectionLabel}>Moment Lifetime</Text>
                <Text style={styles.monoMeta}>{isVideo ? 'AUTO-DELETED + NOTICE' : 'AUTO-EXPIRES'}</Text>
              </View>
              <View style={styles.lifetimeBox}>
                <Text style={styles.lifetimeText}>{ttlHours} HOURS</Text>
              </View>
              {isVideo ? (
                <Text style={styles.lifetimeHint}>
                  Videos are removed at {videoTtl} hours to keep storage free. You get a notification before and after
                  it is deleted. Save a copy to your phone if you want to keep it.
                </Text>
              ) : null}
            </View>

            <View style={styles.ruleNote}>
              <Icon name="shield-checkmark-outline" size={18} color={colors.onBlush} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 13.5, color: colors.onBlush }}>Keep it kind</Text>
                <Text style={{ fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.onBlush }}>
                  Original photos and videos only. No links, ads, or contact details. No nudity, harassment, or anyone
                  under 18 without a guardian. Captions with links or blocked words go to a moderator first.
                </Text>
              </View>
            </View>

            {error ? <Banner kind="error" message={error} /> : null}

            <Button
              title={loading ? progressLabel || 'Uploading…' : `Publish Moment · +${award} pts`}
              icon="cloud-upload-outline"
              onPress={() => void share()}
              loading={loading}
              disabled={!pickedImage && !pickedVideo}
            />
          </>
        )}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mediaCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...shadow,
  },
  mediaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.low,
  },
  swapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swapText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
  removeText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.danger },
  videoHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.lime,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  videoHintText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 17, color: colors.onLime },
  pickerEmpty: {
    padding: 14,
    gap: 12,
    backgroundColor: colors.low,
  },
  pickChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 10,
    ...shadow,
  },
  pickerIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    backgroundColor: colors.coral,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink },
  pickSub: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.muted },
  sectionLabel: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink },
  monoMeta: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 15, color: colors.muted },
  lifetimeBox: {
    alignItems: 'center',
    paddingVertical: 10,
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    ...shadow,
  },
  lifetimeText: { fontFamily: fonts.monoBold, fontSize: 12, lineHeight: 16, color: colors.onLime, letterSpacing: 0.4 },
  lifetimeHint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.muted },
  ruleNote: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 12,
  },
  deletedNote: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.teal,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: radius.sm,
    padding: 12,
    alignSelf: 'stretch',
  },
  deletedNoteText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 18, color: colors.onTeal },
  resultIcon: {
    width: 76,
    height: 76,
    borderRadius: radius.md,
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
});
