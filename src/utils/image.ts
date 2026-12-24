import { Alert } from 'react-native';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface PreparedMealPhoto {
  uri: string;
  base64: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
}

const MAX_PHOTO_WIDTH = 1024;
const JPEG_QUALITY = 0.75;

export async function pickAndPrepareMealPhoto(
  source: 'camera' | 'gallery'
): Promise<PreparedMealPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Brak dostępu do aparatu',
        'Włącz uprawnienie do aparatu w ustawieniach telefonu, aby robić zdjęcia posiłków.'
      );
      return null;
    }
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Brak dostępu do galerii',
        'Włącz uprawnienie do zdjęć w ustawieniach telefonu, aby wybrać fotografię posiłku.'
      );
      return null;
    }
  }

  const pickerResult =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 0.9,
          exif: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 0.9,
          exif: false,
        });

  if (pickerResult.canceled || !pickerResult.assets?.[0]) {
    return null;
  }

  const asset = pickerResult.assets[0];
  const actions =
    asset.width && asset.width > MAX_PHOTO_WIDTH
      ? [{ resize: { width: MAX_PHOTO_WIDTH } }]
      : [];

  const manipulated = await manipulateAsync(asset.uri, actions, {
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
    base64: true,
  });

  if (!manipulated.base64) {
    Alert.alert(
      'Błąd przetwarzania zdjęcia',
      'Nie udało się przygotować zdjęcia do wysyłki. Spróbuj wybrać inne zdjęcie.'
    );
    return null;
  }

  return {
    uri: manipulated.uri,
    base64: manipulated.base64,
    width: manipulated.width,
    height: manipulated.height,
    mimeType: 'image/jpeg',
  };
}
