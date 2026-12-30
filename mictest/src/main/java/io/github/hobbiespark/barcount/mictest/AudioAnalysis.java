package io.github.hobbiespark.barcount.mictest;

import java.util.Locale;

/**
 * Accumulates the samples that arrive while recording and computes the level and frequency distribution.
 *
 * <p>Recording always requests 48 kHz, so whether the input device actually opened at 8 kHz or 16 kHz
 * is judged by where the spectrum cuts off, not by the sample rate value.
 *
 * <p>녹음 중 들어오는 샘플을 누적해 레벨과 주파수 분포를 계산한다.
 *
 * <p>녹음은 항상 48 kHz로 요청하므로, 입력 장치가 실제로 8 kHz나 16 kHz로 열렸는지는
 * 샘플레이트 값이 아니라 스펙트럼이 어느 주파수에서 끊기는지로 판단한다.
 */
final class AudioAnalysis {
    private static final int FFT_SIZE = 4096;
    private static final double BAND_HZ = 500.0;
    /**
     * Bands down to this much weaker than the strongest 500 Hz band count as "bands with sound".
     * 가장 센 500 Hz 대역보다 이만큼 약한 대역까지를 "소리가 있는 대역"으로 본다.
     */
    private static final double BANDWIDTH_FLOOR_DB = -60.0;
    private static final int CLIP_LEVEL = 32760;

    private static final double[] BAND_EDGES_HZ = {
        0, 100, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000, 24000
    };

    private final int sampleRate;
    private final double[] window = new double[FFT_SIZE];
    private final double[] re = new double[FFT_SIZE];
    private final double[] im = new double[FFT_SIZE];
    private final double[] power = new double[FFT_SIZE / 2 + 1];
    private final short[] frame = new short[FFT_SIZE];
    private int frameFill;
    private long frames;

    private long totalSamples;
    private double sumSquares;
    private int peak;
    private long clippedSamples;

