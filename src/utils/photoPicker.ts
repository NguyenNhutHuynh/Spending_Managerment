import { Alert, Platform } from 'react-native';

/**
 * Cắt vuông 1:1 và nén ảnh trên Web để lưu nhẹ vào localStorage
 */
function compressWebImageSquare(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const targetSize = 480;
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function pickWebImage(useCamera: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (useCamera) {
      input.setAttribute('capture', 'environment');
    }
    input.onchange = async (event: Event) => {
      const target = event.target as HTMLInputElement;
      const file = target.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const compressed = await compressWebImageSquare(file);
      resolve(compressed);
    };
    input.click();
  });
}

async function persistNativePhoto(tempUri: string): Promise<string> {
  try {
    const FileSystem = require('expo-file-system/legacy');
    if (FileSystem.documentDirectory) {
      const dir = `${FileSystem.documentDirectory}locket_photos/`;
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      }
      const fileName = `locket_${Date.now()}.jpg`;
      const destUri = `${dir}${fileName}`;
      await FileSystem.copyAsync({ from: tempUri, to: destUri });
      return destUri;
    }
  } catch (e) {
    console.warn('Không thể sao chép ảnh vào thư mục lưu trữ:', e);
  }
  return tempUri;
}

/**
 * Chụp ảnh trực tiếp từ camera (hỗ trợ cả Native và Web)
 */
export async function captureLocketPhoto(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return pickWebImage(true);
  }

  const ImagePicker = require('expo-image-picker');
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert(
      'Cần quyền Camera',
      'Vui lòng cấp quyền truy cập Camera trong Cài đặt để chụp ảnh món ăn.'
    );
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.6,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return persistNativePhoto(result.assets[0].uri);
}

/**
 * Chọn ảnh từ thư viện (hỗ trợ cả Native và Web)
 */
export async function pickLocketPhotoFromLibrary(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return pickWebImage(false);
  }

  const ImagePicker = require('expo-image-picker');
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert(
      'Cần quyền Thư viện ảnh',
      'Vui lòng cấp quyền truy cập Thư viện ảnh để chọn ảnh món ăn.'
    );
    return null;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.6,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return persistNativePhoto(result.assets[0].uri);
}
