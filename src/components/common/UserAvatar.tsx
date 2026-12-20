import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY } from '@/theme';
import { AppIcon } from './AppIcon';

interface UserAvatarProps {
  name: string;
  avatarUri?: string | null;
  size?: number;
  editable?: boolean;
  borderColor?: string;
}

export function UserAvatar({
  name,
  avatarUri,
  size = 44,
  editable = false,
  borderColor,
}: UserAvatarProps) {
  const palette = useThemePalette();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUri]);

  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'A';

  const showImage = Boolean(avatarUri) && !imgError;
  const badgeSize = Math.max(20, Math.round(size * 0.34));

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: palette.cardBg,
            borderColor: borderColor ?? (palette.isDark ? palette.primaryYellow : palette.accentText),
          },
        ]}
      >
        {showImage ? (
          <Image
            source={{ uri: avatarUri! }}
            onError={() => setImgError(true)}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
            }}
            resizeMode="cover"
          />
        ) : (
          <Text
            style={[
              styles.initials,
              {
                color: palette.accentText,
                fontSize: Math.round(size * 0.37),
              },
            ]}
          >
            {initials}
          </Text>
        )}
      </View>

      {editable && (
        <View
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              backgroundColor: palette.primaryYellow,
              borderColor: palette.primaryBg,
            },
          ]}
        >
          <AppIcon
            name="camera"
            size={Math.max(11, Math.round(badgeSize * 0.56))}
            color={palette.onYellow}
            strokeWidth={2.3}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    fontFamily: FONT_FAMILY.bold,
  },
  badge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
