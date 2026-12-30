package io.github.hobbiespark.barcount.mictest;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.TypedValue;
import android.view.View;
import android.view.WindowManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Stage 0 screen for checking audio input.
 *
 * <p>It checks (1) how good music sounds through the earbud microphone, (2) whether the phone microphone
 * can record while the earbuds play sound over Bluetooth, and (3) whether the phone and earbud
 * microphones can be open at the same time.
 *
 * <p>0단계 수음 검증 화면.
 *
 * <p>확인하려는 것: (1) 이어폰 마이크로 음악이 어떤 음질로 들어오는지, (2) Bluetooth가 연결된
 * 상태에서 폰 마이크로 수음하면서 이어폰으로 소리를 낼 수 있는지, (3) 폰 마이크와 이어폰
 * 마이크를 동시에 열 수 있는지.
 */
public final class MainActivity extends Activity {
    private static final int REQUEST_PERMISSIONS = 1;
    private static final long SCO_CONNECT_DELAY_MS = 1500;
    private static final long BEEP_PERIOD_MS = 2000;
    private static final int LEVEL_BAR_RANGE_DB = 60;

    private static final String[] SOURCE_LABELS = {
        "MIC (기본)",
        "UNPROCESSED (가공 없는 소리 요청)",
        "VOICE_RECOGNITION",
        "VOICE_COMMUNICATION (통화용 처리)",
        "CAMCORDER",
    };
    private static final int[] SOURCE_VALUES = {
        MediaRecorder.AudioSource.MIC,
        MediaRecorder.AudioSource.UNPROCESSED,
        MediaRecorder.AudioSource.VOICE_RECOGNITION,
        MediaRecorder.AudioSource.VOICE_COMMUNICATION,
        MediaRecorder.AudioSource.CAMCORDER,
    };
    private static final String[] SOURCE_TAGS = {"mic", "unprocessed", "voicerec", "voicecomm", "camcorder"};
    private static final int[] DURATIONS_SECONDS = {10, 20, 30, 60};

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<AudioDeviceInfo> inputs = new ArrayList<>();
    private final List<RecordingSession> sessions = new ArrayList<>();
    private final AudioAnalysis[] finishedAnalyses = new AudioAnalysis[2];
    private final int[] routedDeviceIds = {-1, -1};
    private final StringBuilder logText = new StringBuilder();

    private AudioManager audioManager;
    private ScrollView scrollView;
    private Spinner inputSpinner;
    private Spinner sourceSpinner;
    private Spinner durationSpinner;
    private CheckBox beepLoopCheck;
    private Button recordButton;
    private final ProgressBar[] levelBars = new ProgressBar[2];
    private final TextView[] levelTexts = new TextView[2];
    private TextView logView;

    private boolean dualOptionShown;
    private boolean dualRecording;
    private int sessionsRunning;
    private boolean scoRouted;
    private boolean refreshPending;
    private String lastDeviceSignature = "";
    private short[] beepPattern;

