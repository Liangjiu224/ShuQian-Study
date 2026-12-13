package com.shuqian.study;

import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "NativeTts")
public class NativeTtsPlugin extends Plugin {
    private TextToSpeech tts;
    private volatile boolean ready = false;
    private volatile boolean initFailed = false;
    private CountDownLatch initLatch = new CountDownLatch(1);
    private final Object callLock = new Object();
    private PluginCall activeCall;
    private String activeUtteranceId;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        ensureInitialized();
    }

    private void ensureInitialized() {
        synchronized (callLock) {
            if (tts != null && (ready || !initFailed)) {
                return;
            }
            if (tts != null) {
                try {
                    tts.shutdown();
                } catch (Exception ignored) {
                }
                tts = null;
            }
            ready = false;
            initFailed = false;
            initLatch = new CountDownLatch(1);
        }

        Runnable initTask = () -> {
            TextToSpeech created = new TextToSpeech(getContext().getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS) {
                    ready = true;
                    initFailed = false;
                    try {
                        tts.setAudioAttributes(
                            new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build()
                        );
                    } catch (Exception ignored) {
                    }
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            resolveMatchingCall(utteranceId, true, false);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            rejectMatchingCall(utteranceId, "Android 系统语音合成出错");
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            rejectMatchingCall(utteranceId, "Android 系统语音合成出错 (" + errorCode + ")");
                        }

                        @Override
                        public void onStop(String utteranceId, boolean interrupted) {
                            resolveMatchingCall(utteranceId, false, true);
                        }
                    });
                } else {
                    ready = false;
                    initFailed = true;
                }
                initLatch.countDown();
            });
            synchronized (callLock) {
                tts = created;
            }
        };

        if (Looper.myLooper() == Looper.getMainLooper()) {
            initTask.run();
        } else {
            new Handler(Looper.getMainLooper()).post(initTask);
        }
    }

    private void resolveMatchingCall(String utteranceId, boolean ok, boolean stopped) {
        PluginCall toResolve = null;
        synchronized (callLock) {
            if (activeCall != null && utteranceId != null && utteranceId.equals(activeUtteranceId)) {
                toResolve = activeCall;
                activeCall = null;
                activeUtteranceId = null;
            }
        }
        if (toResolve != null) {
            JSObject res = new JSObject();
            res.put("ok", ok);
            if (stopped) {
                res.put("stopped", true);
            }
            toResolve.resolve(res);
        }
    }

    private void rejectMatchingCall(String utteranceId, String message) {
        PluginCall toReject = null;
        synchronized (callLock) {
            if (activeCall != null && utteranceId != null && utteranceId.equals(activeUtteranceId)) {
                toReject = activeCall;
                activeCall = null;
                activeUtteranceId = null;
            }
        }
        if (toReject != null) {
            toReject.reject(message);
        }
    }

    private void cancelActiveCallLocked() {
        if (activeCall != null) {
            JSObject canceled = new JSObject();
            canceled.put("ok", false);
            canceled.put("stopped", true);
            activeCall.resolve(canceled);
            activeCall = null;
            activeUtteranceId = null;
        }
    }

    private boolean isLangSupported(int availability) {
        return availability == TextToSpeech.LANG_AVAILABLE
            || availability == TextToSpeech.LANG_COUNTRY_AVAILABLE
            || availability == TextToSpeech.LANG_COUNTRY_VAR_AVAILABLE;
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
            return;
        }
        String lang = call.getString("lang", "zh-CN");
        float rawRate = call.getFloat("rate", 0.75f);
        float rawVol = call.getFloat("volume", 0.95f);
        float rate = Math.max(0.4f, Math.min(1.6f, rawRate));
        float volume = Math.max(0.05f, Math.min(1.0f, rawVol));

        executor.execute(() -> {
            if (!ready) {
                ensureInitialized();
                try {
                    initLatch.await(4, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }

            if (!ready || tts == null) {
                call.reject("Android 系统文字转语音引擎未就绪，请在系统设置中检查默认语音引擎。");
                return;
            }

            Locale primaryLocale = Locale.forLanguageTag(lang != null && !lang.isEmpty() ? lang : "zh-CN");
            int avail = tts.isLanguageAvailable(primaryLocale);
            boolean missingLanguage = !isLangSupported(avail);
            if (!missingLanguage) {
                tts.setLanguage(primaryLocale);
            } else if (lang != null && lang.contains("-")) {
                Locale baseLocale = Locale.forLanguageTag(lang.split("-")[0]);
                int baseAvail = tts.isLanguageAvailable(baseLocale);
                if (isLangSupported(baseAvail)) {
                    tts.setLanguage(baseLocale);
                    missingLanguage = false;
                }
            }

            if (missingLanguage) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("missingLanguage", true);
                call.resolve(res);
                return;
            }

            tts.setSpeechRate(rate);
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            String utteranceId = "sq-" + UUID.randomUUID().toString();

            synchronized (callLock) {
                cancelActiveCallLocked();
                activeCall = call;
                activeUtteranceId = utteranceId;
            }

            int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
            if (result != TextToSpeech.SUCCESS) {
                rejectMatchingCall(utteranceId, "调用系统语音播放失败");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (callLock) {
            if (tts != null && ready) {
                try {
                    tts.stop();
                } catch (Exception ignored) {
                }
            }
            cancelActiveCallLocked();
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        executor.execute(() -> {
            if (!ready && !initFailed) {
                try {
                    initLatch.await(3, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
            JSObject res = new JSObject();
            res.put("ready", ready);
            JSArray availableLangs = new JSArray();
            if (ready && tts != null) {
                try {
                    res.put("engine", tts.getDefaultEngine());
                } catch (Exception ignored) {
                }
                String[] checkTags = new String[] { "zh-CN", "ja-JP", "en-US", "ko-KR", "ru-RU" };
                for (String tag : checkTags) {
                    Locale loc = Locale.forLanguageTag(tag);
                    if (isLangSupported(tts.isLanguageAvailable(loc))) {
                        availableLangs.put(tag);
                    } else {
                        Locale base = Locale.forLanguageTag(tag.split("-")[0]);
                        if (isLangSupported(tts.isLanguageAvailable(base))) {
                            availableLangs.put(tag);
                        }
                    }
                }
            }
            res.put("availableLangs", availableLangs);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void openTtsSettings(PluginCall call) {
        try {
            Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored) {
            }
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (callLock) {
            cancelActiveCallLocked();
            if (tts != null) {
                try {
                    tts.stop();
                    tts.shutdown();
                } catch (Exception ignored) {
                }
                tts = null;
            }
            ready = false;
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
