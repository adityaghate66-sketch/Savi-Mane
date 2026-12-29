import { Platform } from 'react-native';
import * as Location from 'expo-location';

/**
 * Returns a single GPS fix. Web uses the browser Geolocation API (works on
 * localhost/https); native uses expo-location with an explicit permission ask.
 * Never fabricates coordinates when permission is denied.
 */
export async function getCurrentLocation() {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      throw new Error('Geolocation is not supported in this browser.');
    }
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => reject(new Error(err?.message || 'Location permission denied or unavailable.')),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    });
  }
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Location permission was denied. Enable location access to share live GPS.');
  }
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
}