    private final AudioDeviceCallback deviceCallback = new AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
            refreshInputs();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
            refreshInputs();
        }
    };

    private final Runnable beepLoop = new Runnable() {
        @Override
        public void run() {
            if (sessionsRunning > 0 && beepLoopCheck.isChecked()) {
                playBeepPattern();
                handler.postDelayed(this, BEEP_PERIOD_MS);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        audioManager = getSystemService(AudioManager.class);
        setContentView(buildLayout());

        log("폰: " + Build.MANUFACTURER + " " + Build.MODEL + ", Android API " + Build.VERSION.SDK_INT);
        log("UNPROCESSED 소스 지원: "
                + audioManager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
        audioManager.registerAudioDeviceCallback(deviceCallback, handler);
        refreshInputs();
        ensurePermissions();
    }

    @Override
    protected void onStop() {
        super.onStop();
        stopRecording();
    }

    @Override
    protected void onDestroy() {
        audioManager.unregisterAudioDeviceCallback(deviceCallback);
        stopRecording();
        handler.removeCallbacksAndMessages(null);
        restoreRouting();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_PERMISSIONS) {
            return;
        }
        if (hasRecordPermission()) {
            log("마이크 권한이 허용되었습니다.");
            refreshInputs();
        } else {
            log("마이크 권한이 없어 녹음할 수 없습니다. 설정에서 권한을 허용해 주세요.");
        }
    }

    // ---------------------------------------------------------------- Screen
    // ---------------------------------------------------------------- 화면

    private View buildLayout() {
        int pad = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad);

        root.addView(text("이어폰을 연결한 뒤, 스피커로 음악을 틀어 놓고 입력을 바꿔 가며 녹음합니다. "
                + "녹음 파일은 폰의 Music/barCount 폴더에 저장됩니다.", 14));

        root.addView(label("입력"));
        inputSpinner = new Spinner(this);
        root.addView(inputSpinner);

        root.addView(label("오디오 소스"));
        sourceSpinner = new Spinner(this);
        sourceSpinner.setAdapter(spinnerAdapter(Arrays.asList(SOURCE_LABELS)));
        root.addView(sourceSpinner);

        root.addView(label("녹음 길이"));
        durationSpinner = new Spinner(this);
        List<String> durationLabels = new ArrayList<>();
        for (int seconds : DURATIONS_SECONDS) {
            durationLabels.add(seconds + "초");
        }
        durationSpinner.setAdapter(spinnerAdapter(durationLabels));
        durationSpinner.setSelection(1);
        root.addView(durationSpinner);

        beepLoopCheck = new CheckBox(this);
        beepLoopCheck.setText("녹음 중 2초마다 카운트 비프 재생 (이어폰 출력 확인용)");
        root.addView(beepLoopCheck);

        recordButton = new Button(this);
        recordButton.setText("녹음 시작");
        recordButton.setOnClickListener(v -> {
            if (sessionsRunning > 0) {
                stopRecording();
            } else {
                startRecording();
            }
        });
        root.addView(recordButton);

        Button beepButton = new Button(this);
        beepButton.setText("카운트 비프 한 번 재생");
        beepButton.setOnClickListener(v -> playBeepPattern());
        root.addView(beepButton);

        for (int slot = 0; slot < 2; slot++) {
            levelTexts[slot] = text("", 13);
            levelBars[slot] = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
            levelBars[slot].setMax(LEVEL_BAR_RANGE_DB);
            root.addView(levelTexts[slot]);
            root.addView(levelBars[slot]);
        }
        setLevelSlotVisible(1, false);
        levelTexts[0].setText("입력 레벨");

        Button shareButton = new Button(this);
        shareButton.setText("기록 공유");
        shareButton.setOnClickListener(v -> shareLog());
        root.addView(shareButton);

        root.addView(label("기록"));
        logView = text("", 12);
        logView.setTextIsSelectable(true);
        root.addView(logView);

        scrollView = new ScrollView(this);
        scrollView.setFitsSystemWindows(true);
        scrollView.addView(root);
        return scrollView;
    }

    private TextView text(String value, int sizeSp) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp);
        return view;
    }

    private TextView label(String value) {
        TextView view = text(value, 13);
        view.setPadding(0, dp(12), 0, 0);
        view.setAllCaps(false);
        return view;
    }

    private ArrayAdapter<String> spinnerAdapter(List<String> labels) {
        ArrayAdapter<String> adapter =
                new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, new ArrayList<>(labels));
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        return adapter;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void setLevelSlotVisible(int slot, boolean visible) {
        int visibility = visible ? View.VISIBLE : View.GONE;
        levelTexts[slot].setVisibility(visibility);
        levelBars[slot].setVisibility(visibility);
    }

    private void log(String line) {
        String stamp = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        logText.append(stamp).append("  ").append(line).append('\n');
        logView.setText(logText);
        scrollView.post(() -> scrollView.fullScroll(View.FOCUS_DOWN));
    }

    private void shareLog() {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, "barCount 수음 테스트 기록");
        send.putExtra(Intent.EXTRA_TEXT, logText.toString());
        startActivity(Intent.createChooser(send, "기록 공유"));
    }

    // ---------------------------------------------------------------- Permissions
    // ---------------------------------------------------------------- 권한

    private boolean hasRecordPermission() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Returns true if the permission is already granted. Otherwise shows the request dialog and returns false.
     * 권한이 이미 있으면 true. 없으면 요청 창을 띄우고 false.
     */
    private boolean ensurePermissions() {
        if (hasRecordPermission()) {
            return true;
        }
        List<String> wanted = new ArrayList<>();
        wanted.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            wanted.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        requestPermissions(wanted.toArray(new String[0]), REQUEST_PERMISSIONS);
        return false;
    }

    // ---------------------------------------------------------------- Input devices
    // ---------------------------------------------------------------- 입력 장치

    private void refreshInputs() {
        if (sessionsRunning > 0) {
            refreshPending = true;
            return;
        }
        refreshPending = false;

        String previous = inputSpinner.getSelectedItem() == null ? null : inputSpinner.getSelectedItem().toString();
        inputs.clear();
        for (AudioDeviceInfo device : audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            if (isSelectableInput(device.getType())) {
                inputs.add(device);
            }
        }

        List<String> labels = new ArrayList<>();
        for (AudioDeviceInfo device : inputs) {
            labels.add(inputLabel(device));
        }
        dualOptionShown = firstPhoneMic() != null && firstBluetoothMic() != null;
        if (dualOptionShown) {
            labels.add("동시 녹음: 폰 마이크 + 이어폰 마이크");
        }
        inputSpinner.setAdapter(spinnerAdapter(labels));
        int keep = previous == null ? -1 : labels.indexOf(previous);
        if (keep >= 0) {
            inputSpinner.setSelection(keep);
        }

        StringBuilder signature = new StringBuilder();
        for (AudioDeviceInfo device : inputs) {
            signature.append(describe(device)).append('\n');
        }
        String earbudOutput = describeBluetoothOutputs();
        signature.append(earbudOutput);
        if (!signature.toString().equals(lastDeviceSignature)) {
            lastDeviceSignature = signature.toString();
            log("입력 장치 " + inputs.size() + "개:");
            for (AudioDeviceInfo device : inputs) {
                log("  " + describe(device));
            }
            log(earbudOutput.isEmpty() ? "Bluetooth 출력: 연결된 이어폰 없음" : "Bluetooth 출력: " + earbudOutput);
            if (firstBluetoothMic() == null) {
                log("Bluetooth 마이크가 목록에 없습니다. 이어폰이 연결돼 있는지, 통화 오디오가 켜져 있는지 확인해 주세요.");
            }
        }
    }

    private static boolean isSelectableInput(int type) {
        return type == AudioDeviceInfo.TYPE_BUILTIN_MIC
                || isBluetoothMic(type)
                || type == AudioDeviceInfo.TYPE_WIRED_HEADSET
                || type == AudioDeviceInfo.TYPE_USB_HEADSET
                || type == AudioDeviceInfo.TYPE_USB_DEVICE;
    }

    private static boolean isBluetoothMic(int type) {
        return type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type == AudioDeviceInfo.TYPE_BLE_HEADSET;
    }

    private AudioDeviceInfo firstPhoneMic() {
        for (AudioDeviceInfo device : inputs) {
            if (device.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC) {
                return device;
            }
        }
        return null;
    }

    private AudioDeviceInfo firstBluetoothMic() {
        // Prefer an LE Audio input when there is one, because it sounds better.
        // LE Audio 입력이 있으면 음질이 더 좋으므로 먼저 고른다.
        for (AudioDeviceInfo device : inputs) {
            if (device.getType() == AudioDeviceInfo.TYPE_BLE_HEADSET) {
                return device;
            }
        }
        for (AudioDeviceInfo device : inputs) {
            if (device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                return device;
            }
        }
        return null;
    }

    private static String typeName(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC:
                return "폰 내장 마이크";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
                return "이어폰 마이크 (Bluetooth 통화 경로)";
            case AudioDeviceInfo.TYPE_BLE_HEADSET:
                return "이어폰 마이크 (LE Audio)";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                return "Bluetooth 미디어 출력 (A2DP)";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                return "유선 헤드셋 마이크";
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_DEVICE:
                return "USB 마이크";
            default:
                return "기타 장치 (유형 " + type + ")";
        }
    }

    private static String typeTag(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC:
                return "phone";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
                return "bt-sco";
            case AudioDeviceInfo.TYPE_BLE_HEADSET:
                return "bt-le";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                return "wired";
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_USB_DEVICE:
                return "usb";
            default:
                return "type" + type;
        }
    }

    private static String inputLabel(AudioDeviceInfo device) {
        String label = typeName(device.getType()) + " · " + device.getProductName();
        if (device.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC && !device.getAddress().isEmpty()) {
            label += " (" + device.getAddress() + ")";
        }
        return label;
    }

    private static String describe(AudioDeviceInfo device) {
        return inputLabel(device)
                + " · id " + device.getId()
                + " · 샘플레이트 " + Arrays.toString(device.getSampleRates())
                + " · 채널 수 " + Arrays.toString(device.getChannelCounts());
    }

    private String describeBluetoothOutputs() {
        StringBuilder sb = new StringBuilder();
        for (AudioDeviceInfo device : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int type = device.getType();
            if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || type == AudioDeviceInfo.TYPE_BLE_HEADSET) {
                if (sb.length() > 0) {
                    sb.append(", ");
                }
                sb.append(device.getProductName())
                        .append(type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ? " (A2DP)" : " (LE Audio)");
            }
        }
        return sb.toString();
    }

    // ---------------------------------------------------------------- Recording
    // ---------------------------------------------------------------- 녹음

    private void startRecording() {
        if (!ensurePermissions()) {
            return;
        }
        int position = inputSpinner.getSelectedItemPosition();
        if (position < 0 || inputs.isEmpty()) {
            log("선택할 수 있는 입력 장치가 없습니다.");
            return;
        }

        List<AudioDeviceInfo> targets = new ArrayList<>();
        dualRecording = dualOptionShown && position == inputs.size();
        if (dualRecording) {
            targets.add(firstPhoneMic());
            targets.add(firstBluetoothMic());
        } else {
            targets.add(inputs.get(position));
        }

        int sourceIndex = sourceSpinner.getSelectedItemPosition();
        int seconds = DURATIONS_SECONDS[durationSpinner.getSelectedItemPosition()];
        String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());

        long startDelay = 0;
        for (AudioDeviceInfo target : targets) {
            if (target.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                routeBluetoothSco();
                startDelay = SCO_CONNECT_DELAY_MS;
                break;
            }
        }

        log("=== 녹음 시작: " + (dualRecording ? "동시 녹음" : inputLabel(targets.get(0)))
                + ", 소스 " + SOURCE_LABELS[sourceIndex] + ", " + seconds + "초 ===");

        sessions.clear();
        Arrays.fill(finishedAnalyses, null);
        Arrays.fill(routedDeviceIds, -1);
        final List<Thread> threads = new ArrayList<>();
        for (int slot = 0; slot < targets.size(); slot++) {
            AudioDeviceInfo target = targets.get(slot);
            String name = "barcount_" + typeTag(target.getType()) + "_" + SOURCE_TAGS[sourceIndex]
                    + (dualRecording ? "_dual" : "") + "_" + stamp + ".wav";
            File file = new File(getCacheDir(), name);
            SessionListener listener = new SessionListener(slot, typeName(target.getType()), name);
            RecordingSession session = new RecordingSession(target, SOURCE_VALUES[sourceIndex], seconds,
                    file, handler, listener);
            sessions.add(session);
            threads.add(new Thread(session, "mictest-record-" + slot));
            levelTexts[slot].setText(typeName(target.getType()) + " 레벨");
            levelBars[slot].setProgress(0);
        }
        setLevelSlotVisible(1, dualRecording);
        sessionsRunning = sessions.size();
        recordButton.setText("녹음 중지");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        handler.postDelayed(() -> {
            for (Thread thread : threads) {
                thread.start();
            }
            if (beepLoopCheck.isChecked()) {
                log("녹음 중 2초마다 카운트 비프를 재생합니다 (첫 비프는 약 1초 지점).");
                handler.postDelayed(beepLoop, 1000);
            }
        }, startDelay);
    }

    private void stopRecording() {
        for (RecordingSession session : sessions) {
            session.requestStop();
        }
    }

    private void onAllSessionsFinished() {
        handler.removeCallbacks(beepLoop);
        restoreRouting();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        recordButton.setText("녹음 시작");
        sessions.clear();

        if (dualRecording) {
            logDualVerdict();
        }
        log("=== 녹음 끝 ===");
        if (refreshPending) {
            refreshInputs();
        }
    }

    private void logDualVerdict() {
        if (finishedAnalyses[0] == null || finishedAnalyses[1] == null) {
            log("동시 녹음 판정: 한쪽 녹음이 실패했습니다. 이 폰은 두 마이크를 동시에 열지 못하는 것으로 보입니다.");
            return;
        }
        if (routedDeviceIds[0] == -1 || routedDeviceIds[1] == -1) {
            log("동시 녹음 판정: 실제 연결된 입력 장치를 확인하지 못했습니다. 두 파일을 직접 들어 비교해 주세요.");
        } else if (routedDeviceIds[0] == routedDeviceIds[1]) {
            log("동시 녹음 판정: 두 녹음이 같은 입력 장치에 연결되었습니다. "
                    + "이 폰은 폰 마이크와 이어폰 마이크를 동시에 열지 못합니다.");
        } else {
            log("동시 녹음 판정: 두 녹음이 서로 다른 입력 장치에 연결되었습니다. 동시 수음이 가능합니다.");
        }
        log(String.format(Locale.US, "레벨 비교: 폰 마이크 %.1f dBFS, 이어폰 마이크 %.1f dBFS. "
                        + "최고 주파수: 폰 %.0f Hz, 이어폰 %.0f Hz",
                finishedAnalyses[0].rmsDb(), finishedAnalyses[1].rmsDb(),
                finishedAnalyses[0].bandwidthHz(), finishedAnalyses[1].bandwidthHz()));
    }

    private final class SessionListener implements RecordingSession.Listener {
        private final int slot;
        private final String label;
        private final String fileName;

        SessionListener(int slot, String label, String fileName) {
            this.slot = slot;
            this.label = label;
            this.fileName = fileName;
        }

        @Override
        public void onLevel(double rmsDb, double secondsRecorded) {
            int progress = (int) Math.round(Math.max(0, Math.min(LEVEL_BAR_RANGE_DB, rmsDb + LEVEL_BAR_RANGE_DB)));
            levelBars[slot].setProgress(progress);
            levelTexts[slot].setText(String.format(Locale.US, "%s 레벨: %.1f dBFS (%.0f초)",
                    label, rmsDb, secondsRecorded));
        }

        @Override
        public void onRoutedDevice(AudioDeviceInfo routed) {
            if (routed == null) {
                log("[" + label + "] 실제 연결된 입력: 확인 불가");
            } else {
                routedDeviceIds[slot] = routed.getId();
                log("[" + label + "] 실제 연결된 입력: " + describe(routed));
            }
        }

        @Override
        public void onFinished(File wav, AudioAnalysis analysis, String error) {
            if (error != null) {
                log("[" + label + "] 녹음 실패: " + error);
            }
            if (analysis.totalSamples() > 0) {
                finishedAnalyses[slot] = analysis;
                log("[" + label + "] " + analysis.report());
                saveToMusicFolder(wav, fileName);
            } else {
                if (error == null) {
                    log("[" + label + "] 녹음된 소리가 없습니다.");
                }
                //noinspection ResultOfMethodCallIgnored
                wav.delete();
            }
            sessionsRunning--;
            if (sessionsRunning == 0) {
                onAllSessionsFinished();
            }
        }
    }

    // ---------------------------------------------------------------- Bluetooth call route
    // ---------------------------------------------------------------- Bluetooth 통화 경로

    /**
     * The earbud microphone (SCO) delivers sound only while the call route is open.
     * 이어폰 마이크(SCO)는 통화 경로를 열어야 소리가 들어온다.
     */
    private void routeBluetoothSco() {
        scoRouted = true;
        audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            for (AudioDeviceInfo device : audioManager.getAvailableCommunicationDevices()) {
                if (device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                    boolean ok = audioManager.setCommunicationDevice(device);
                    log("Bluetooth 통화 경로 열기: " + (ok ? "요청됨" : "거부됨"));
                    return;
                }
            }
            log("통화 장치 목록에 Bluetooth 이어폰이 없습니다. 그대로 녹음을 시도합니다.");
        } else {
            audioManager.startBluetoothSco();
            audioManager.setBluetoothScoOn(true);
            log("Bluetooth 통화 경로 열기: 요청됨 (구형 API)");
        }
    }

    private void restoreRouting() {
        if (!scoRouted) {
            return;
        }
        scoRouted = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            audioManager.clearCommunicationDevice();
        } else {
            audioManager.setBluetoothScoOn(false);
            audioManager.stopBluetoothSco();
        }
        audioManager.setMode(AudioManager.MODE_NORMAL);
    }

    // ---------------------------------------------------------------- Count beep
    // ---------------------------------------------------------------- 카운트 비프

    /**
     * A 2-second, 4-beat pattern. Only the first beat has a high tone.
     * 2초 길이의 4박 패턴. 첫 박만 높은 음.
     */
    private short[] beepPattern() {
        if (beepPattern != null) {
            return beepPattern;
        }
        int rate = RecordingSession.SAMPLE_RATE;
        short[] pattern = new short[rate * 2];
        int beepSamples = rate * 60 / 1000;
        int fade = rate * 5 / 1000;
        for (int beat = 0; beat < 4; beat++) {
            double frequency = beat == 0 ? 1500 : 1000;
            int start = beat * rate / 2;
            for (int i = 0; i < beepSamples; i++) {
                double envelope = Math.min(1.0, Math.min(i, beepSamples - 1 - i) / (double) fade);
                double value = Math.sin(2 * Math.PI * frequency * i / rate) * 0.5 * envelope;
                pattern[start + i] = (short) Math.round(value * 32767);
            }
        }
        beepPattern = pattern;
        return pattern;
    }

    private void playBeepPattern() {
        short[] pattern = beepPattern();
        try {
            // Play on the call stream if the call route is open, and on the media stream otherwise.
            // 통화 경로가 열려 있으면 통화 스트림으로, 아니면 미디어 스트림으로 보낸다.
            int usage = scoRouted ? AudioAttributes.USAGE_VOICE_COMMUNICATION : AudioAttributes.USAGE_MEDIA;
            final AudioTrack track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(usage)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build())
                    .setAudioFormat(new AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(RecordingSession.SAMPLE_RATE)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build())
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(pattern.length * 2)
                    .build();
            track.write(pattern, 0, pattern.length);
            track.play();
            handler.postDelayed(track::release, BEEP_PERIOD_MS + 300);
            if (sessionsRunning == 0) {
                log("카운트 비프 재생 (" + (scoRouted ? "통화 경로" : "미디어 경로") + ")");
            }
        } catch (RuntimeException e) {
            log("비프 재생 실패: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- Saving files
    // ---------------------------------------------------------------- 파일 저장

    /**
     * Moves the temporary WAV file to the shared Music/barCount folder, where it is visible as soon as the phone is connected to a PC.
     * 임시 WAV를 공용 Music/barCount 폴더로 옮긴다. PC에 연결하면 바로 보인다.
     */
    private void saveToMusicFolder(File temp, String name) {
        new Thread(() -> {
            ContentResolver resolver = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Audio.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Audio.Media.MIME_TYPE, "audio/x-wav");
            values.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/barCount");
            values.put(MediaStore.Audio.Media.IS_PENDING, 1);

            Uri uri = null;
            String result;
            try {
                uri = resolver.insert(
                        MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
                if (uri == null) {
                    throw new IOException("저장 위치를 만들지 못했습니다");
                }
                try (InputStream in = new FileInputStream(temp);
                        OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        throw new IOException("저장 위치를 열지 못했습니다");
                    }
                    byte[] buffer = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buffer)) > 0) {
                        out.write(buffer, 0, n);
                    }
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Audio.Media.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
                //noinspection ResultOfMethodCallIgnored
                temp.delete();
                result = "저장됨: Music/barCount/" + name;
            } catch (Exception e) {
                if (uri != null) {
                    resolver.delete(uri, null, null);
                }
                result = "공용 폴더 저장 실패 (" + e.getMessage() + "). 임시 파일: " + temp.getAbsolutePath();
            }
            final String line = result;
            handler.post(() -> log(line));
        }, "mictest-save").start();
    }
}
