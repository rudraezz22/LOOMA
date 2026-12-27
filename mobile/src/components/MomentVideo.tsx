import { useVideoPlayer, VideoView } from 'expo-video';
import type { StyleProp, ViewStyle } from 'react-native';

/** Plays a signed video URL inside a moment card. Controls are native (play / pause / sound). */
export function MomentVideo({ uri, style }: { uri: string; style?: StyleProp<ViewStyle> }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });

  return <VideoView player={player} style={style} contentFit="cover" nativeControls />;
}
