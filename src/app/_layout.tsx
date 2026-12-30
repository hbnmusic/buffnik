import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { ShareIntentProvider } from 'expo-share-intent';

import { GameProvider } from '@/state/GameProvider';
import '@/state/background';
import { configureNotifications } from '@/state/notify';
import { ShareHandler } from '@/state/ShareHandler';
import { WorkoutProvider } from '@/state/WorkoutProvider';

configureNotifications();

export default function RootLayout() {
  return (
    <ShareIntentProvider>
    <GameProvider>
    <WorkoutProvider>
      <ShareHandler />
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#14121F' },
          headerTintColor: '#F4F1FF',
          contentStyle: { backgroundColor: '#14121F' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="import-strong" options={{ title: 'Import from Strong' }} />
        <Stack.Screen name="log-workout" options={{ title: 'Log a workout' }} />
        <Stack.Screen name="log-weight" options={{ title: 'Log your weight' }} />
        <Stack.Screen name="heroes" options={{ title: 'Characters and art' }} />
        <Stack.Screen name="import-sheet" options={{ title: 'Import art' }} />
        <Stack.Screen name="edit-shop" options={{ title: 'Edit treats' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="diagnostics" options={{ title: 'Data sources' }} />
        <Stack.Screen name="workout" options={{ title: 'Workout' }} />
        <Stack.Screen name="routine" options={{ title: 'Routine' }} />
        <Stack.Screen name="exercises" options={{ title: 'Exercises' }} />
        <Stack.Screen name="exercise" options={{ title: 'Exercise' }} />
        <Stack.Screen name="body" options={{ title: 'Body' }} />
        <Stack.Screen name="plan" options={{ title: 'Training plan' }} />
        <Stack.Screen name="generate" options={{ title: 'Build a session' }} />
        <Stack.Screen name="ai-import" options={{ title: 'Paste an AI answer' }} />
      </Stack>
    </WorkoutProvider>
    </GameProvider>
    </ShareIntentProvider>
  );
}
