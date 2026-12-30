package io.github.hobbiespark.barcount.mictest;

import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * Writes a 16-bit PCM WAV file. The length is filled into the header on close.
 * 16비트 PCM WAV 파일을 쓴다. 길이는 닫을 때 헤더에 채운다.
 */
final class WavWriter implements Closeable {
    private static final int HEADER_BYTES = 44;

    private final RandomAccessFile file;
    private final int sampleRate;
    private final int channels;
    private long dataBytes;
    private byte[] bytes = new byte[0];

    WavWriter(File target, int sampleRate, int channels) throws IOException {
        this.sampleRate = sampleRate;
        this.channels = channels;
        file = new RandomAccessFile(target, "rw");
        file.setLength(0);
        file.write(new byte[HEADER_BYTES]);
    }

    void write(short[] samples, int count) throws IOException {
        int needed = count * 2;
        if (bytes.length < needed) {
            bytes = new byte[needed];
        }
        for (int i = 0; i < count; i++) {
            short s = samples[i];
            bytes[2 * i] = (byte) s;
            bytes[2 * i + 1] = (byte) (s >> 8);
        }
        file.write(bytes, 0, needed);
        dataBytes += needed;
    }

    @Override
    public void close() throws IOException {
        try {
            file.seek(0);
            file.write(header());
        } finally {
            file.close();
        }
    }

    private byte[] header() {
        int blockAlign = channels * 2;
        ByteBuffer b = ByteBuffer.allocate(HEADER_BYTES).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        b.putInt((int) (36 + dataBytes));
        b.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        b.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        b.putInt(16);
        b.putShort((short) 1);
        b.putShort((short) channels);
        b.putInt(sampleRate);
        b.putInt(sampleRate * blockAlign);
        b.putShort((short) blockAlign);
        b.putShort((short) 16);
        b.put("data".getBytes(StandardCharsets.US_ASCII));
        b.putInt((int) dataBytes);
        return b.array();
    }
}
