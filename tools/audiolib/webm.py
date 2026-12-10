"""webm.py -- a WAV turned into a WebM/Opus clip, with no FFmpeg.

macOS's own `afconvert` encodes Opus, but only into a CAF file. This reads
the Opus packets out of that CAF and writes them into a WebM, laid out the
way the game's other clips are (FFmpeg's layout): one Opus track, the
encoder's priming as CodecDelay, an 80 ms SeekPreRoll, Cues, and the
padding after the last real sample marked with DiscardPadding, so a
decoded clip is exactly as long as the sound that went in.

    encode(wav_path, webm_path, bitrate=64000)

Build-time only (tools/); the game never runs this.
"""
import hashlib
import os
import struct
import subprocess
import tempfile

OPUS_RATE = 48000

# ---- CAF -------------------------------------------------------------------


def _vlq(b, i):
    """A CAF packet-table number: 7 bits a byte, high bit = more follows."""
    v = 0
    while True:
        c = b[i]
        i += 1
        v = (v << 7) | (c & 0x7F)
        if not c & 0x80:
            return v, i


def read_caf_opus(path):
    """The Opus packets of a CAF written by afconvert, and how to time them."""
    with open(path, 'rb') as f:
        b = f.read()
    if b[:4] != b'caff':
        raise ValueError('%s is not a CAF file' % path)
    i = 8
    desc = pakt = data = None
    while i < len(b):
        ctype = b[i:i + 4]
        size = struct.unpack('>q', b[i + 4:i + 12])[0]
        body = b[i + 12:] if size < 0 else b[i + 12:i + 12 + size]
        if ctype == b'desc':
            desc = body
        elif ctype == b'pakt':
            pakt = body
        elif ctype == b'data':
            data = body
        i += 12 + (len(body) if size < 0 else size)
    if desc is None or pakt is None or data is None:
        raise ValueError('%s: missing desc/pakt/data' % path)

    rate, fmt, _flags, _bpp, fpp, channels, _bits = struct.unpack('>d4sIIIII', desc)
    if fmt != b'opus' or int(rate) != OPUS_RATE:
        raise ValueError('%s: expected 48 kHz Opus, got %r at %r' % (path, fmt, rate))
    n_packets, valid, priming, remainder = struct.unpack('>qqii', pakt[:24])
    j = 24
    sizes = []
    while len(sizes) < n_packets:
        v, j = _vlq(pakt, j)
        sizes.append(v)
    payload = data[4:]                       # after the edit count
    packets = []
    at = 0
    for s in sizes:
        packets.append(payload[at:at + s])
        at += s
    if at != len(payload):
        raise ValueError('%s: packet sizes do not add up to the data' % path)
    for p in packets:
        if _opus_samples(p) != fpp:
            raise ValueError('%s: a packet is not %d samples long' % (path, fpp))
    return {
        'channels': channels, 'frames_per_packet': fpp, 'priming': priming,
        'remainder': remainder, 'valid': valid, 'packets': packets,
    }


def _opus_samples(packet):
    """Samples (at 48 kHz) in one Opus packet, from its TOC byte (RFC 6716)."""
    toc = packet[0]
    config = toc >> 3
    if config < 12:
        size = [480, 960, 1920, 2880][config & 3]          # SILK
    elif config < 16:
        size = [480, 960][config & 1]                      # hybrid
    else:
        size = [120, 240, 480, 960][config & 3]            # CELT
    code = toc & 3
    if code == 0:
        frames = 1
    elif code in (1, 2):
        frames = 2
    else:
        frames = packet[1] & 0x3F
    return size * frames


# ---- EBML ------------------------------------------------------------------


def _size(n):
    for length in range(1, 9):
        if n < (1 << (7 * length)) - 1:
            return (n | (1 << (7 * length))).to_bytes(length, 'big')
    raise ValueError('element too large')


