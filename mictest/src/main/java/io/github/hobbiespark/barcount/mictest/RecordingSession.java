package io.github.hobbiespark.barcount.mictest;

import android.annotation.SuppressLint;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.os.Handler;

import java.io.File;
import java.io.IOException;

/**
 * Records 48 kHz mono from the given input device to a WAV file and accumulates the analysis at the same time.
 * 지정한 입력 장치로 48 kHz 모노를 녹음해 WAV로 쓰고, 동시에 분석값을 누적한다.
 */
final class RecordingSession implements Runnable {

    interface Listener {
        /**
         * Called about every 0.1 seconds.
         * 약 0.1초마다 호출.
         */
        void onLevel(double rmsDb, double secondsRecorded);

        /**
         * Called once when the input device actually in use is known. null means it is unknown.
         * 실제로 연결된 입력 장치를 알게 됐을 때 한 번 호출. null이면 알 수 없음.
         */
        void onRoutedDevice(AudioDeviceInfo routed);

        /**
         * Called once when recording ends. A non-null error is the reason for the failure.
         * 녹음이 끝났을 때 한 번 호출. error가 null이 아니면 실패 사유.
         */
        void onFinished(File wav, AudioAnalysis analysis, String error);
    }

    static final int SAMPLE_RATE = 48000;

    private final AudioDeviceInfo device;
    private final int audioSource;
    private final int seconds;
    private final File target;
    private final Handler mainHandler;
    private final Listener listener;
    private volatile boolean stopRequested;

    RecordingSession(AudioDeviceInfo device, int audioSource, int seconds, File target,
            Handler mainHandler, Listener listener) {
        this.device = device;
        this.audioSource = audioSource;
        this.seconds = seconds;
        this.target = target;
        this.mainHandler = mainHandler;
        this.listener = listener;
    }

    void requestStop() {
        stopRequested = true;
    }

    // MainActivity checks RECORD_AUDIO before calling this.
    // 호출 전에 MainActivity가 RECORD_AUDIO를 확인한다
    @SuppressLint("MissingPermission")
    @Override
    public void run() {
        final AudioAnalysis analysis = new AudioAnalysis(SAMPLE_RATE);
        AudioRecord record = null;
        WavWriter wav = null;
        String error = null;
        try {
            int minBuffer = AudioRecord.getMinBufferSize(SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minBuffer <= 0) {
                throw new IllegalStateException("이 폰에서 48 kHz 모노 녹음을 열 수 없습니다");
            }
            record = new AudioRecord.Builder()
                    .setAudioSource(audioSource)
                    .setAudioFormat(new AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(SAMPLE_RATE)
                            .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                            .build())
                    .setBufferSizeInBytes(Math.max(minBuffer * 2, SAMPLE_RATE / 5 * 2))
                    .build();
            if (record.getState() != AudioRecord.STATE_INITIALIZED) {
                throw new IllegalStateException("AudioRecord 초기화 실패 (이 오디오 소스를 지원하지 않을 수 있음)");
            }
            if (device != null && !record.setPreferredDevice(device)) {
                throw new IllegalStateException("선택한 입력 장치를 지정하지 못했습니다");
            }

            wav = new WavWriter(target, SAMPLE_RATE, 1);
            record.startRecording();
            if (record.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                throw new IllegalStateException("녹음을 시작하지 못했습니다 (다른 앱이 마이크를 쓰는 중일 수 있음)");
            }

            short[] buffer = new short[SAMPLE_RATE / 10];
            long targetSamples = (long) seconds * SAMPLE_RATE;
            long recorded = 0;
            boolean routedReported = false;
            while (!stopRequested && recorded < targetSamples) {
                int n = record.read(buffer, 0, buffer.length);
                if (n < 0) {
                    throw new IOException("AudioRecord.read 오류 코드 " + n);
                }
                if (n == 0) {
                    continue;
                }
                wav.write(buffer, n);
                analysis.add(buffer, n);
                recorded += n;

                if (!routedReported && recorded >= SAMPLE_RATE / 2) {
                    routedReported = true;
                    final AudioDeviceInfo routed = record.getRoutedDevice();
                    mainHandler.post(() -> listener.onRoutedDevice(routed));
                }
                final double level = AudioAnalysis.chunkRmsDb(buffer, n);
                final double secondsRecorded = (double) recorded / SAMPLE_RATE;
                mainHandler.post(() -> listener.onLevel(level, secondsRecorded));
            }
        } catch (Exception e) {
            error = e.getClass().getSimpleName() + ": " + e.getMessage();
        } finally {
            if (record != null) {
                try {
                    if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) {
                        record.stop();
                    }
                } catch (IllegalStateException ignored) {
                    // Already stopped.
                    // 이미 멈춘 상태
                }
                record.release();
            }
            if (wav != null) {
                try {
                    wav.close();
                } catch (IOException e) {
                    if (error == null) {
                        error = "WAV 파일 마무리 실패: " + e.getMessage();
                    }
                }
            }
        }
        final String finalError = error;
        mainHandler.post(() -> listener.onFinished(target, analysis, finalError));
    }
}
