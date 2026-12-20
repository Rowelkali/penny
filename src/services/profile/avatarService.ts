import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export type AvatarPickResult =
  | { status: 'picked'; uri: string }
  | { status: 'cancelled' }
  | { status: 'denied'; message: string };

const AVATAR_PREFIX = 'penny-avatar-';

export function deleteAvatarFile(avatarUri?: string | null): void {
  if (!avatarUri || Platform.OS === 'web') return;
  try {
    const docUri = Paths.document.uri;
    if (avatarUri.startsWith(docUri) && avatarUri.includes(AVATAR_PREFIX)) {
      const existing = new File(avatarUri);
      if (existing.exists) {
        existing.delete();
      }
    }
  } catch {
    // Non-fatal: ignore cleanup errors for stale/missing files
  }
}

export async function savePickedAvatar(
  pickedUri: string,
  previousAvatarUri?: string | null
): Promise<string> {
  if (Platform.OS === 'web') {
    return pickedUri;
  }

  const extMatch = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(pickedUri);
  const ext = extMatch && ['jpg', 'jpeg', 'png', 'webp'].includes(extMatch[1]!.toLowerCase())
    ? extMatch[1]!.toLowerCase()
    : 'jpg';
  const filename = `${AVATAR_PREFIX}${Date.now()}.${ext}`;
  const destination = new File(Paths.document, filename);

  if (destination.exists) {
    destination.delete();
  }

  const source = new File(pickedUri);
  await source.copy(destination);

  if (previousAvatarUri && previousAvatarUri !== destination.uri) {
    deleteAvatarFile(previousAvatarUri);
  }

  return destination.uri;
}

export async function pickProfileImageFromLibrary(
  previousAvatarUri?: string | null
): Promise<AvatarPickResult> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return {
      status: 'denied',
      message: 'Photo library permission is required to choose a profile picture.',
    };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'cancelled' };
  }

  const picked = result.assets[0]!;
  const savedUri = await savePickedAvatar(picked.uri, previousAvatarUri);
  return { status: 'picked', uri: savedUri };
}

export async function takeProfilePhotoWithCamera(
  previousAvatarUri?: string | null
): Promise<AvatarPickResult> {
  if (Platform.OS === 'web') {
    return pickProfileImageFromLibrary(previousAvatarUri);
  }

  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    return {
      status: 'denied',
      message: 'Camera permission is required to take a profile picture.',
    };
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'cancelled' };
  }

  const picked = result.assets[0]!;
  const savedUri = await savePickedAvatar(picked.uri, previousAvatarUri);
  return { status: 'picked', uri: savedUri };
}
