import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { notificationsApi } from "@/lib/api/notifications";
import type { DevicePlatform } from "@/lib/api/types";

/**
 * Notificaciones push.
 *
 * El backend manda por Firebase Cloud Messaging y guarda el token nativo del dispositivo
 * (`UserDevice.deviceToken`), así que acá se pide el token NATIVO — FCM en Android, APNs en
 * iOS — y no el token de Expo, que sólo sirve para el servicio de push de Expo.
 *
 * Límite conocido: desde el SDK 53 Expo Go ya no recibe push remotas. En Expo Go esto
 * devuelve `null` y no rompe nada; para probarlas de verdad hace falta un development build
 * (`npx expo run:ios` / `run:android` o EAS Build) con el `google-services.json` /
 * `GoogleService-Info.plist` del proyecto de Firebase.
 */

// Con la app abierta igual mostramos el aviso: un turno que cambia de estado no puede pasar
// desapercibido sólo porque el usuario estaba mirando otra pantalla.
// En web no hay handler nativo que configurar (el navegador maneja sus propias notificaciones).
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

function platformName(): DevicePlatform {
  if (Platform.OS === "ios") return "IOS";
  if (Platform.OS === "android") return "ANDROID";
  return "WEB";
}

/** `true` cuando corremos dentro de Expo Go, donde las push remotas están deshabilitadas. */
export function isExpoGo(): boolean {
  return Constants.appOwnership === "expo";
}

/**
 * Pide permiso, obtiene el token nativo y lo registra en el backend.
 * Devuelve el token registrado, o `null` si no se pudo (sin permiso, emulador, Expo Go).
 */
export async function registerForPush(): Promise<string | null> {
  // La versión web no registra dispositivo: el backend manda por FCM a apps nativas.
  if (Platform.OS === "web") return null;
  // Un emulador no tiene servicios de push: pedirlo tira un error poco claro.
  if (!Device.isDevice) return null;
  if (isExpoGo()) return null;

  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== "granted") return null;

    if (Platform.OS === "android") {
      // Sin canal, Android 8+ descarta las notificaciones en silencio.
      await Notifications.setNotificationChannelAsync("default", {
        name: "Turnos y pagos",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#4749B7",
      });
    }

    const token = await Notifications.getDevicePushTokenAsync();
    const value = String(token.data);
    await notificationsApi.registerDevice(value, platformName());
    return value;
  } catch {
    // Nunca bloqueamos el arranque de la app por las push.
    return null;
  }
}

/** Da de baja el dispositivo al cerrar sesión, para que no le lleguen avisos de otra cuenta. */
export async function unregisterPush(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await notificationsApi.unregisterDevice(token);
  } catch {
    // best-effort
  }
}
