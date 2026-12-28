from studio.backend.serial_log import SerialTranscript


class FakeSerial:
    port = "FAKE"

    def __init__(self, rx: list[bytes]):
        self.rx = list(rx)
        self.sent: list[bytes] = []
        self.timeout = 5
        self.closed = False

    def write(self, data):
        self.sent.append(bytes(data))
        return len(data)

    def readline(self):
        return self.rx.pop(0) if self.rx else b""

    def close(self):
        self.closed = True


def test_transcript_logs_both_directions(tmp_path):
    path = tmp_path / "t.log"
    ser = FakeSerial([b"[SERVO:resync=-3,12]\r\n", b"ok\r\n", b"<Idle|MPos:0,0,0>\r\n"])
    t = SerialTranscript(ser, path)
    t.write(b"G01X1\n")
    t.write(b"?")                      # status poll: forwarded but not logged
    assert t.readline() == b"[SERVO:resync=-3,12]\r\n"
    assert t.readline() == b"ok\r\n"
    assert t.readline() == b"<Idle|MPos:0,0,0>\r\n"   # status reply: not logged
    t.timeout = 7                      # attribute writes reach the real port
    assert ser.timeout == 7 and t.port == "FAKE"
    t.close()
    assert ser.closed
    lines = [ln.split(" ", 1)[1] for ln in path.read_text(encoding="utf-8").splitlines()]
    assert lines == ["-- connected FAKE", "> G01X1", "< [SERVO:resync=-3,12]", "< ok", "-- closed"]
    assert ser.sent == [b"G01X1\n", b"?"]


def test_transcript_survives_unwritable_path(tmp_path):
    blocked = tmp_path / "file"
    blocked.write_text("x")
    t = SerialTranscript(FakeSerial([b"ok\n"]), blocked / "sub" / "t.log")   # parent is a file
    assert t.readline() == b"ok\n"
    t.write(b"$H\n")
