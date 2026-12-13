import { registerPlugin } from '@capacitor/core';

export interface NativeTtsSpeakOptions {
  text: string;
  lang: string;
  rate: number;
  volume: number;
}

export interface NativeTtsSpeakResult {
  ok: boolean;
  stopped?: boolean;
  missingLanguage?: boolean;
}

export interface NativeTtsStatusResult {
  ready: boolean;
  engine?: string;
  availableLangs?: string[];
}

export interface NativeTtsPluginInterface {
  speak(options: NativeTtsSpeakOptions): Promise<NativeTtsSpeakResult>;
  stop(): Promise<void>;
  getStatus(): Promise<NativeTtsStatusResult>;
  openTtsSettings(): Promise<{ ok: boolean }>;
}

export const nativeAndroidTts = registerPlugin<NativeTtsPluginInterface>('NativeTts');
