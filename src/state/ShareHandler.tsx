import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect } from 'react';

import { looksLikeAiAnswer } from '../data/aiPrompts';
import { useGame } from './GameProvider';

/**
 * Receives what Strong shares (the CSV from Export Strong Data, or the text from Share on one workout) and opens
 * the import screen, which imports it straight away or explains what it received. Images go to the sheet import.
 * Renders nothing.
 */
export function ShareHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const { setPendingShare, setPendingImage, setPendingAi } = useGame();

  useEffect(() => {
    if (!hasShareIntent) return;
    (async () => {
      let text: string | null = null;
      const file = shareIntent.files?.[0];
      if (file?.mimeType?.startsWith('image/')) {
        // A character sheet image: open the sheet import screen.
        setPendingImage(file.path);
        resetShareIntent();
        setTimeout(() => router.push('/import-sheet'), 0);
        return;
      }
      if (file?.path) {
        try {
          text = await new File(file.path).text();
        } catch {
          text = null;
        }
      }
      if (!text && shareIntent.text) text = shareIntent.text;
      resetShareIntent();

      // An answer from an AI app to one of Buffnik's prompts goes to the paste screen.
      if (text && looksLikeAiAnswer(text)) {
        setPendingAi(text);
        setTimeout(() => router.push('/ai-import'), 0);
        return;
      }
      // Even something that is not from Strong opens the import screen, so the user sees what was received.
      setPendingShare(text ?? '');
      setTimeout(() => router.push('/import-strong'), 0);
    })();
  }, [hasShareIntent, shareIntent, resetShareIntent, setPendingShare, setPendingImage, setPendingAi]);

  return null;
}