def _id(eid):
    return eid.to_bytes((eid.bit_length() + 7) // 8, 'big')


def el(eid, payload):
    return _id(eid) + _size(len(payload)) + payload


def uint(eid, v):
    return el(eid, v.to_bytes(max(1, (v.bit_length() + 7) // 8), 'big'))


def sint(eid, v):
    n = 1
    while not -(1 << (8 * n - 1)) <= v < (1 << (8 * n - 1)):
        n += 1
    return el(eid, v.to_bytes(n, 'big', signed=True))


def flt(eid, v):
    return el(eid, struct.pack('>d', v))


def text(eid, s):
    return el(eid, s.encode('utf-8'))


EBML, SEGMENT, SEEKHEAD, SEEK, SEEKID, SEEKPOS = 0x1A45DFA3, 0x18538067, 0x114D9B74, 0x4DBB, 0x53AB, 0x53AC
INFO, TRACKS, CLUSTER, CUES = 0x1549A966, 0x1654AE6B, 0x1F43B675, 0x1C53BB6B


def mux(caf, name):
    """The WebM file, as bytes, for the packets read_caf_opus() gave."""
    ch = caf['channels']
    fpp = caf['frames_per_packet']
    packets = caf['packets']
    pkt_ms = fpp * 1000 // OPUS_RATE                    # 20
    head = (b'OpusHead' + bytes([1, ch]) + struct.pack('<H', caf['priming']) +
            struct.pack('<I', OPUS_RATE) + struct.pack('<h', 0) + bytes([0]))
    uid = int.from_bytes(hashlib.sha1(name.encode('utf-8')).digest()[:7], 'big') or 1

    header = el(EBML, b''.join([
        uint(0x4286, 1), uint(0x42F7, 1), uint(0x42F2, 4), uint(0x42F3, 8),
        text(0x4282, 'webm'), uint(0x4287, 4), uint(0x4285, 2)]))
    info = el(INFO, b''.join([
        uint(0x2AD7B1, 1000000),
        text(0x4D80, 'tools/build_audio.py'), text(0x5741, 'tools/build_audio.py'),
        flt(0x4489, caf['valid'] * 1000.0 / OPUS_RATE)]))
    tracks = el(TRACKS, el(0xAE, b''.join([
        uint(0xD7, 1), uint(0x73C5, uid), uint(0x9C, 0), text(0x22B59C, 'und'),
        text(0x86, 'A_OPUS'), el(0x63A2, head),
        uint(0x56AA, caf['priming'] * 1000000000 // OPUS_RATE),   # CodecDelay, ns
        uint(0x56BB, 80000000),                                  # SeekPreRoll, ns
        uint(0x83, 2),                                           # audio
        el(0xE1, flt(0xB5, float(OPUS_RATE)) + uint(0x9F, ch))])))

    # Clusters of up to 5 s. The last packet carries the padding to discard.
    clusters = []
    per = 250
    for c0 in range(0, len(packets), per):
        t0 = c0 * pkt_ms
        body = [uint(0xE7, t0)]
        for k in range(c0, min(len(packets), c0 + per)):
            rel = k * pkt_ms - t0
            if k == len(packets) - 1 and caf['remainder'] > 0:
                block = el(0xA1, b'\x81' + struct.pack('>h', rel) + b'\x00' + packets[k])
                pad = sint(0x75A2, caf['remainder'] * 1000000000 // OPUS_RATE)
                body.append(el(0xA0, block + pad))
            else:
                body.append(el(0xA3, b'\x81' + struct.pack('>h', rel) + b'\x80' + packets[k]))
        clusters.append((t0, el(CLUSTER, b''.join(body))))

    # Offsets are from the start of the Segment's data. The SeekHead's own
    # size depends on the numbers in it, so it is sized with the largest
    # they could be and laid out twice.
    def seekhead(pos_info, pos_tracks, pos_cues):
        return el(SEEKHEAD, b''.join(
            el(SEEK, el(SEEKID, _id(eid)) + uint(SEEKPOS, pos))
            for eid, pos in ((INFO, pos_info), (TRACKS, pos_tracks), (CUES, pos_cues))))

    def layout(sh_len):
        pos_info = sh_len
        pos_tracks = pos_info + len(info)
        pos = pos_tracks + len(tracks)
        cue_points = []
        for t0, cl in clusters:
            cue_points.append(el(0xBB, uint(0xB3, t0) + el(0xB7, uint(0xF7, 1) + uint(0xF1, pos))))
            pos += len(cl)
        return pos_info, pos_tracks, pos, el(CUES, b''.join(cue_points))

    sh = seekhead(1 << 40, 1 << 40, 1 << 40)
    for _ in range(3):
        pi, pt, pc, cues = layout(len(sh))
        new = seekhead(pi, pt, pc)
        if len(new) == len(sh):
            sh = new
            break
        sh = new
    segment = sh + info + tracks + b''.join(cl for _, cl in clusters) + cues
    return header + el(SEGMENT, segment)


def _write_wav16(path, samples):
    """samples: float array (n,) or (n, ch), -1..1 -> 16-bit PCM WAV at 48 kHz."""
    import numpy as np
    from scipy.io import wavfile
    x = np.asarray(samples, dtype=np.float64)
    pcm = np.clip(np.round(x * 32767.0), -32768, 32767).astype(np.int16)
    wavfile.write(path, OPUS_RATE, pcm)


def encode(samples, webm_path, bitrate=64000):
    """A sound (float samples at 48 kHz, (n,) or (n, ch)) -> WebM/Opus.

    The decoder is told to drop the encoder's priming as CodecDelay. Some
    demuxers (FFmpeg's, so Chromium's) round that delay to whole
    milliseconds, and the priming is 312 samples, 6.5 ms: they would drop
    24 samples of the sound itself. So the sound is put in after just
    enough silence to make the dropped stretch a whole 7 ms, and every
    decoder -- rounding or not -- starts on the sound's first sample.
    Returns the WebM's size in bytes."""
    import numpy as np
    x = np.asarray(samples, dtype=np.float64)
    pad = 24                                  # assumes 312 priming; checked below
    for _ in range(2):
        lead = np.zeros((pad,) + x.shape[1:])
        fd, wav_path = tempfile.mkstemp(suffix='.wav')
        os.close(fd)
        fd, caf_path = tempfile.mkstemp(suffix='.caf')
        os.close(fd)
        try:
            _write_wav16(wav_path, np.concatenate([lead, x]))
            subprocess.run(['afconvert', '-f', 'caff', '-d', 'opus', '-b', str(int(bitrate)),
                            wav_path, caf_path], check=True, capture_output=True)
            caf = read_caf_opus(caf_path)
        finally:
            for p in (wav_path, caf_path):
                try:
                    os.remove(p)
                except OSError:
                    pass
        if (caf['priming'] + pad) % 48 == 0:
            break
        pad = (-caf['priming']) % 48
    else:
        raise ValueError('could not align the priming of %s' % webm_path)
    caf['priming'] += pad                     # the silence goes with the priming
    caf['valid'] -= pad
    data = mux(caf, os.path.basename(webm_path))
    with open(webm_path, 'wb') as f:
        f.write(data)
    return len(data)