    AudioAnalysis(int sampleRate) {
        this.sampleRate = sampleRate;
        for (int i = 0; i < FFT_SIZE; i++) {
            window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT_SIZE - 1));
        }
    }

    void add(short[] samples, int count) {
        for (int i = 0; i < count; i++) {
            short s = samples[i];
            int magnitude = Math.abs((int) s);
            if (magnitude > peak) {
                peak = magnitude;
            }
            if (magnitude >= CLIP_LEVEL) {
                clippedSamples++;
            }
            sumSquares += (double) s * s;
            totalSamples++;

            frame[frameFill++] = s;
            if (frameFill == FFT_SIZE) {
                accumulateSpectrum();
                frameFill = 0;
            }
        }
    }

    long totalSamples() {
        return totalSamples;
    }

    double seconds() {
        return (double) totalSamples / sampleRate;
    }

    double rmsDb() {
        if (totalSamples == 0) {
            return -120;
        }
        return toDb(Math.sqrt(sumSquares / totalSamples) / 32768.0);
    }

    double peakDb() {
        return toDb(peak / 32768.0);
    }

    long clippedSamples() {
        return clippedSamples;
    }

    /**
     * Highest frequency (Hz) that actually contains sound, or 0 if there is no spectrum.
     * 소리가 실제로 들어 있는 가장 높은 주파수(Hz). 스펙트럼을 못 구했으면 0.
     */
    double bandwidthHz() {
        if (frames == 0) {
            return 0;
        }
        double nyquist = sampleRate / 2.0;
        int bandCount = (int) Math.ceil(nyquist / BAND_HZ);
        double[] bands = new double[bandCount];
        double strongest = 0;
        for (int b = 0; b < bandCount; b++) {
            bands[b] = bandPower(b * BAND_HZ, (b + 1) * BAND_HZ);
            strongest = Math.max(strongest, bands[b]);
        }
        if (strongest <= 0) {
            return 0;
        }
        double floor = strongest * Math.pow(10, BANDWIDTH_FLOOR_DB / 10);
        for (int b = bandCount - 1; b >= 0; b--) {
            if (bands[b] > floor) {
                return Math.min(nyquist, (b + 1) * BAND_HZ);
            }
        }
        return 0;
    }

    /**
     * Share of the total energy in the band [loHz, hiHz), in dB.
     * 전체 에너지 대비 [loHz, hiHz) 대역의 비율을 dB로.
     */
    double bandShareDb(double loHz, double hiHz) {
        double total = bandPower(0, sampleRate / 2.0 + 1);
        if (total <= 0) {
            return -120;
        }
        return Math.max(-120, 10 * Math.log10(bandPower(loHz, hiHz) / total + 1e-12));
    }

    String report() {
        StringBuilder sb = new StringBuilder();
        sb.append(String.format(Locale.US, "길이 %.1f초, 평균 레벨 %.1f dBFS, 최대 %.1f dBFS, 클리핑 %d샘플%n",
                seconds(), rmsDb(), peakDb(), clippedSamples));
        if (frames == 0) {
            sb.append("스펙트럼: 녹음이 너무 짧아 계산하지 못함");
            return sb.toString();
        }
        sb.append(String.format(Locale.US, "소리가 있는 최고 주파수: 약 %.0f Hz (%s)%n",
                bandwidthHz(), describeBandwidth(bandwidthHz())));
        sb.append("대역별 에너지 비율 (전체 대비 dB):");
        double nyquist = sampleRate / 2.0;
        for (int i = 0; i + 1 < BAND_EDGES_HZ.length; i++) {
            double lo = BAND_EDGES_HZ[i];
            double hi = Math.min(BAND_EDGES_HZ[i + 1], nyquist);
            if (lo >= nyquist) {
                break;
            }
            sb.append(String.format(Locale.US, "%n  %5.0f~%5.0f Hz: %6.1f dB", lo, hi, bandShareDb(lo, hi)));
        }
        return sb.toString();
    }

    static String describeBandwidth(double hz) {
        if (hz <= 0) {
            return "신호 없음";
        }
        if (hz <= 4500) {
            return "8 kHz 협대역 통화 음질로 보임";
        }
        if (hz <= 8500) {
            return "16 kHz 광대역 통화 음질로 보임";
        }
        if (hz <= 16500) {
            return "32 kHz급 입력으로 보임";
        }
        return "전대역 입력으로 보임";
    }

    /**
     * RMS level (dBFS) of one chunk, for the level meter.
     * 한 덩어리의 RMS 레벨(dBFS). 레벨 미터용.
     */
    static double chunkRmsDb(short[] samples, int count) {
        if (count <= 0) {
            return -120;
        }
        double sum = 0;
        for (int i = 0; i < count; i++) {
            sum += (double) samples[i] * samples[i];
        }
        return toDb(Math.sqrt(sum / count) / 32768.0);
    }

    static double toDb(double linear) {
        if (linear <= 0) {
            return -120;
        }
        return Math.max(-120, 20 * Math.log10(linear));
    }

    private double bandPower(double loHz, double hiHz) {
        double binHz = (double) sampleRate / FFT_SIZE;
        int lo = Math.max(0, (int) Math.ceil(loHz / binHz));
        int hi = Math.min(power.length, (int) Math.ceil(hiHz / binHz));
        double sum = 0;
        for (int k = lo; k < hi; k++) {
            sum += power[k];
        }
        return sum;
    }

    private void accumulateSpectrum() {
        for (int i = 0; i < FFT_SIZE; i++) {
            re[i] = frame[i] / 32768.0 * window[i];
            im[i] = 0;
        }
        fft(re, im);
        for (int k = 0; k < power.length; k++) {
            power[k] += re[k] * re[k] + im[k] * im[k];
        }
        frames++;
    }

    /**
     * In-place radix-2 FFT. The length must be a power of two.
     * 제자리 radix-2 FFT. 길이는 2의 거듭제곱이어야 한다.
     */
    private static void fft(double[] re, double[] im) {
        int n = re.length;
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) {
                j ^= bit;
            }
            j ^= bit;
            if (i < j) {
                double t = re[i];
                re[i] = re[j];
                re[j] = t;
                t = im[i];
                im[i] = im[j];
                im[j] = t;
            }
        }
        for (int len = 2; len <= n; len <<= 1) {
            double angle = -2 * Math.PI / len;
            double stepRe = Math.cos(angle);
            double stepIm = Math.sin(angle);
            int half = len / 2;
            for (int start = 0; start < n; start += len) {
                double curRe = 1;
                double curIm = 0;
                for (int k = 0; k < half; k++) {
                    int a = start + k;
                    int b = a + half;
                    double xr = re[b] * curRe - im[b] * curIm;
                    double xi = re[b] * curIm + im[b] * curRe;
                    re[b] = re[a] - xr;
                    im[b] = im[a] - xi;
                    re[a] += xr;
                    im[a] += xi;
                    double nextRe = curRe * stepRe - curIm * stepIm;
                    curIm = curRe * stepIm + curIm * stepRe;
                    curRe = nextRe;
                }
            }
        }
    }
}
