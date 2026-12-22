/** Local notifications on the device (expo-notifications). */
import * as Notifications from 'expo-notifications';

import type { Note, ScheduledNote } from './notifications';

const CHANNEL = 'buffnik';

export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ensureChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Buffnik', importance: Notifications.AndroidImportance.DEFAULT });
}

export async function notificationsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function requestNotificationPermission(): Promise<boolean> {
  await ensureChannel();
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Replace everything scheduled with the given plan (the rest timer is left alone). Does nothing if notifications are not allowed. */
export async function applySchedule(plan: ScheduledNote[]): Promise<void> {
  if (!(await notificationsAllowed())) return;
  await ensureChannel();
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
    if (n.identifier !== REST_ID) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  for (const n of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: CHANNEL },
    });
  }
}

export async function notifyNow(notes: Note[]): Promise<void> {
  if (notes.length === 0 || !(await notificationsAllowed())) return;
  await ensureChannel();
  for (const n of notes) {
    await Notifications.scheduleNotificationAsync({ identifier: n.id, content: { title: n.title, body: n.body }, trigger: null });
  }
}

// ---------- rest timer ----------

const REST_ID = 'rest-timer';
const REST_CHANNEL = 'buffnik-rest';

/**
 * Alert when a rest ends, also with the screen off or the app in the background. Replaces any earlier rest alert.
 * Does nothing if notifications are not allowed (the timer still shows in the app).
 */
export async function scheduleRestAlert(endsAt: Date, nextExercise: string): Promise<void> {
  await cancelRestAlert();
  if (endsAt.getTime() <= Date.now() || !(await notificationsAllowed())) return;
  await Notifications.setNotificationChannelAsync(REST_CHANNEL, {
    name: 'Rest timer',
    importance: Notifications.AndroidImportance.HIGH,
    enableVibrate: true,
    vibrationPattern: [0, 400, 200, 400],
  });
  await Notifications.scheduleNotificationAsync({
    identifier: REST_ID,
    content: { title: 'Rest over', body: `Next set: ${nextExercise}` },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt, channelId: REST_CHANNEL, delivery: 'alarmClock' },
  });
}

/** Cancel a rest alert that has not fired yet. One already shown stays, so it is not snatched away as it appears. */
export async function cancelRestAlert(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(REST_ID);
  } catch {
    // Nothing was scheduled.
  }
}
