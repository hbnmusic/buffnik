import { Share } from 'react-native';

/**
 * Open the share sheet with a prompt, so it can go straight into an AI app (Gemini, Claude, ChatGPT) or be copied.
 * Nothing is sent anywhere by Buffnik itself.
 */
export async function sharePrompt(text: string, title = 'Prompt for an AI'): Promise<void> {
  await Share.share({ message: text, title });
}
